import type { Terminal } from '@xterm/headless';
import xterm from '@xterm/headless';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { osc7577 } from '../../test/terminal/shell';
import { type Exit, Shell, type ShellEvent, type ShellOptions } from './shell';

const shells: Shell[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const shell of shells.splice(0)) {
    await shell.kill();
    shell.dispose();
  }
});

/**
 * Starts node running the script.
 */
async function start(
  script: string,
  options: Partial<ShellOptions> = {},
): Promise<{ shell: Shell; events: ShellEvent[] }> {
  const shell = await Shell.start({
    program: process.execPath,
    args: ['-e', script],
    cwd: process.cwd(),
    env: process.env,
    size: { columns: 80, rows: 24 },
    scrollback: 100,
    ...options,
  });
  shells.push(shell);
  const events: ShellEvent[] = [];
  shell.onEvent((event) => events.push(event));
  return { shell, events };
}

function text(events: ShellEvent[]): string {
  return Buffer.concat(events.flatMap((event) => (event.case === 'output' ? [event.value] : []))).toString();
}

function exitOf(events: ShellEvent[]): Exit | undefined {
  return events.find((event) => event.case === 'exit')?.value;
}

describe('start', () => {
  test('emits the output and exit', async () => {
    const { shell, events } = await start("console.log('hi'); process.exit(4)");
    expect(await shell.exited).toEqual({ case: 'code', value: 4 });
    expect(text(events)).toContain('hi');
    expect(events.at(-1)).toEqual({ case: 'exit', value: { case: 'code', value: 4 } });
    expect(shell.exit).toEqual({ case: 'code', value: 4 });
  });

  test('restores the buffer of the last shell', async () => {
    const first = await start("console.log('old'); process.exit(1)");
    await first.shell.exited;
    const restore = { buffer: await first.shell.snapshot(), size: { columns: 80, rows: 24 }, marker: 'shell exited' };
    const { shell } = await start("console.log('new'); process.exit(0)", { restore });
    await shell.exited;
    const buffer = Buffer.from(await shell.snapshot()).toString();
    expect(buffer.indexOf('old')).toBeLessThan(buffer.indexOf('shell exited'));
    expect(buffer.indexOf('shell exited')).toBeLessThan(buffer.indexOf('new'));
  });

  test('echoes the input below the restored buffer', async () => {
    const restore = { buffer: Buffer.from('old 1\r\nold 2'), size: { columns: 80, rows: 24 }, marker: 'shell exited' };
    const { shell, events } = await start(
      "process.stdin.once('data', () => process.exit(0)); process.stdout.write('new ');",
      { restore },
    );
    await expect.poll(() => text(events)).toContain('new ');
    shell.write(Buffer.from('typed\r'));
    await shell.exited;
    const buffer = Buffer.from(await shell.snapshot()).toString();
    expect(buffer).toMatch(/old 1\r\nold 2\r\n.*shell exited\r\n.*new typed/);
  });

  test('answers a program that asks the terminal for the cursor position', async () => {
    const { shell, events } = await start(
      [
        'process.stdin.setRawMode(true);',
        "process.stdin.on('data', (d) => { console.log('got ' + JSON.stringify(String(d))); process.exit(0) });",
        "process.stdout.write('\\x1b[6n');",
      ].join(' '),
    );
    await shell.exited;
    expect(text(events)).toMatch(/got "\\u001b\[\d+;\d+R"/);
  });

  test('answers the cursor position with an emoji as two columns', async () => {
    const { shell, events } = await start(
      [
        'process.stdin.setRawMode(true);',
        "process.stdin.on('data', (d) => { console.log('got ' + JSON.stringify(String(d))); process.exit(0) });",
        "process.stdout.write('🦀\\x1b[6n');",
      ].join(' '),
    );
    await shell.exited;
    expect(text(events)).toMatch(/got "\\u001b\[\d+;3R"/);
  });

  describe('commandLine', () => {
    const echo = [
      'process.stdin.setRawMode(true);',
      "process.stdin.on('data', (d) => d == 'p' ? prompt() : console.log('got ' + JSON.stringify(String(d))));",
      "const prompt = () => process.stdout.write('\\x1b]133;A\\x07prompted \\x1b[?2004h\\x1b]133;B\\x07');",
      "console.log('ready');",
    ].join(' ');

    test('types it once at the first prompt', async () => {
      const { shell, events } = await start(echo, { commandLine: 'claude -c' });
      await expect.poll(() => text(events)).toContain('ready');
      shell.write(Buffer.from('p'));
      const line = 'got "\\u001b[200~claude -c\\u001b[201~\\r"';
      await expect.poll(() => text(events).split('prompted')[1]).toContain(line);
      shell.write(Buffer.from('p'));
      await expect.poll(() => text(events).split('prompted')).toHaveLength(3);
      shell.write(Buffer.from('x'));
      await expect.poll(() => text(events)).toContain('got "x"');
      expect(text(events).split('claude -c')).toHaveLength(2);
    });

    test('types it once a slow prompt has ended', async () => {
      const script = [
        'process.stdin.setRawMode(true);',
        "process.stdin.on('data', (d) => console.log('got ' + JSON.stringify(String(d))));",
        "process.stdout.write('\\x1b]133;A\\x07slow ');",
        "setTimeout(() => process.stdout.write('drawn \\x1b]133;B\\x07'), 1000);",
      ].join(' ');
      const { events } = await start(script, { commandLine: 'claude -c' });
      await expect.poll(() => text(events)).toContain('got "claude -c\\r"');
      expect(text(events)).toMatch(/drawn .*got/s);
    });

    test('waits for the prompt when bracketed paste mode turns off again', async () => {
      const program = [
        "process.stdout.write('\\x1b[?2004h');",
        "setTimeout(() => process.stdout.write('\\x1b[?2004l'), 100);",
        "setTimeout(() => console.log('waited'), 1500);",
      ].join(' ');
      const { shell, events } = await start(`${echo} ${program}`, { commandLine: 'claude -c' });
      await expect.poll(() => text(events)).toContain('waited');
      expect(text(events)).not.toContain('claude -c');
      shell.write(Buffer.from('p'));
      await expect.poll(() => text(events).split('prompted')[1]).toContain('claude -c');
    });

    test('leaves a question asked before the prompt to the user', async () => {
      const question = "process.stdout.write('update? [Y/n] '); setTimeout(() => console.log('waited'), 1500);";
      const { shell, events } = await start(`${echo} ${question}`, { commandLine: 'claude -c' });
      await expect.poll(() => text(events)).toContain('waited');
      expect(text(events)).not.toContain('claude -c');
      shell.write(Buffer.from('p'));
      await expect.poll(() => text(events).split('prompted')[1]).toContain('claude -c');
    });

    test('types it in a shell that reads input without sending OSC 133', async () => {
      const { events } = await start(`${echo} process.stdout.write('\\x1b[?2004h');`, { commandLine: 'claude -c' });
      await expect.poll(() => text(events)).toContain('claude -c');
    });
  });
});

describe('attach', () => {
  test('returns the buffer and events', async () => {
    const { shell } = await start(
      "console.log('first'); process.stdin.once('data', () => { console.log('second'); process.exit(0) })",
    );
    await expect.poll(() => shell.snapshot().then((buffer) => buffer.toString())).toContain('first');
    const events: ShellEvent[] = [];
    await shell.attach((event) => events.push(event));
    expect(events.map((event) => event.case)).toEqual(['size', 'clients', 'buffer']);
    expect(Buffer.from(events[2]?.value as Uint8Array).toString()).toContain('first');
    shell.write(Buffer.from('\r'));
    await shell.exited;
    expect(text(events)).toContain('second');
    expect(text(events)).not.toContain('first');
    expect(exitOf(events)).toEqual({ case: 'code', value: 0 });
  });

  test('counts the clients and calls every listener', async () => {
    const { shell, events } = await start('setInterval(() => {}, 1000)');
    const first: ShellEvent[] = [];
    await shell.attach((event) => first.push(event));
    expect(first[0]).toEqual({ case: 'size', value: { columns: 80, rows: 24 } });
    const detach = await shell.attach(() => {});
    expect(shell.clients).toBe(2);
    detach();
    detach();
    expect(shell.clients).toBe(1);
    const clientsOf = (seen: ShellEvent[]) => seen.flatMap((event) => (event.case === 'clients' ? [event.value] : []));
    expect(clientsOf(first)).toEqual([1, 2, 1]);
    expect(clientsOf(events)).toEqual([1, 2, 1]);
  });

  test('emits the exit when the shell exited', async () => {
    const { shell } = await start('process.exit(2)');
    await shell.exited;
    const events: ShellEvent[] = [];
    await shell.attach((event) => events.push(event));
    expect(events.map((event) => event.case)).toEqual(['size', 'clients', 'buffer', 'exit']);
    expect(events[3]).toEqual({ case: 'exit', value: { case: 'code', value: 2 } });
  });
});

describe('resync', () => {
  test('sends a snapshot ordered after the output applied before the call', async () => {
    const { shell } = await start(
      "console.log('first'); process.stdin.once('data', () => { console.log('second'); process.exit(0) })",
    );
    const events: ShellEvent[] = [];
    const listener = (event: ShellEvent) => events.push(event);
    await shell.attach(listener);
    await expect.poll(() => text(events) + Buffer.from(events[2]?.value as Uint8Array).toString()).toContain('first');
    shell.resync(listener);
    shell.write(Buffer.from('\r'));
    await shell.exited;
    const buffers = events.flatMap((event, index) => (event.case === 'buffer' ? [index] : []));
    expect(buffers).toHaveLength(2);
    const snapshot = Buffer.from(events[buffers[1] ?? -1]?.value as Uint8Array).toString();
    expect(snapshot).toContain('first');
    expect(snapshot).not.toContain('second');
    expect(text(events.slice(buffers[1]))).toContain('second');
  });
});

describe('write', () => {
  test('writes to the shell', async () => {
    const { shell, events } = await start(
      "process.stdin.on('data', (d) => { process.stdout.write('got ' + d); process.exit(0) })",
    );
    shell.write(Buffer.from('abc\r'));
    await shell.exited;
    expect(text(events)).toContain('got abc');
  });
});

describe('resize', () => {
  test('resizes the shell', async () => {
    const { shell, events } = await start(
      [
        // Windows reports a resize only to a process reading its input in raw mode.
        'process.stdin.setRawMode(true); process.stdin.resume();',
        "process.stdout.on('resize', () => console.log('cols=' + process.stdout.columns)); console.log('ready')",
      ].join(' '),
    );
    await expect.poll(() => text(events)).toContain('ready');
    shell.resize({ columns: 100, rows: 30 });
    expect(shell.size).toEqual({ columns: 100, rows: 30 });
    await expect.poll(() => text(events)).toContain('cols=100');
  });
});

describe('kill', () => {
  test('kills the shell', async () => {
    const { shell, events } = await start('setInterval(() => {}, 1000)');
    const exit = await shell.kill();
    expect(exitOf(events)).toEqual(exit);
    if (process.platform !== 'win32') {
      expect(exit).toEqual({ case: 'signal', value: 'SIGHUP' });
    }
  });
});

describe('statuses', () => {
  const osc = (body: string) => `process.stdout.write('\\x1b]7501;${body}\\x1b\\\\');`;
  const wait = 'setInterval(() => {}, 1000);';

  test('calls listener with the statuses a program reports', async () => {
    const { shell, events } = await start(`${osc('state=working:app=demo:progress=40')} ${wait}`);
    await expect
      .poll(() => shell.statuses)
      .toEqual([{ id: '', state: 'working', app: 'demo', title: '', message: '', progress: 40 }]);
    expect(events).toContainEqual({ case: 'statuses', value: shell.statuses });
  });

  test('deletes the statuses a program clears', async () => {
    const { shell, events } = await start(
      `${osc('state=working')} ${osc('state=done:id=agents/1')} ${osc('state=clear')} ${wait}`,
    );
    await expect.poll(() => events.filter((event) => event.case === 'statuses').length).toBe(3);
    expect(shell.statuses).toEqual([]);
  });

  test('deletes the statuses that are working or blocked once the shell starts a prompt', async () => {
    const { shell, events } = await start(`${osc('state=working')} process.stdout.write('\\x1b]133;A\\x07'); ${wait}`);
    await expect.poll(() => events.filter((event) => event.case === 'statuses').length).toBeGreaterThan(1);
    expect(shell.statuses).toEqual([]);
  });

  test('deletes every status once the terminal resets', async () => {
    const { shell, events } = await start(`${osc('state=done')} process.stdout.write('\\x1bc'); ${wait}`);
    await expect.poll(() => events.filter((event) => event.case === 'statuses').length).toBeGreaterThan(1);
    expect(shell.statuses).toEqual([]);
  });

  test('deletes every status once the shell exits', async () => {
    const { shell, events } = await start(`${osc('state=working')} ${osc('state=done:id=a')}`);
    await shell.exited;
    await expect.poll(() => events.filter((event) => event.case === 'statuses').length).toBeGreaterThan(1);
    expect(shell.statuses).toEqual([]);
  });

  test('keeps a status set while an older one is still queued', async () => {
    const { shell, events } = await start(`process.stdin.once('data', () => { ${osc('state=working')} }); ${wait}`);
    const write = xterm.Terminal.prototype.write;
    vi.spyOn(xterm.Terminal.prototype, 'write').mockImplementation(function (this: Terminal, data, callback) {
      write.call(this, data, callback);
      if (String(data).includes('state=working')) {
        void shell.setStatus({ state: 'done' });
      }
    });

    shell.write(Buffer.from('\r'));
    await expect
      .poll(() => events.flatMap((event) => (event.case === 'statuses' ? event.value.map(({ state }) => state) : [])))
      .toEqual(['working', 'done']);
  });

  test('ignores a status set once the shell exits', async () => {
    const { shell } = await start('');
    await shell.exited;
    await shell.setStatus({ state: 'done' });
    expect(shell.statuses).toEqual([]);
  });

  test('answers a program that asks whether statuses are supported', async () => {
    const { shell, events } = await start(
      [
        'process.stdin.setRawMode(true);',
        "process.stdin.on('data', (d) => { console.log('got ' + JSON.stringify(String(d))); process.exit(0) });",
        osc('?'),
      ].join(' '),
    );
    await shell.exited;
    expect(text(events)).toContain('7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth');
  });
});

describe('resume', () => {
  const wait = 'setInterval(() => {}, 1000);';

  function resumes(events: ShellEvent[]) {
    return events.flatMap((event) => (event.case === 'resume' ? [event.value?.program] : []));
  }

  test('calls listener with the command a program reports and clears', async () => {
    const { events } = await start(`${osc7577('argv=bnZpbQ==,LVM=')} ${osc7577('clear=1')} ${wait}`);
    await expect.poll(() => resumes(events)).toEqual(['nvim', undefined]);
    expect(events).toContainEqual({ case: 'resume', value: { program: 'nvim', args: ['-S'], env: {} } });
  });

  test('ignores a command signed with another token', async () => {
    const { shell, events } = await start(`process.env.OSC7577_TOKEN = 'other'; ${osc7577('argv=bnZpbQ==')}`);
    await shell.exited;
    expect(resumes(events)).toEqual([]);
  });

  test('ignores a command reported before the last one', async () => {
    const earlier = 'const now = Date.now(); Date.now = () => now - 10_000;';
    const { shell, events } = await start(`${osc7577('argv=bnZpbQ==')} ${earlier} ${osc7577('clear=1')}`);
    await shell.exited;
    expect(resumes(events)).toEqual(['nvim']);
  });
});
