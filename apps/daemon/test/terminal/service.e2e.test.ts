import { mkdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  type AttachTerminalResponse,
  ProgramStatus_Blocked_Type as BlockedType,
  DeleteTerminalsResponse_Failure_Reason as DeleteReason,
  type ExecResponse,
  type Terminal,
} from '../../src/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { collect } from '../harness';
import { TerminalHarness } from './harness';

const SIZE = { columns: 80, rows: 24 };
const STATUS = { id: 'agents/2', state: { case: 'done', value: {} } } as const;

let harness: TerminalHarness;
let workspaceId: string;
let workspacePath: string;

beforeEach(async () => {
  harness = await TerminalHarness.start({ saveDelay: 50 });
  ({ id: workspaceId, absolutePath: workspacePath } = await harness.workspace());
});

afterEach(async () => {
  await harness.close();
});

async function create(name = ''): Promise<Terminal> {
  const { terminal } = await harness.client.createTerminal({ workspaceId, name });
  return terminal as Terminal;
}

async function createProgram(args: string[]): Promise<Terminal> {
  const { terminal } = await harness.client.createTerminal({ workspaceId, program: process.execPath, args });
  return terminal as Terminal;
}

async function getTerminals(workspace = workspaceId): Promise<Terminal[]> {
  return (await harness.client.getTerminals({ workspaceId: workspace })).terminals;
}

/**
 * Attaches to the terminal and gathers what arrives.
 */
function attach(terminalId: string, size: typeof SIZE | null = SIZE, env: Record<string, string> = {}) {
  const call = harness.client.attachTerminal();
  const { seen, ended } = collect(call.responses);
  void call.send({ event: { case: 'open', value: { terminalId, size: size ?? undefined, env } } });
  return {
    seen,
    ended,
    type: (input: string) => void call.send({ event: { case: 'input', value: Buffer.from(input) } }),
    resize: (columns: number, rows: number) => void call.send({ event: { case: 'resize', value: { columns, rows } } }),
    cancel: () => call.cancel(),
    events: () => seen.map((response) => response.event.case),
    sizes: () => seen.flatMap(({ event }) => (event.case === 'size' ? [event.value] : [])),
    clients: () => seen.flatMap(({ event }) => (event.case === 'clients' ? [event.value] : [])),
    text: () => textOf(seen),
    buffer: () => textOf(seen.filter((response) => response.event.case === 'buffer')),
    exit: () => seen.find((response) => response.event.case === 'exit')?.event.value,
  };
}

function textOf(responses: AttachTerminalResponse[]): string {
  const chunks = responses.flatMap(({ event }) =>
    event.case === 'buffer' || event.case === 'output' ? [event.value] : [],
  );
  return Buffer.concat(chunks).toString();
}

describe('SetProgramStatus', () => {
  test('sets status', async () => {
    const terminal = await create();
    const attached = attach(terminal.id);
    await expect.poll(() => attached.events()).toContain('buffer');

    await harness.client.setProgramStatus({ terminalId: terminal.id, status: STATUS });

    expect((await getTerminals())[0]?.statuses).toMatchObject([STATUS]);
  });

  test('ignores terminal that is not running', async () => {
    const terminal = await create();

    await harness.client.setProgramStatus({ terminalId: terminal.id, status: STATUS });

    expect((await getTerminals())[0]?.statuses).toEqual([]);
  });

  test('fails with INVALID_ARGUMENT for title over 192 bytes', async () => {
    const terminal = await create();
    const long = { ...STATUS, title: 'a'.repeat(193) };
    await expect(harness.client.setProgramStatus({ terminalId: terminal.id, status: long })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('fails with NOT_FOUND for terminal that does not exist', async () => {
    await expect(harness.client.setProgramStatus({ terminalId: 'missing', status: STATUS })).rejects.toMatchObject({
      code: Code.NOT_FOUND,
    });
  });
});

describe('DeleteProgramStatus', () => {
  test('deletes status and those nested under it', async () => {
    const terminal = await create();
    const attached = attach(terminal.id);
    await expect.poll(() => attached.events()).toContain('buffer');
    for (const id of ['agents', 'agents/2', 'build']) {
      await harness.client.setProgramStatus({ terminalId: terminal.id, status: { ...STATUS, id } });
    }

    await harness.client.deleteProgramStatus({ terminalId: terminal.id, statusId: 'agents' });

    expect((await getTerminals())[0]?.statuses).toMatchObject([{ id: 'build' }]);
  });

  test('fails with NOT_FOUND for terminal that does not exist', async () => {
    await expect(harness.client.deleteProgramStatus({ terminalId: 'missing' })).rejects.toMatchObject({
      code: Code.NOT_FOUND,
    });
  });
});

describe('SetProgramResume', () => {
  test('replaces command run when terminal starts again', async () => {
    const terminal = await createProgram(['-p', '"started"']);
    await attach(terminal.id).ended;
    for (const text of ['first', 'second']) {
      const args = ['-p', JSON.stringify(text)];
      await harness.client.setProgramResume({ terminalId: terminal.id, program: process.execPath, args });
    }

    const attached = attach(terminal.id);
    await attached.ended;

    expect(attached.text()).toContain('second');
    expect(attached.text()).not.toContain('first');
  });

  test('fails with INVALID_ARGUMENT for command without program', async () => {
    const terminal = await create();
    await expect(harness.client.setProgramResume({ terminalId: terminal.id })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('fails with NOT_FOUND for terminal that does not exist', async () => {
    await expect(harness.client.setProgramResume({ terminalId: 'missing', program: 'claude' })).rejects.toMatchObject({
      code: Code.NOT_FOUND,
    });
  });
});

describe('DeleteProgramResume', () => {
  test('runs program again when terminal starts again', async () => {
    const terminal = await createProgram(['-p', '"started"']);
    await attach(terminal.id).ended;
    const args = ['-p', '"resumed"'];
    await harness.client.setProgramResume({ terminalId: terminal.id, program: process.execPath, args });

    await harness.client.deleteProgramResume({ terminalId: terminal.id });

    const attached = attach(terminal.id);
    await attached.ended;
    expect(attached.text().match(/started|resumed/g)).toEqual(['started', 'started']);
  });

  test('fails with NOT_FOUND for terminal that does not exist', async () => {
    await expect(harness.client.deleteProgramResume({ terminalId: 'missing' })).rejects.toMatchObject({
      code: Code.NOT_FOUND,
    });
  });
});

describe('GetDefaultShell', () => {
  test.skipIf(process.platform === 'win32')('returns the login shell', async () => {
    expect(await harness.client.getDefaultShell({})).toMatchObject({
      command: `${process.env.SHELL || '/bin/sh'} -l`,
    });
  });
});

describe('CreateTerminal', () => {
  test('creates a stopped terminal named Terminal, numbered if taken', async () => {
    const terminal = await create();
    expect(terminal).toMatchObject({ workspaceId, name: 'Terminal', state: { case: 'stopped' } });
    expect(await create()).toMatchObject({ name: 'Terminal (1)' });
    expect(await create('Build')).toMatchObject({ name: 'Build' });
  });

  test('names a terminal by the default name in the settings, numbered if taken', async () => {
    await harness.close();
    harness = await TerminalHarness.start({ defaultName: 'Shell' });
    ({ id: workspaceId, absolutePath: workspacePath } = await harness.workspace());

    expect(await create()).toMatchObject({ name: 'Shell' });
    expect(await create()).toMatchObject({ name: 'Shell (1)' });
  });

  test('returns the directory, the program, its arguments and whether the terminal is restored', async () => {
    await mkdir(path.join(workspacePath, 'scripts'));
    const { terminal } = await harness.client.createTerminal({
      workspaceId,
      relativePath: 'scripts',
      env: { TOKEN: 'secret' },
      program: 'npm',
      args: ['test'],
      restore: false,
    });
    const expected = { relativePath: 'scripts', program: 'npm', args: ['test'], restore: false };
    expect(terminal).toMatchObject(expected);
    expect(await getTerminals()).toMatchObject([expected]);
    expect(await create()).toMatchObject({ relativePath: '', program: '', args: [], restore: true });
  });

  test('fails with INVALID_ARGUMENT for a directory outside the workspace', async () => {
    await expect(harness.client.createTerminal({ workspaceId, relativePath: '../other' })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('fails with FAILED_PRECONDITION for a directory that does not exist', async () => {
    await expect(harness.client.createTerminal({ workspaceId, relativePath: 'missing' })).rejects.toMatchObject({
      code: Code.FAILED_PRECONDITION,
    });
  });

  test('fails with INVALID_ARGUMENT for arguments without a program', async () => {
    await expect(harness.client.createTerminal({ workspaceId, args: ['test'] })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('fails with INVALID_ARGUMENT for an agent with a program', async () => {
    const created = harness.client.createTerminal({ workspaceId, agentId: '@acme/claude', program: 'claude' });
    await expect(created).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails with NOT_FOUND for an agent that does not exist', async () => {
    const created = harness.client.createTerminal({ workspaceId, agentId: '@acme/claude' });
    await expect(created).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });

  test('fails with NOT_FOUND for a workspace that does not exist', async () => {
    await expect(harness.client.createTerminal({ workspaceId: 'missing' })).rejects.toMatchObject({
      code: Code.NOT_FOUND,
    });
  });
});

describe('GetTerminals', () => {
  test('returns the terminals of the workspace sorted by oldest first', async () => {
    const a = await create('a');
    const b = await create('b');
    const other = await harness.workspace('Other');
    await harness.client.createTerminal({ workspaceId: other.id, name: 'c' });
    expect((await getTerminals()).map((terminal) => terminal.id)).toEqual([a.id, b.id]);
    expect((await getTerminals('')).map((terminal) => terminal.name)).toEqual(['a', 'b', 'c']);
  });

  test('fails with NOT_FOUND for a workspace that does not exist', async () => {
    await expect(getTerminals('missing')).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});

describe('WatchTerminals', () => {
  function watch(workspace = workspaceId) {
    const { seen, ended } = collect(harness.client.watchTerminals({ workspaceId: workspace }));
    return {
      seen,
      ended,
      last: (terminalId: string) =>
        seen.flatMap(({ terminals }) => terminals.filter((terminal) => terminal.id === terminalId)).at(-1),
      deleted: () => seen.flatMap(({ deletedTerminalIds }) => deletedTerminalIds),
    };
  }

  test('sends every terminal first, then the ones created, renamed and deleted', async () => {
    const a = await create('a');
    const watched = watch();
    await expect.poll(() => watched.seen).toHaveLength(1);
    expect(watched.seen[0]).toMatchObject({ terminals: [{ id: a.id, name: 'a' }], deletedTerminalIds: [] });

    const b = await create('b');
    await expect.poll(() => watched.last(b.id)).toMatchObject({ name: 'b' });
    await harness.client.updateTerminal({ terminalId: a.id, name: 'renamed' });
    await expect.poll(() => watched.last(a.id)).toMatchObject({ name: 'renamed' });
    expect(watched.seen.at(-1)?.terminals.map((terminal) => terminal.id)).toEqual([a.id]);
    await harness.client.deleteTerminals({ terminalIds: [b.id] });
    await expect.poll(() => watched.deleted()).toEqual([b.id]);
  });

  test('sends an empty response first for a workspace without terminals', async () => {
    const watched = watch();
    await expect.poll(() => watched.seen).toEqual([expect.objectContaining({ terminals: [] })]);
  });

  test('sends the state and clients of a shell as they change', async () => {
    const terminal = await create();
    const watched = watch('');
    const attached = attach(terminal.id);
    await expect.poll(() => watched.last(terminal.id)).toMatchObject({ state: { case: 'running' }, clients: 1 });
    attached.type('exit 3\r');
    await expect
      .poll(() => watched.last(terminal.id))
      .toMatchObject({ state: { case: 'exited', value: { exit: { cause: { value: 3 } } } }, clients: 0 });
  });

  test('sends the statuses a program reports', async () => {
    const script = [
      "const report = (body) => process.stdout.write('\\x1b]7501;' + body + '\\x1b\\\\');",
      "report('state=working:app=demo:progress=40:msg=' + Buffer.from('Building').toString('base64'));",
      "report('state=blocked:kind=question:id=agents/2');",
      "process.stdin.on('data', () => report('state=clear'));",
    ].join(' ');
    const { terminal } = await harness.client.createTerminal({
      workspaceId,
      program: process.execPath,
      args: ['-e', script],
    });
    const watched = watch();
    const attached = attach(terminal?.id ?? '');
    await expect
      .poll(() => watched.last(terminal?.id ?? '')?.statuses)
      .toMatchObject([
        {
          id: '',
          app: 'demo',
          message: 'Building',
          state: { case: 'working', value: { progress: { percent: 40 } } },
        },
        { id: 'agents/2', app: 'demo', state: { case: 'blocked', value: { type: BlockedType.QUESTION } } },
      ]);
    expect((await getTerminals())[0]?.statuses).toHaveLength(2);
    attached.type('x\r');
    await expect.poll(() => watched.last(terminal?.id ?? '')?.statuses).toEqual([]);
  });

  test('sends the terminals deleted with their project', async () => {
    const other = await harness.workspace('Other');
    const { terminal } = await harness.client.createTerminal({ workspaceId: other.id });
    const watched = watch('');
    await expect.poll(() => watched.seen).toHaveLength(1);
    await harness.projects.deleteProjects({ projectIds: [other.projectId] });
    await expect.poll(() => watched.deleted()).toEqual([terminal?.id]);
  });

  test('fails with NOT_FOUND for a workspace that does not exist', async () => {
    await expect(watch('missing').ended).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});

describe('UpdateTerminal', () => {
  test('renames the terminal', async () => {
    const terminal = await create('a');
    const { terminal: updated } = await harness.client.updateTerminal({ terminalId: terminal.id, name: 'b' });
    expect(updated).toMatchObject({ id: terminal.id, name: 'b' });
    expect(await getTerminals()).toMatchObject([{ name: 'b' }]);
  });

  test('fails with INVALID_ARGUMENT for an empty name', async () => {
    const terminal = await create('a');
    await expect(harness.client.updateTerminal({ terminalId: terminal.id, name: '' })).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('fails with NOT_FOUND for a terminal that does not exist', async () => {
    await expect(harness.client.updateTerminal({ terminalId: 'missing', name: 'b' })).rejects.toMatchObject({
      code: Code.NOT_FOUND,
    });
  });
});

describe('DeleteTerminals', () => {
  test('deletes the terminals and reports each one that fails', async () => {
    const terminal = await create();
    const other = await create();
    await expect(
      harness.client.deleteTerminals({ terminalIds: [terminal.id, 'missing', other.id] }),
    ).resolves.toMatchObject({
      failures: [{ terminalId: 'missing', reason: DeleteReason.NOT_FOUND, message: 'the terminal does not exist' }],
    });
    expect(await getTerminals()).toEqual([]);
  });

  test('kills the shell and ends the streams attached to it', async () => {
    const terminal = await create();
    const attached = attach(terminal.id);
    await expect.poll(() => getTerminals()).toMatchObject([{ state: { case: 'running' } }]);
    await harness.client.deleteTerminals({ terminalIds: [terminal.id] });
    await attached.ended;
    expect(attached.exit()).toBeDefined();
  });
});

describe('AttachTerminal', () => {
  test('starts the shell, streams its output and ends with its exit', async () => {
    const terminal = await create();
    const attached = attach(terminal.id);
    await expect.poll(() => attached.events()).toContain('buffer');
    expect(attached.events().slice(0, 3)).toEqual(['size', 'clients', 'buffer']);
    expect(attached.sizes()).toMatchObject([SIZE]);
    expect(attached.clients()).toEqual([1]);
    expect(await getTerminals()).toMatchObject([{ state: { case: 'running' }, clients: 1 }]);
    attached.type('echo hel""lo\r');
    await expect.poll(() => attached.text()).toContain('hello');
    attached.type('exit 3\r');
    await attached.ended;
    expect(attached.exit()).toMatchObject({ cause: { case: 'code', value: 3 } });
    expect(await getTerminals()).toMatchObject([
      { state: { case: 'exited', value: { exit: { cause: { value: 3 } } } }, clients: 0 },
    ]);
  });

  test('restores the buffer of the last shell before starting the next one at the saved size', async () => {
    const terminal = await create();
    const first = attach(terminal.id, { columns: 100, rows: 30 });
    first.type('echo hel""lo\r');
    await expect.poll(() => first.text()).toContain('hello');
    first.type('exit 3\r');
    await first.ended;

    const second = attach(terminal.id, null);
    await expect.poll(() => second.events()).toContain('buffer');
    expect(second.sizes()).toMatchObject([{ columns: 100, rows: 30 }]);
    const buffer = second.buffer();
    expect(buffer.indexOf('hello')).toBeGreaterThanOrEqual(0);
    expect(buffer.indexOf('shell exited with code 3')).toBeGreaterThan(buffer.indexOf('hello'));
    second.type('echo aga""in\r');
    await expect.poll(() => second.text()).toContain('again');
    expect(await getTerminals()).toMatchObject([{ state: { case: 'running' } }]);
    second.cancel();
  });

  test('streams to every attached client and takes the latest size while informing every client', async () => {
    const terminal = await create();
    const a = attach(terminal.id);
    await expect.poll(() => a.events()).toContain('buffer');
    const b = attach(terminal.id, { columns: 100, rows: 30 });
    await expect.poll(() => b.events()).toContain('buffer');
    expect(b.sizes()).toMatchObject([{ columns: 100, rows: 30 }]);
    expect(b.clients()).toEqual([2]);
    await expect.poll(() => a.sizes()).toMatchObject([SIZE, { columns: 100, rows: 30 }]);
    expect(a.clients()).toEqual([1, 2]);
    expect(await getTerminals()).toMatchObject([{ clients: 2 }]);
    a.type('echo bo""th\r');
    await expect.poll(() => a.text()).toContain('both');
    await expect.poll(() => b.text()).toContain('both');
    b.cancel();
    await expect.poll(() => a.clients()).toEqual([1, 2, 1]);
    a.resize(120, 40);
    a.type('node -e "console.log(\'cols=\' + process.stdout.columns)"\r');
    await expect.poll(() => a.text()).toContain('cols=120');
    expect(a.sizes()).toMatchObject([SIZE, { columns: 100, rows: 30 }, { columns: 120, rows: 40 }]);
    a.cancel();
  });

  test('leaves the existing size for an open that does not specify one', async () => {
    const terminal = await create();
    const a = attach(terminal.id, null);
    await expect.poll(() => a.events()).toContain('buffer');
    expect(a.sizes()).toMatchObject([SIZE]);
    a.resize(100, 30);
    const b = attach(terminal.id, null);
    await expect.poll(() => b.events()).toContain('buffer');
    expect(b.sizes()).toMatchObject([{ columns: 100, rows: 30 }]);
    expect(a.sizes()).toMatchObject([SIZE, { columns: 100, rows: 30 }]);
    a.cancel();
    b.cancel();
  });

  test('shares one shell between concurrent attaches', async () => {
    const terminal = await create();
    const a = attach(terminal.id);
    const b = attach(terminal.id, { columns: 100, rows: 30 });
    await expect.poll(() => a.clients()).toContain(2);
    await expect.poll(() => b.clients()).toContain(2);
    expect(a.sizes()[0]).toEqual(b.sizes()[0]);
    expect([SIZE.columns, 100]).toContain(a.sizes()[0]?.columns);
    expect(await getTerminals()).toMatchObject([{ state: { case: 'running' }, clients: 2 }]);
    a.cancel();
    b.cancel();
  });

  test('keeps the buffer of a shell the daemon stops', async () => {
    const terminal = await create();
    const attached = attach(terminal.id);
    attached.type('echo kee""p\r');
    await expect.poll(() => attached.text()).toContain('keep');
    await harness.restart();
    expect(await getTerminals()).toMatchObject([{ state: { case: 'stopped' } }]);
    const again = attach(terminal.id);
    await expect.poll(() => again.events()).toContain('buffer');
    const buffer = again.buffer();
    expect(buffer.indexOf('daemon restarted')).toBeGreaterThan(buffer.indexOf('keep'));
    again.cancel();
  });

  test('replaces the output a client that exceeds the max queued bytes', async () => {
    await harness.close();
    harness = await TerminalHarness.start({ saveDelay: 50, maxQueuedBytes: 0 });
    workspaceId = (await harness.workspace()).id;
    const terminal = await create();
    const attached = attach(terminal.id);
    attached.type('echo hel""lo\r');
    await expect.poll(() => attached.buffer()).toContain('hello');
    expect(attached.events()).not.toContain('output');
    attached.cancel();
  });

  test.skipIf(process.platform === 'win32')('starts the shell with the variables of the settings', async () => {
    await harness.close();
    harness = await TerminalHarness.start({
      saveDelay: 50,
      shell: '/bin/sh',
      environment: { ELSEWISE_GREETING: 'hello' },
    });
    workspaceId = (await harness.workspace()).id;
    const terminal = await create();
    const attached = attach(terminal.id);
    attached.type('echo "$0 $ELSEWISE_GREETING"\r');
    await expect.poll(() => attached.text()).toContain('/bin/sh hello');
    attached.cancel();
  });

  test.skipIf(process.platform === 'win32')('starts the shell of the settings with its quoted argument', async () => {
    await harness.close();
    harness = await TerminalHarness.start({ saveDelay: 50, shell: `'/bin/sh' -c "echo one  two; cat"` });
    workspaceId = (await harness.workspace()).id;
    const attached = attach((await create()).id);
    await expect.poll(() => attached.text()).toContain('one two');
    attached.cancel();
  });

  test.skipIf(process.platform === 'win32')('starts the shell with the given variables', async () => {
    await harness.close();
    harness = await TerminalHarness.start({
      saveDelay: 50,
      shell: '/bin/sh',
      environment: { ELSEWISE_GREETING: 'hello', ELSEWISE_NAME: 'daemon' },
    });
    workspaceId = (await harness.workspace()).id;
    const { terminal } = await harness.client.createTerminal({ workspaceId, env: { ELSEWISE_NAME: 'terminal' } });
    const attached = attach((terminal as Terminal).id, SIZE, { ELSEWISE_GREETING: 'hi', ELSEWISE_NAME: 'user' });
    attached.type('echo "$ELSEWISE_GREETING $ELSEWISE_NAME"\r');
    await expect.poll(() => attached.text()).toContain('hi terminal');
    attached.cancel();
  });

  test.skipIf(process.platform === 'win32')('keeps the variables of a running shell', async () => {
    await harness.close();
    harness = await TerminalHarness.start({ saveDelay: 50, shell: '/bin/sh' });
    workspaceId = (await harness.workspace()).id;
    const terminal = await create();
    const first = attach(terminal.id, SIZE, { ELSEWISE_GREETING: 'first' });
    await expect.poll(() => first.events()).toContain('buffer');
    const second = attach(terminal.id, SIZE, { ELSEWISE_GREETING: 'second' });
    await expect.poll(() => second.events()).toContain('buffer');
    second.type('echo "greeting: $ELSEWISE_GREETING"\r');
    await expect.poll(() => second.text()).toContain('greeting: first');
    first.cancel();
    second.cancel();
  });

  test.each([[{ '': 'x' }], [{ 'A=B': 'x' }]])('fails with INVALID_ARGUMENT for the variables %j', async (env) => {
    const terminal = await create();
    const { ended } = attach(terminal.id, SIZE, env);
    await expect(ended).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails with INVALID_ARGUMENT for an empty size', async () => {
    const terminal = await create();
    const { ended } = attach(terminal.id, { columns: 0, rows: 24 });
    await expect(ended).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails with INVALID_ARGUMENT unless the first request opens the stream', async () => {
    const call = harness.client.attachTerminal();
    const { ended } = collect(call.responses);
    void call.send({ event: { case: 'input', value: Buffer.from('x') } });
    await expect(ended).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails with NOT_FOUND for a terminal that does not exist', async () => {
    const { ended } = attach('missing');
    await expect(ended).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });

  test('starts in the nearest directory that exists', async () => {
    await mkdir(path.join(workspacePath, 'scripts', 'build'), { recursive: true });
    const { terminal } = await harness.client.createTerminal({
      workspaceId,
      relativePath: 'scripts/build',
      program: process.execPath,
      args: ['-e', 'console.log(process.cwd())'],
    });
    await rm(path.join(workspacePath, 'scripts', 'build'), { recursive: true });

    const attached = attach(terminal?.id ?? '');
    await attached.ended;
    expect(attached.text()).toContain(`${await realpath(path.join(workspacePath, 'scripts'))}\r\n`);
  });

  test('starts in the workspace root once the directory is gone', async () => {
    await mkdir(path.join(workspacePath, 'scripts'));
    const { terminal } = await harness.client.createTerminal({
      workspaceId,
      relativePath: 'scripts',
      program: process.execPath,
      args: ['-e', 'console.log(process.cwd())'],
    });
    await rm(path.join(workspacePath, 'scripts'), { recursive: true });

    const attached = attach(terminal?.id ?? '');
    await attached.ended;
    expect(attached.text()).toContain(`${await realpath(workspacePath)}\r\n`);
  });

  test('does not run the program again for a terminal that is not restored', async () => {
    const { terminal } = await harness.client.createTerminal({
      workspaceId,
      program: process.execPath,
      args: ['-e', 'console.log("once")'],
      restore: false,
    });
    const first = attach(terminal?.id ?? '');
    await first.ended;

    const second = attach(terminal?.id ?? '');
    await second.ended;
    expect(second.text().split('once').length - 1).toBe(1);
    expect(second.exit()).toMatchObject({ cause: { case: 'code', value: 0 } });
    expect(await getTerminals()).toMatchObject([{ state: { case: 'exited' } }]);
  });

  test('runs the program in the directory with the variables', async () => {
    await mkdir(path.join(workspacePath, 'scripts'));
    const { terminal } = await harness.client.createTerminal({
      workspaceId,
      relativePath: 'scripts',
      env: { GREETING: 'hello' },
      program: process.execPath,
      args: ['-e', 'console.log(process.cwd(), process.env.GREETING)'],
    });
    const attached = attach(terminal?.id ?? '');
    await attached.ended;
    expect(attached.text()).toContain(`${await realpath(path.join(workspacePath, 'scripts'))} hello`);
    expect(attached.exit()).toMatchObject({ cause: { case: 'code', value: 0 } });
  });
});

describe('Exec', () => {
  async function run(program: string, args: string[], stdin = ''): Promise<ExecResponse[]> {
    const responses = harness.client.exec({
      program,
      args,
      absolutePath: harness.protocolRoot,
      env: { GREETING: 'hello' },
      stdin: Buffer.from(stdin),
    });
    const { seen, ended } = collect(responses);
    await ended;
    return seen;
  }

  test('streams the outputs then the exit code', async () => {
    const responses = await run(
      process.execPath,
      [
        '-e',
        "process.stdin.pipe(process.stdout); process.stderr.write(process.env.GREETING); process.stdin.on('end', () => process.exit(3))",
      ],
      'world',
    );
    const outputs = responses.map(({ event }) => [
      event.case,
      event.case === 'exit' ? event.value : Buffer.from(event.value as Uint8Array).toString(),
    ]);
    expect(outputs).toContainEqual(['stdout', 'world']);
    expect(outputs).toContainEqual(['stderr', 'hello']);
    expect(responses.at(-1)?.event).toMatchObject({ case: 'exit', value: { cause: { case: 'code', value: 3 } } });
  });

  test('fails with NOT_FOUND for a program that does not exist', async () => {
    await expect(run('elsewise-no-such-program', [])).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });

  test('kills the program when the stream is cancelled', async () => {
    const controller = new AbortController();
    const responses = harness.client.exec(
      {
        program: process.execPath,
        args: ['-e', "process.stdout.write('on'); setInterval(() => {}, 1000)"],
        absolutePath: harness.protocolRoot,
      },
      { signal: controller.signal },
    );
    const { seen, ended } = collect(responses);
    await expect.poll(() => seen.length).toBe(1);
    controller.abort();
    await expect(ended).rejects.toMatchObject({ code: Code.CANCELLED });
  });
});
