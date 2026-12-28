import type { Stats } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { MessageInitShape } from '@bufbuild/protobuf';
import type { DaemonSettings, TerminalCommand } from '@elsewise/daemon-plugin';
import { isEqual } from '@elsewise/otherwise';
import { Code, type HandlerContext, type ServiceImpl, TransportError } from '@elsewise/transport';
import type { AgentServiceImpl } from '../agent/service';
import { isDirectory } from '../fs/directory';
import { attempt, attemptEach, errnoOf } from '../fs/error';
import { toNativeAbsolutePath, toNativePathOrRoot, toProtocolPath } from '../fs/path';
import {
  type AttachTerminalRequest,
  type AttachTerminalResponseSchema,
  type CreateTerminalRequest,
  type DeleteProgramResumeRequest,
  type DeleteProgramStatusRequest,
  DeleteTerminalsResponse_Failure_Reason as DeleteReason,
  type DeleteTerminalsRequest,
  type ExecRequest,
  type ExecResponseSchema,
  type GetTerminalsRequest,
  type SetProgramResumeRequest,
  type SetProgramStatusRequest,
  type Size as SizeMessage,
  type TerminalSchema,
  type TerminalService,
  type UpdateTerminalRequest,
  type WatchTerminalsRequest,
  type WatchTerminalsResponseSchema,
} from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { fromProtoCommand } from './command-proto';
import { exec } from './exec';
import type { Shell, ShellEvent, Size } from './shell';
import { loginShell, type Outcome, Shells, type StartOptions } from './shells';
import { guardStatus } from './status';
import { fromProtoStatus, toProtoStatus } from './status-proto';
import type { TerminalRow, TerminalStore, TerminalSummaryRow } from './store';

type TerminalInit = MessageInitShape<typeof TerminalSchema>;
type ExecEvent = MessageInitShape<typeof ExecResponseSchema>;
type AttachEvent = MessageInitShape<typeof AttachTerminalResponseSchema>;
type WatchEvent = MessageInitShape<typeof WatchTerminalsResponseSchema>;

const DEFAULT_SIZE: Size = { columns: 80, rows: 24 };
const MAX_CELLS = 65_535; // The most columns or rows a pseudoterminal's window size holds.

/**
 * The `TerminalService`.
 */
export class TerminalServiceImpl implements ServiceImpl<typeof TerminalService> {
  readonly #store: TerminalStore;
  readonly #agents: AgentServiceImpl;
  readonly #shells: Shells;
  readonly #settings: () => DaemonSettings['terminal'];
  readonly #listeners = new Set<() => void>();

  constructor(
    store: TerminalStore,
    agents: AgentServiceImpl,
    settings: () => DaemonSettings['terminal'],
    integrationsDirectory: string,
  ) {
    this.#store = store;
    this.#agents = agents;
    this.#shells = new Shells(store, settings, integrationsDirectory);
    this.#settings = settings;
    this.#shells.onChange(() => this.#notify());
  }

  /**
   * Kills the shells of the workspace's terminals.
   */
  async killWorkspace(workspaceId: string, outcome: Exclude<Outcome, 'exited'>): Promise<() => void> {
    const release = await this.#shells.killWorkspace(workspaceId, outcome);
    return () => {
      release();
      this.#notify();
    };
  }

  /**
   * Sets the most rows each running shell keeps above its viewport.
   */
  setScrollback(rows: number): void {
    this.#shells.setScrollback(rows);
  }

  /**
   * Gracefully closes every shell.
   */
  close(): Promise<void> {
    return this.#shells.close();
  }

  async getDefaultShell() {
    const { program, args } = await loginShell();
    return { command: [program, ...args].map((part) => (/\s/.test(part) ? `"${part}"` : part)).join(' ') };
  }

  async *exec(request: ExecRequest, { signal }: HandlerContext): AsyncGenerator<ExecEvent> {
    const { maxQueuedBytes } = this.#settings();
    if (request.program === '' || request.program.includes('\0')) {
      throw new TransportError(Code.INVALID_ARGUMENT, 'the program must not be empty');
    }
    const cwd = toNativeAbsolutePath(request.absolutePath);
    await attempt(() => refuseMissingDirectory(cwd));
    const events = exec(
      {
        program: request.program,
        args: request.args,
        cwd,
        env: request.env,
        stdin: request.stdin,
        maxQueuedBytes,
      },
      signal,
    );
    for await (const event of events) {
      yield {
        event: event.case === 'exit' ? { case: 'exit', value: { cause: event.value } } : event,
      };
    }
  }

  createTerminal(request: CreateTerminalRequest) {
    const { defaultName } = this.#settings();
    return attempt(async () => {
      const workspace = await this.#store.getWorkspace(request.workspaceId);
      if (!workspace) {
        throw new TransportError(Code.NOT_FOUND, 'the workspace does not exist');
      }

      await refuseMissingDirectory(toNativePathOrRoot(workspace.absolute_path, request.relativePath));
      if (
        [request.program, ...request.args].some((part) => part.includes('\0')) ||
        (request.program === '' && request.args.length > 0)
      ) {
        throw new TransportError(Code.INVALID_ARGUMENT, 'the program must not be empty');
      }
      if (request.agentId !== '' && request.program !== '') {
        throw new TransportError(Code.INVALID_ARGUMENT, 'a terminal runs either an agent or a program');
      }
      if (request.agentId !== '' && !this.#agents.has(request.agentId)) {
        throw new TransportError(Code.NOT_FOUND, `the agent ${request.agentId} does not exist`);
      }

      let name = request.name;
      if (name === '') {
        const taken = new Set((await this.#store.getTerminals(workspace.id)).map((terminal) => terminal.name));
        name = defaultName;
        for (let number = 1; taken.has(name); number++) {
          name = `${defaultName} (${number})`;
        }
      }
      const terminal = await this.#store.createTerminal({
        workspace_id: workspace.id,
        name,
        relative_path: request.relativePath,
        env: JSON.stringify(request.env),
        program: request.program,
        args: JSON.stringify(request.args),
        restore: request.restore ? 1 : 0,
        agent_id: request.agentId === '' ? null : request.agentId,
        columns: DEFAULT_SIZE.columns,
        rows: DEFAULT_SIZE.rows,
      });
      this.#notify();
      return { terminal: this.#terminalOf(terminal) };
    });
  }

  async *watchTerminals(request: WatchTerminalsRequest, { signal }: HandlerContext): AsyncGenerator<WatchEvent> {
    const workspaceId = request.workspaceId === '' ? undefined : request.workspaceId;
    const workspace =
      workspaceId === undefined ? undefined : await attempt(() => this.#store.getWorkspace(workspaceId));
    if (workspaceId !== undefined && !workspace) {
      throw new TransportError(Code.NOT_FOUND, 'the workspace does not exist');
    }

    let dirty = true;
    let wake: (() => void) | undefined;
    const mark = () => {
      dirty = true;
      wake?.();
    };
    this.#listeners.add(mark);
    signal.addEventListener('abort', mark, { once: true });

    let sent: Map<string, TerminalInit> | undefined;
    try {
      while (!signal.aborted) {
        if (dirty) {
          dirty = false;
          const rows = await attempt(() => this.#store.getTerminals(workspaceId));
          const current = new Map(rows.map((row) => [row.id, this.#terminalOf(row)]));
          const terminals = [...current].flatMap(([id, terminal]) =>
            sent?.has(id) && isEqual(sent.get(id), terminal) ? [] : [terminal],
          );
          const deletedTerminalIds = [...(sent?.keys() ?? [])].filter((id) => !current.has(id));
          if (!sent || terminals.length > 0 || deletedTerminalIds.length > 0) {
            yield { terminals, deletedTerminalIds };
          }
          sent = current;
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      signal.removeEventListener('abort', mark);
      this.#listeners.delete(mark);
    }
  }

  getTerminals(request: GetTerminalsRequest) {
    return attempt(async () => {
      if (request.workspaceId !== '' && !(await this.#store.getWorkspace(request.workspaceId))) {
        throw new TransportError(Code.NOT_FOUND, 'the workspace does not exist');
      }
      const rows = await this.#store.getTerminals(request.workspaceId === '' ? undefined : request.workspaceId);
      return { terminals: rows.map((row) => this.#terminalOf(row)) };
    });
  }

  updateTerminal(request: UpdateTerminalRequest) {
    return attempt(async () => {
      if (request.name === '') {
        throw new TransportError(Code.INVALID_ARGUMENT, 'the name must not be empty');
      }
      const terminal = await this.#store.updateTerminal(request.terminalId, { name: request.name });
      if (!terminal) {
        throw new TransportError(Code.NOT_FOUND, 'the terminal does not exist');
      }
      this.#notify();
      return { terminal: this.#terminalOf(terminal) };
    });
  }

  deleteTerminals(request: DeleteTerminalsRequest) {
    return attempt(async () => {
      const failures = await attemptEach(request.terminalIds, async (terminalId) => {
        const terminal = await this.#refuseMissingTerminal(terminalId);
        const release = await this.#shells.kill(terminal.id, 'deleted');
        try {
          await this.#store.deleteTerminal(terminal.id);
        } finally {
          release();
        }
      });
      this.#notify();
      return {
        failures: failures.map(({ item, error }) => ({
          terminalId: item,
          reason: error.code === Code.NOT_FOUND ? DeleteReason.NOT_FOUND : DeleteReason.OTHER,
          message: error.message,
        })),
      };
    });
  }

  async *attachTerminal(
    requests: AsyncIterable<AttachTerminalRequest>,
    { signal }: HandlerContext,
  ): AsyncGenerator<AttachEvent> {
    const { maxQueuedBytes } = this.#settings();
    const iterator = requests[Symbol.asyncIterator]();
    const first = await iterator.next();
    if (first.done || first.value.event.case !== 'open') {
      throw new TransportError(Code.INVALID_ARGUMENT, 'the first request must open the stream');
    }

    const open = first.value.event.value;
    const requestedSize = open.size ? guardSize(open.size) : undefined;
    if (Object.keys(open.env).some((name) => name === '' || name.includes('=') || name.includes('\0'))) {
      throw new TransportError(Code.INVALID_ARGUMENT, 'a variable has an invalid name');
    }

    const terminal = await attempt(() => this.#refuseMissingTerminal(open.terminalId));
    // Do not restart terminals which disabled restoration.
    if (terminal.restore === 0 && !this.#shells.get(terminal.id)) {
      const saved = (await this.#shells.saved(terminal.id)) ?? terminal;
      if (saved.buffer !== null || saved.exit_code !== null || saved.exit_signal !== null) {
        yield { event: { case: 'size', value: { columns: saved.columns, rows: saved.rows } } };
        yield { event: { case: 'clients', value: 1 } };
        yield { event: { case: 'buffer', value: saved.buffer ?? new Uint8Array() } };
        if (saved.exit_code !== null) {
          yield { event: { case: 'exit', value: { cause: { case: 'code', value: saved.exit_code } } } };
        } else if (saved.exit_signal !== null) {
          yield { event: { case: 'exit', value: { cause: { case: 'signal', value: saved.exit_signal } } } };
        }
        return;
      }
    }
    const shell = await attempt(() => this.#openShell(open.terminalId, { size: requestedSize, env: open.env }));

    let queue: Exclude<ShellEvent, { case: 'statuses' | 'resume' }>[] = [];
    let queued = 0; // The bytes of output in the queue.
    let resyncing = false;
    let wake: (() => void) | undefined;
    let failure: unknown;
    const notify = () => wake?.();
    const listener = (event: ShellEvent) => {
      switch (event.case) {
        case 'output':
          if (resyncing) {
            return; // Applied before the buffer is sent, these bytes will be covered by the sending buffer.
          }
          queued += event.value.byteLength;
          if (queued > maxQueuedBytes) {
            // The client is not keeping up, so a buffer taken after this output replaces the output it has not read.
            queue = queue.filter((held) => held.case !== 'output' && held.case !== 'buffer');
            queued = 0;
            resyncing = true;
            shell.resync(listener);
            return;
          }
          break;
        case 'buffer':
          resyncing = false;
          break;
        case 'statuses':
        case 'resume':
          return;
      }
      queue.push(event);
      notify();
    };
    const detach = await shell.attach(listener);
    signal.addEventListener('abort', notify, { once: true });

    // Handles incoming messages.
    void (async () => {
      for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
        const { event } = next.value;
        switch (event.case) {
          case 'open':
            throw new TransportError(Code.INVALID_ARGUMENT, 'the stream is already open');
          case 'input':
            shell.write(event.value);
            break;
          case 'resize':
            shell.resize(guardSize(event.value));
            break;
          default:
            throw new TransportError(Code.INVALID_ARGUMENT, 'the request carries no event');
        }
      }
    })().catch((error: unknown) => {
      failure = error;
      notify();
    });

    // Handles outgoing messages.
    try {
      while (!signal.aborted) {
        if (failure) {
          throw failure;
        }
        const next = queue.shift();
        if (next) {
          if (next.case === 'exit') {
            yield { event: { case: 'exit', value: { cause: next.value } } };
            return;
          }
          if (next.case === 'output') {
            queued -= next.value.byteLength;
          }
          yield { event: next };
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      detach();
      signal.removeEventListener('abort', notify);
    }
  }

  async setProgramStatus({ terminalId, status }: SetProgramStatusRequest) {
    const changed = guardStatus(fromProtoStatus(status));
    const shell = await this.#runningShell(terminalId);
    await shell?.setStatus(changed);
    return {};
  }

  async deleteProgramStatus({ terminalId, statusId }: DeleteProgramStatusRequest) {
    const shell = await this.#runningShell(terminalId);
    await shell?.deleteStatus(statusId);
    return {};
  }

  async setProgramResume(request: SetProgramResumeRequest) {
    await this.#updateResume(request.terminalId, fromProtoCommand(request));
    return {};
  }

  async deleteProgramResume({ terminalId }: DeleteProgramResumeRequest) {
    await this.#updateResume(terminalId, null);
    return {};
  }

  async #runningShell(terminalId: string): Promise<Shell | undefined> {
    const shell = this.#shells.get(terminalId);
    if (!shell) {
      await attempt(() => this.#refuseMissingTerminal(terminalId));
    }
    return shell;
  }

  async #updateResume(terminalId: string, resume: TerminalCommand | null): Promise<void> {
    const terminal = await attempt(() =>
      this.#store.updateTerminal(terminalId, { resume: resume ? JSON.stringify(resume) : null }),
    );
    if (!terminal) {
      throw new TransportError(Code.NOT_FOUND, 'the terminal does not exist');
    }
  }

  /**
   * Returns the terminal's shell and starts the shell if stopped.
   */
  async #openShell(terminalId: string, options: StartOptions): Promise<Shell> {
    const terminal = await this.#refuseMissingTerminal(terminalId);
    const running = this.#shells.get(terminal.id);
    if (running) {
      if (options.size) {
        running.resize(options.size);
      }
      return running;
    }
    const workspace = await this.#store.getWorkspace(terminal.workspace_id);
    if (!workspace) {
      throw new TransportError(Code.NOT_FOUND, 'the workspace does not exist');
    }
    const root = toNativeAbsolutePath(workspace.absolute_path);
    let cwd = toNativePathOrRoot(workspace.absolute_path, terminal.relative_path);
    while (cwd !== root && !(await isDirectory(cwd))) {
      cwd = path.dirname(cwd);
    }

    await refuseMissingDirectory(cwd);
    const agentId = terminal.agent_id;
    const startCommand =
      agentId === null
        ? undefined
        : async () =>
            fromProtoCommand(
              await this.#agents.command({
                agentId,
                terminalId: terminal.id,
                projectId: workspace.project_id,
                workspaceId: workspace.id,
                absolutePath: toProtocolPath(cwd),
              }),
            );
    try {
      return await this.#shells.start(terminal.id, cwd, { ...options, startCommand });
    } catch (error) {
      if (error instanceof TransportError) {
        throw error;
      }
      throw new TransportError(Code.FAILED_PRECONDITION, `the shell could not start: ${messageOf(error)}`);
    }
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }

  async #refuseMissingTerminal(terminalId: string): Promise<TerminalRow> {
    const row = await this.#store.getTerminal(terminalId);
    if (!row) {
      throw new TransportError(Code.NOT_FOUND, 'the terminal does not exist');
    }
    return row;
  }

  #terminalOf(terminal: TerminalSummaryRow): TerminalInit {
    const state = this.#shells.stateOf(terminal);
    return {
      workspaceId: terminal.workspace_id,
      id: terminal.id,
      name: terminal.name,
      state:
        state.case === 'exited'
          ? { case: 'exited', value: { exit: { cause: state.value } } }
          : { case: state.case, value: {} },
      clients: this.#shells.clientsOf(terminal.id),
      relativePath: terminal.relative_path,
      program: terminal.program,
      args: JSON.parse(terminal.args),
      restore: terminal.restore === 1,
      agentId: terminal.agent_id ?? '',
      statuses: this.#shells.statusesOf(terminal.id).map(toProtoStatus),
    };
  }
}

function guardSize(size: SizeMessage): Size {
  const { columns, rows } = size;
  if (columns < 1 || rows < 1 || columns > MAX_CELLS || rows > MAX_CELLS) {
    throw new TransportError(Code.INVALID_ARGUMENT, `${columns}x${rows} is not a valid size`);
  }
  return { columns, rows };
}

async function refuseMissingDirectory(nativePath: string): Promise<void> {
  let stats: Stats;
  try {
    stats = await fs.stat(nativePath);
  } catch (error) {
    if (errnoOf(error) === 'ENOENT' || errnoOf(error) === 'ENOTDIR') {
      throw new TransportError(Code.FAILED_PRECONDITION, 'the directory does not exist');
    }
    throw error;
  }

  if (!stats.isDirectory()) {
    throw new TransportError(Code.FAILED_PRECONDITION, 'the path is not a directory');
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
