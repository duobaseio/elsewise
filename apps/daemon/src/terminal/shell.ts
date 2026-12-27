import os from 'node:os';
import type { ProgramStatus, TerminalCommand } from '@elsewise/daemon-plugin';
import { type IPty, spawn } from '@lydell/node-pty';
import type { SerializeAddon } from '@xterm/addon-serialize';
import serialize from '@xterm/addon-serialize';
import unicode11 from '@xterm/addon-unicode11';
import type { Terminal } from '@xterm/headless';
import xterm from '@xterm/headless';
import { createResumeToken, parseResumeReport } from './resume';
import { isStatusQuery, ProgramStatuses, parseStatusReport, STATUS_SUPPORT, type StatusReport } from './status';

/**
 * The size of a terminal in cells.
 */
export interface Size {
  columns: number;
  rows: number;
}

/**
 * Represents a process ended.
 */
export type Exit = { case: 'code'; value: number } | { case: 'signal'; value: string };

/**
 * Represents what a shell emits.
 */
export type ShellEvent =
  | { case: 'output'; value: Uint8Array }
  | { case: 'size'; value: Size }
  | { case: 'clients'; value: number }
  | { case: 'buffer'; value: Uint8Array }
  | { case: 'statuses'; value: ProgramStatus[] }
  | { case: 'resume'; value: TerminalCommand | null }
  | { case: 'exit'; value: Exit };

export interface ShellOptions {
  /**
   * The program to run.
   */
  program: string;

  /**
   * The arguments.
   */
  args: string[];

  /**
   * The native path the shell starts in.
   */
  cwd: string;

  /**
   * The environment.
   */
  env: Record<string, string | undefined>;

  /**
   * The size the shell starts at.
   */
  size: Size;

  /**
   * The number of rows the buffer keeps above the viewport.
   */
  scrollback: number;

  /**
   * The buffer of the last shell, restored before the new shell's output.
   */
  restore?: Restore;

  /**
   * The command line typed at the shell's first prompt.
   */
  commandLine?: string;
}

export interface Restore {
  /**
   * The escape sequences that reproduce the last shell's buffer.
   */
  buffer: Uint8Array;

  /**
   * The size the buffer was serialized at.
   */
  size: Size;

  /**
   * The line written between the restored buffer and the new shell's output.
   */
  marker: string;
}

/**
 * Leaves the alternate screen and restores the cursor saved prior to entering (e.g. for full screen programs like vim
 * should display the commands ran before vim appeared rather than showing a broken state of vim).
 */
const LEAVE_ALTERNATE_SCREEN = '\x1b[?1049l';

// Turns off the modes the last shell may have left on and soft resets.
const RESET = '\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1006l\x1b[?2004l\x1b[?2026l\x1b[?25h\x1b[0m\x1b[!p';

/**
 * Applies back pressure to the pty.
 *
 * When pause bytes is reached, bytes will stop being queued from the pty. Resume represents when reading from the pty
 * may continue.
 */
const PAUSE_BYTES = 1024 * 1024;
const RESUME_BYTES = PAUSE_BYTES / 4;

// Represents how long a killed shell has to exit before it is killed with SIGKILL.
const KILL_TIMEOUT = 1_000;

// Represents how long a shell that sends no OSC 133 B reads input before the command line is typed.
const UNMARKED_TIMEOUT = 1_000;

/**
 * A shell running in a pseudoterminal with the headless terminal.
 *
 * Every write to the pseudoterminal's output goes through the buffer first, so a listener receives output only once
 * the buffer has applied it and a snapshot of the buffer is consistent with the output around it.
 */
export class Shell {
  /**
   * Represents how the shell exited.
   */
  readonly exited: Promise<Exit>;

  readonly #terminal: Terminal;
  readonly #serializer: SerializeAddon;
  readonly #process: IPty;
  readonly #listeners = new Set<(event: ShellEvent) => void>();
  readonly #statuses = new ProgramStatuses();
  #resumeTime = 0;
  #clients = 0;
  #exit: Exit | undefined;
  #pending = 0;
  #paused = false;
  #disposed = false;

  private constructor(terminal: Terminal, serializer: SerializeAddon, process: IPty, resumeToken: string) {
    this.#terminal = terminal;
    this.#serializer = serializer;
    this.#process = process;

    terminal.onData((data) => this.write(Buffer.from(data)));

    // OSC 7501: Program Status Protocol.
    terminal.parser.registerOscHandler(7501, (data) => {
      if (isStatusQuery(data)) {
        this.write(Buffer.from(STATUS_SUPPORT));
        return true;
      }
      const report = parseStatusReport(data);
      this.#notifyStatuses(report !== undefined && this.#statuses.apply(report));
      return true;
    });

    // OSC 7577: Program Resume Protocol.
    terminal.parser.registerOscHandler(7577, (data) => {
      const report = parseResumeReport(data, resumeToken, Date.now() / 1000);
      if (report && report.time >= this.#resumeTime) {
        this.#resumeTime = report.time;
        this.#notify({ case: 'resume', value: report.resume });
      }
      return true;
    });

    // OSC 133: Shell Integration.
    terminal.parser.registerOscHandler(133, (data) => {
      this.#notifyStatuses(data.startsWith('A') && this.#statuses.settle());
      return false;
    });

    // RIS: Reset to Initial State.
    terminal.parser.registerEscHandler({ final: 'c' }, () => {
      this.#notifyStatuses(this.#statuses.clear());
      return false;
    });

    this.exited = new Promise((resolve) => {
      process.onData((chunk) => this.#write(chunk));
      process.onExit((event) => {
        const exit = toExit(event);
        // Queued behind the output that arrived before the exit.
        this.#terminal.write('', () => {
          this.#exit = exit;
          this.#notifyStatuses(this.#statuses.clear());
          this.#notify({ case: 'exit', value: exit });
          resolve(exit);
        });
      });
    });
  }

  /**
   * Starts a shell and restores the last shell's buffer if it exists.
   */
  static async start(options: ShellOptions): Promise<Shell> {
    const { restore, size } = options;
    const terminal = new xterm.Terminal({
      allowProposedApi: true,
      cols: restore?.size.columns ?? size.columns,
      rows: restore?.size.rows ?? size.rows,
      scrollback: options.scrollback,
      scrollOnEraseInDisplay: true,
    });
    const serializer = new serialize.SerializeAddon();
    terminal.loadAddon(serializer);
    terminal.loadAddon(new unicode11.Unicode11Addon());
    terminal.unicode.activeVersion = '11';
    try {
      if (restore) {
        await apply(terminal, restore.buffer);
        if (terminal.buffer.active.type === 'alternate') {
          await apply(terminal, LEAVE_ALTERNATE_SCREEN);
        }
        await apply(terminal, `${RESET}\r\n\x1b[2m${restore.marker}\x1b[0m\r\n`);
        terminal.resize(size.columns, size.rows);
      }
      const resumeToken = createResumeToken();
      const process = spawn(options.program, options.args, {
        name: 'xterm-256color',
        cols: size.columns,
        rows: size.rows,
        cwd: options.cwd,
        env: { ...options.env, OSC7577_TOKEN: resumeToken },
        encoding: null,
        useConptyDll: globalThis.process.platform === 'win32',
        conptyInheritCursor: restore !== undefined,
      });
      const shell = new Shell(terminal, serializer, process, resumeToken);
      if (options.commandLine !== undefined) {
        shell.#type(options.commandLine);
      }
      return shell;
    } catch (error) {
      terminal.dispose();
      throw error;
    }
  }

  /**
   * The size of the terminal.
   */
  get size(): Size {
    return { columns: this.#terminal.cols, rows: this.#terminal.rows };
  }

  /**
   * The number of clients attached.
   */
  get clients(): number {
    return this.#clients;
  }

  /**
   * The statuses the shell's programs report, sorted by id.
   */
  get statuses(): ProgramStatus[] {
    return this.#statuses.list();
  }

  /**
   * How the shell exited. Returns undefined if the shell has not exited.
   */
  get exit(): Exit | undefined {
    return this.#exit;
  }

  /**
   * Sets the most rows the buffer keeps above its viewport.
   */
  setScrollback(rows: number): void {
    this.#terminal.options.scrollback = rows;
  }

  /**
   * Adds a listener. Returns a function that clears the listener.
   */
  onEvent(listener: (event: ShellEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /**
   * Adds a client's listener. Returns a function that detaches the client.
   */
  attach(listener: (event: ShellEvent) => void): Promise<() => void> {
    return new Promise((resolve) => {
      this.#terminal.write('', () => {
        this.#listeners.add(listener);
        listener({ case: 'size', value: this.size });
        this.#clients++;
        this.#notify({ case: 'clients', value: this.#clients });
        listener({ case: 'buffer', value: this.#serialize() });
        if (this.#exit) {
          listener({ case: 'exit', value: this.#exit });
        }
        resolve(() => {
          if (this.#listeners.delete(listener)) {
            this.#clients--;
            this.#notify({ case: 'clients', value: this.#clients });
          }
        });
      });
    });
  }

  /**
   * Sends the listener a snapshot of the buffer.
   */
  resync(listener: (event: ShellEvent) => void): void {
    this.#terminal.write('', () => listener({ case: 'buffer', value: this.#serialize() }));
  }

  /**
   * Returns the escape sequences that reproduce the buffer.
   */
  snapshot(): Promise<Buffer> {
    return new Promise((resolve) => {
      this.#terminal.write('', () => resolve(this.#serialize()));
    });
  }

  /**
   * Writes to the shell's input.
   */
  write(input: Uint8Array): void {
    if (this.#exit) {
      return;
    }
    this.#process.write(Buffer.from(input.buffer, input.byteOffset, input.byteLength) as unknown as string);
  }

  /**
   * Sets a status of a program in the shell.
   */
  setStatus(status: ProgramStatus): Promise<void> {
    return this.#report({ case: 'status', value: status });
  }

  /**
   * Deletes the status with `id` and every status nested under it.
   */
  deleteStatus(id: string): Promise<void> {
    return this.#report({ case: 'clear', id });
  }

  /**
   * Resizes the terminal and pseudoterminal.
   */
  resize(size: Size): void {
    if (size.columns === this.#terminal.cols && size.rows === this.#terminal.rows) {
      return;
    }
    this.#terminal.resize(size.columns, size.rows);
    if (!this.#exit) {
      this.#process.resize(size.columns, size.rows);
    }
    this.#notify({ case: 'size', value: this.size });
  }

  /**
   * Kills the shell.
   */
  kill(): Promise<Exit> {
    if (!this.#exit) {
      this.#process.kill();
      if (process.platform !== 'win32') {
        const timer = setTimeout(() => this.#process.kill('SIGKILL'), KILL_TIMEOUT);
        void this.exited.then(() => clearTimeout(timer));
      }
    }
    return this.exited;
  }

  /**
   * Releases the buffer. Throws if the shell has not exited.
   */
  dispose(): void {
    if (!this.#exit) {
      throw new Error('the shell has not exited');
    }
    if (!this.#disposed) {
      this.#disposed = true;
      this.#listeners.clear();
      this.#terminal.dispose();
    }
  }

  /**
   * Types the command line once the shell reads input at its first prompt.
   */
  #type(commandLine: string): void {
    const { parser } = this.#terminal;
    let timer: NodeJS.Timeout | undefined;
    void this.exited.then(() => clearTimeout(timer));

    const type = () => {
      clearTimeout(timer);
      prompt.dispose();
      paste.dispose();
      const pasted = this.#terminal.modes.bracketedPasteMode;
      this.write(Buffer.from(pasted ? `\x1b[200~${commandLine}\x1b[201~\r` : `${commandLine}\r`));
    };

    const prompt = parser.registerOscHandler(133, (data) => {
      if (data.startsWith('B')) {
        type();
      }
      return false;
    });
    const paste = parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => {
      if (params.includes(2004)) {
        clearTimeout(timer);
        timer = setTimeout(() => this.#terminal.modes.bracketedPasteMode && type(), UNMARKED_TIMEOUT);
      }
      return false;
    });
  }

  #write(chunk: string | Uint8Array): void {
    if (this.#disposed) {
      return;
    }
    const output = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    this.#pending += output.byteLength;
    if (this.#pending > PAUSE_BYTES && !this.#paused) {
      this.#paused = true;
      this.#process.pause();
    }
    this.#terminal.write(output, () => {
      this.#pending -= output.byteLength;
      if (this.#paused && this.#pending < RESUME_BYTES) {
        this.#paused = false;
        this.#process.resume();
      }
      this.#notify({ case: 'output', value: output });
    });
  }

  #report(report: StatusReport): Promise<void> {
    return new Promise((resolve) => {
      this.#terminal.write('', () => {
        this.#notifyStatuses(!this.#exit && this.#statuses.apply(report));
        resolve();
      });
    });
  }

  #notifyStatuses(changed: boolean): void {
    if (changed) {
      this.#notify({ case: 'statuses', value: this.statuses });
    }
  }

  #notify(event: ShellEvent): void {
    for (const listener of this.#listeners) {
      listener(event);
    }
  }

  #serialize(): Buffer {
    return Buffer.from(this.#serializer.serialize());
  }
}

/**
 * Writes to the terminal and settles once the buffer has applied it.
 */
function apply(terminal: Terminal, data: string | Uint8Array): Promise<void> {
  return new Promise((resolve) => terminal.write(data, resolve));
}

function toExit(event: { exitCode: number; signal?: number }): Exit {
  return event.signal ? { case: 'signal', value: signalName(event.signal) } : { case: 'code', value: event.exitCode };
}

function signalName(signal: number): string {
  for (const [name, number] of Object.entries(os.constants.signals)) {
    if (number === signal) {
      return name;
    }
  }
  return `SIG${signal}`;
}
