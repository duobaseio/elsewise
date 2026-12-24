import os from 'node:os';
import path from 'node:path';
import type { DaemonSettings, ProgramStatus } from '@elsewise/daemon-plugin';
import { Code, TransportError } from '@elsewise/transport';
import { parseArgsStringToArgv } from 'string-argv';
import { whichCommand } from 'which-command';
import { mergeEnvironment, pathOf } from '../environment';
import { type ShellCommand, ShellIntegrations } from './integrations/integrations';
import { type Exit, Shell, type Size } from './shell';
import type { TerminalRow, TerminalStore } from './store';

/**
 * The state of a terminal's shell.
 */
export type ShellState = { case: 'running' } | { case: 'exited'; value: Exit } | { case: 'stopped' };

/**
 * Represents what the terminal is once its shell is gone.
 */
export type Outcome =
  | 'exited' // The shell ended with an exit code.
  | 'stopped' // The terminal is closed gracefully.
  | 'deleted'; // Terminal is deleted and nothing needs to be saved.

/**
 * A running shell.
 */
interface Entry {
  terminal: Pick<TerminalRow, 'id' | 'workspace_id'>;
  shell: Shell;

  /**
   * Settles once the shell has exited and its last state is saved.
   */
  finished: Promise<void>;

  /**
   * The save in flight.
   */
  saving: Promise<void>;

  /**
   * The pending save after an output.
   */
  timer: NodeJS.Timeout | undefined;

  outcome: Outcome;
}

/**
 * A command typed into a shell.
 */
export interface Command {
  /**
   * The program to run.
   */
  program: string;

  /**
   * The program's arguments.
   */
  args: string[];

  /**
   * The variables added to the shell's environment.
   */
  env: Record<string, string>;
}

/**
 * How a shell is started.
 */
export interface StartOptions {
  /**
   * The size to start at. Defaults to the terminal's saved size.
   */
  size?: Size;

  /**
   * The variables added to the shell's environment.
   */
  env?: Record<string, string>;

  /**
   * Returns the command typed into the login shell the first time the terminal starts.
   */
  startCommand?: () => Promise<Command>;
}

/**
 * The shells the daemon runs, one per terminal at most, saving their state to the store.
 */
export class Shells {
  readonly #store: TerminalStore;
  readonly #settings: () => DaemonSettings['terminal'];
  readonly #integrations: ShellIntegrations;
  readonly #entries = new Map<string, Entry>();
  readonly #starting = new Map<string, Promise<Shell>>();
  readonly #deleting = new Set<string>(); // The terminals and workspaces whose shells may not start.
  readonly #listeners = new Set<() => void>();

  constructor(store: TerminalStore, settings: () => DaemonSettings['terminal'], integrationsDirectory: string) {
    this.#store = store;
    this.#settings = settings;
    this.#integrations = new ShellIntegrations(integrationsDirectory);
  }

  /**
   * Calls `listener` when a shell's state, clients or statuses change. Returns a function that removes the listener.
   */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /**
   * Returns the terminal's shell.
   */
  get(terminalId: string): Shell | undefined {
    const entry = this.#entries.get(terminalId);
    return entry && !entry.shell.exit ? entry.shell : undefined;
  }

  /**
   * Sets the most rows each running shell keeps above its viewport.
   */
  setScrollback(rows: number): void {
    for (const entry of this.#entries.values()) {
      entry.shell.setScrollback(rows);
    }
  }

  /**
   * Returns the state of the terminal's shell.
   */
  stateOf(terminal: Pick<TerminalRow, 'id' | 'exit_code' | 'exit_signal'>): ShellState {
    const entry = this.#entries.get(terminal.id);
    if (entry) {
      return entry.shell.exit ? { case: 'exited', value: entry.shell.exit } : { case: 'running' };
    }
    if (terminal.exit_code !== null) {
      return { case: 'exited', value: { case: 'code', value: terminal.exit_code } };
    }
    if (terminal.exit_signal !== null) {
      return { case: 'exited', value: { case: 'signal', value: terminal.exit_signal } };
    }
    return { case: 'stopped' };
  }

  /**
   * Returns the terminal, once an exited shell has saved its buffer and exit to it.
   */
  async saved(terminalId: string): Promise<TerminalRow | undefined> {
    const entry = this.#entries.get(terminalId);
    if (entry?.shell.exit) {
      await entry.finished;
    }

    return this.#store.getTerminal(terminalId);
  }

  /**
   * Returns the number of clients attached to the terminal's shell.
   */
  clientsOf(terminalId: string): number {
    return this.#entries.get(terminalId)?.shell.clients ?? 0;
  }

  /**
   * Returns the statuses the programs in the terminal's shell report, sorted by id.
   */
  statusesOf(terminalId: string): ProgramStatus[] {
    return this.#entries.get(terminalId)?.shell.statuses ?? [];
  }

  /**
   * Starts the terminal's program, or its login shell, in the given directory.
   */
  start(terminalId: string, cwd: string, options: StartOptions = {}): Promise<Shell> {
    // Ensures concurrent starts can't race each other.
    let starting = this.#starting.get(terminalId);
    if (!starting) {
      starting = this.#start(terminalId, cwd, options).finally(() => this.#starting.delete(terminalId));
      this.#starting.set(terminalId, starting);
    }
    return starting;
  }

  /**
   * Kills the terminal's shell.
   */
  async kill(terminalId: string, outcome: Exclude<Outcome, 'exited'>): Promise<() => void> {
    this.#deleting.add(terminalId);
    try {
      await Promise.allSettled([this.#starting.get(terminalId)]);
      const entry = this.#entries.get(terminalId);
      if (entry) {
        await this.#close(entry, outcome);
      }
    } catch (error) {
      this.#deleting.delete(terminalId);
      throw error;
    }
    return () => this.#deleting.delete(terminalId);
  }

  /**
   * Kills the shells of the workspace's terminals.
   */
  async killWorkspace(workspaceId: string, outcome: Exclude<Outcome, 'exited'>): Promise<() => void> {
    this.#deleting.add(workspaceId);
    try {
      await Promise.allSettled(this.#starting.values());
      const entries = [...this.#entries.values()].filter((entry) => entry.terminal.workspace_id === workspaceId);
      await Promise.all(entries.map((entry) => this.#close(entry, outcome)));
    } catch (error) {
      this.#deleting.delete(workspaceId);
      throw error;
    }
    return () => this.#deleting.delete(workspaceId);
  }

  /**
   * Kills every shell and saves it's buffer. Used to clean up this shells.
   */
  async close(): Promise<void> {
    await Promise.allSettled(this.#starting.values());
    await Promise.all([...this.#entries.values()].map((entry) => this.#close(entry, 'stopped')));
  }

  /**
   * Starts the shell or returns a shell if it already exists.
   */
  async #start(terminalId: string, cwd: string, options: StartOptions): Promise<Shell> {
    const settings = this.#settings();
    const running = this.get(terminalId);
    if (running) {
      return running;
    }
    // The last shell, if it has exited, saves its buffer and exit to the row before the row is read.
    await this.#entries.get(terminalId)?.finished;
    const terminal = await this.#store.getTerminal(terminalId);
    if (!terminal) {
      throw new TransportError(Code.NOT_FOUND, 'the terminal does not exist');
    }
    if (this.#deleting.has(terminal.id) || this.#deleting.has(terminal.workspace_id)) {
      throw new TransportError(Code.FAILED_PRECONDITION, 'the terminal is being deleted');
    }
    const size = options.size ?? { columns: terminal.columns, rows: terminal.rows };
    const env: Record<string, string> = JSON.parse(terminal.env);
    const started = terminal.buffer !== null || terminal.exit_code !== null || terminal.exit_signal !== null;
    const startCommand = started ? undefined : await options.startCommand?.();
    const [shellProgram = '', ...shellArgs] = parseArgsStringToArgv(settings.shell ?? '');
    // TODO: Set `OSC7577_TOKEN`, save the command a program reports through OSC 7577 to the row's `resume`, and run it
    // here in place of the program.
    const merged = mergeEnvironment([
      process.env,
      { COLORTERM: 'truecolor' },
      settings.environment,
      options.env ?? {},
      startCommand?.env ?? {},
      env,
    ]);
    let command: ShellCommand;
    let commandLine: string | undefined;
    if (terminal.program !== '') {
      command = { program: terminal.program, args: JSON.parse(terminal.args), env: merged };
    } else {
      let userShell = shellProgram === '' ? await loginShell() : { program: shellProgram, args: shellArgs };
      if (startCommand) {
        if (startCommand.program === '') {
          throw new TransportError(Code.INVALID_ARGUMENT, 'the program must not be empty');
        }
        const words = [startCommand.program, ...startCommand.args];
        if (words.some((word) => /\p{Cc}/u.test(word))) {
          throw new TransportError(Code.INVALID_ARGUMENT, 'the program and its arguments must be a single line');
        }
        commandLine = this.#integrations.commandLine(userShell.program, words);
        if (commandLine === undefined) {
          userShell = await fallbackShell();
          commandLine = this.#integrations.commandLine(userShell.program, words);
        }
      }
      command = await this.#integrations.apply({ ...userShell, env: merged });
    }
    const shell = await Shell.start({
      program: await resolveProgram(command.program, command.env),
      args: command.args,
      cwd,
      env: command.env,
      size,
      scrollback: settings.scrollback,
      restore: terminal.buffer
        ? {
            buffer: terminal.buffer,
            size: { columns: terminal.columns, rows: terminal.rows },
            marker: markerOf(terminal),
          }
        : undefined,
      commandLine,
    });
    const entry: Entry = {
      terminal: { id: terminal.id, workspace_id: terminal.workspace_id },
      shell,
      finished: Promise.resolve(),
      saving: Promise.resolve(),
      timer: undefined,
      outcome: 'exited',
    };
    entry.finished = shell.exited.then((exit) => this.#finish(entry, exit));
    this.#entries.set(terminal.id, entry);
    shell.onEvent((event) => {
      switch (event.case) {
        case 'output':
          entry.timer ??= setTimeout(() => {
            entry.timer = undefined;
            this.#save(entry, {});
          }, settings.saveDelay);
          break;
        case 'clients':
        case 'statuses':
        case 'exit':
          this.#notify();
          break;
      }
    });
    await this.#store.updateTerminal(terminal.id, {
      columns: size.columns,
      rows: size.rows,
      exit_code: null,
      exit_signal: null,
    });
    this.#notify();
    return shell;
  }

  /**
   * Ends the shell.
   */
  async #close(entry: Entry, outcome: Exclude<Outcome, 'exited'>): Promise<void> {
    entry.outcome = outcome;
    await entry.shell.kill();
    await entry.finished;
  }

  /**
   * Runs once the shell ends and save the state.
   */
  async #finish(entry: Entry, exit: Exit): Promise<void> {
    clearTimeout(entry.timer);
    try {
      switch (entry.outcome) {
        case 'exited':
          await this.#save(entry, exitState(exit));
          break;
        case 'stopped':
          await this.#save(entry, {});
          break;
        case 'deleted':
          await entry.saving; // A save is still reading the shell, so wait before removing the entry.
          break;
      }
    } finally {
      this.#entries.delete(entry.terminal.id);
      entry.shell.dispose();
      this.#notify();
    }
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }

  /**
   * Saves the shell's size and buffer.
   */
  #save(entry: Entry, state: { exit_code?: number | null; exit_signal?: string | null }): Promise<void> {
    entry.saving = entry.saving
      .then(async () => {
        const buffer = await entry.shell.snapshot();
        const { columns, rows } = entry.shell.size;
        await this.#store.updateTerminal(entry.terminal.id, { columns, rows, buffer, ...state });
      })
      .catch((error: unknown) => {
        console.error(`terminal ${entry.terminal.id}: the shell state could not be saved:`, error);
      });
    return entry.saving;
  }
}

/**
 * Returns the program as a pseudoterminal will start it.
 */
async function resolveProgram(program: string, env: Record<string, string>): Promise<string> {
  if (process.platform !== 'win32' || /[\\/]/.test(program)) {
    return program;
  }
  const pathExt = Object.entries(env).find(([name]) => name.toUpperCase() === 'PATHEXT')?.[1];
  const cwd = path.join(os.tmpdir(), 'elsewise-no-such-folder');
  return (await whichCommand(program, { cwd, path: pathOf(env), pathExt })) ?? program;
}

/**
 * Returns the machine's login shell. The user's on Unix and PowerShell on Windows.
 */
export async function loginShell(): Promise<{ program: string; args: string[] }> {
  if (process.platform === 'win32') {
    const program = (await whichCommand('pwsh')) ?? (await whichCommand('powershell')) ?? 'powershell.exe';
    return { program, args: [] };
  }
  return { program: process.env.SHELL || '/bin/sh', args: ['-l'] };
}

/**
 * Returns the shell a program is typed into when the user's own has no integration.
 */
async function fallbackShell(): Promise<{ program: string; args: string[] }> {
  if (process.platform === 'win32') {
    return loginShell();
  }
  return { program: process.platform === 'darwin' ? 'zsh' : 'bash', args: ['-l'] };
}

/**
 * Returns the line that separates the terminal's last buffer from the next shell.
 */
function markerOf(terminal: Pick<TerminalRow, 'exit_code' | 'exit_signal'>): string {
  if (terminal.exit_code !== null) {
    return `shell exited with code ${terminal.exit_code}`;
  }
  if (terminal.exit_signal !== null) {
    return `shell killed by ${terminal.exit_signal}`;
  }
  return 'daemon restarted';
}

function exitState(exit: Exit): { exit_code: number | null; exit_signal: string | null } {
  return exit.case === 'code'
    ? { exit_code: exit.value, exit_signal: null }
    : { exit_code: null, exit_signal: exit.value };
}
