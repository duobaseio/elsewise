import fs from 'node:fs/promises';
import { Code, type RequesterStream } from '@elsewise/transport';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { PluginHostHarness } from './harness';

// Appends the scrollback it is enabled with, and each one and each of its own settings it is told of, to `seen` beside
// its main module.
const RECORDER = `
import fs from 'node:fs';
const seen = new URL('./seen', import.meta.url);
export default () => ({
  onEnable(scope, daemon) {
    fs.appendFileSync(seen, \`enable \${daemon.settings.daemon.terminal.scrollback}\\n\`);
  },
  onDaemonSettingsChange(daemon, settings) {
    fs.appendFileSync(seen, \`change \${daemon.settings.daemon.terminal.scrollback} \${settings.terminal.scrollback}\\n\`);
  },
  onPluginDaemonSettingsChange(daemon, settings) {
    fs.appendFileSync(seen, \`plugin \${JSON.stringify(settings)}\n\`);
  },
});
`;

// Handles `echo` by sending each request back, and `wait` by appending `open` and, once the stream aborts, `aborted` to
// `seen` beside its main module.
const STREAMS = `
import fs from 'node:fs';
const seen = new URL('./seen', import.meta.url);
export default () => ({
  onEnable(scope, daemon) {
    daemon.handle(scope, 'echo', async (stream) => {
      for await (const request of stream.requests) {
        await stream.send(request);
      }
    });
    daemon.handle(scope, 'wait', async (stream) => {
      fs.appendFileSync(seen, 'open\\n');
      await new Promise((resolve) => stream.signal.addEventListener('abort', resolve));
      fs.appendFileSync(seen, 'aborted\\n');
    });
    fs.appendFileSync(seen, 'enable\\n');
  },
});
`;

// Handles `find` by throwing the transport's not found error.
const NOT_FOUND = `
import fs from 'node:fs';
import { Code, TransportError } from '@elsewise/transport';
export default () => ({
  onEnable(scope, daemon) {
    daemon.handle(scope, 'find', async () => {
      throw new TransportError(Code.NOT_FOUND, 'no such symbol');
    });
    fs.appendFileSync(new URL('./seen', import.meta.url), 'enable\\n');
  },
});
`;

// Appends `enabling` to `seen` beside its main module, then handles `echo` once `gate` exists there.
const GATED = `
import fs from 'node:fs';
const seen = new URL('./seen', import.meta.url);
const gate = new URL('./gate', import.meta.url);
export default () => ({
  async onEnable(scope, daemon) {
    fs.appendFileSync(seen, 'enabling\\n');
    while (!fs.existsSync(gate)) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    daemon.handle(scope, 'echo', async (stream) => {
      for await (const request of stream.requests) {
        await stream.send(request);
      }
    });
  },
});
`;

// Exits the plugin host when enabled.
const EXIT = `
export default () => ({
  onEnable() {
    process.exit(1);
  },
});
`;

const encode = (value: string) => new TextEncoder().encode(value);

let harness: PluginHostHarness;

afterEach(async () => {
  vi.restoreAllMocks();
  await harness.close();
});

async function responses(stream: RequesterStream): Promise<string[]> {
  const received: string[] = [];
  for await (const response of stream.responses) {
    received.push(new TextDecoder().decode(response));
  }
  return received;
}

function seen(): Promise<string[]> {
  return seenBy('@test/a');
}

async function seenBy(id: string): Promise<string[]> {
  const text = await fs.readFile(harness.pluginAt(id, 'seen'), 'utf8').catch(() => '');
  return text.trim().split('\n').filter(Boolean);
}

describe('plugin host', () => {
  test('enables plugin with daemon settings', async () => {
    harness = await PluginHostHarness.start({ terminal: { scrollback: 2000 } });
    await harness.install('@test/a', RECORDER);

    await harness.restart();

    await expect.poll(seen).toEqual(['enable 2000']);
  });

  test('reports settings change to plugin', async () => {
    harness = await PluginHostHarness.start({ terminal: { scrollback: 2000 } });
    await harness.install('@test/a', RECORDER);
    await harness.restart();
    await expect.poll(seen).toEqual(['enable 2000']);

    await harness.client.updateSettings({
      updates: [{ path: ['terminal', 'scrollback'], value: { case: 'json', value: '3000' } }],
    });

    await expect.poll(seen).toEqual(['enable 2000', 'change 3000 3000']);
  });

  test("reports plugin's own settings update to plugin", async () => {
    harness = await PluginHostHarness.start({ terminal: { scrollback: 2000 } });
    await harness.install('@test/a', RECORDER);
    await harness.restart();
    await expect.poll(seen).toEqual(['enable 2000']);

    await harness.client.updatePluginSettings({
      pluginId: '@test/b',
      updates: [{ path: ['greeting'], value: { case: 'json', value: '"other"' } }],
    });
    await harness.client.updatePluginSettings({
      pluginId: '@test/a',
      updates: [{ path: ['greeting'], value: { case: 'json', value: '"hi"' } }],
    });

    await expect.poll(seen).toEqual(['enable 2000', 'plugin {"greeting":"hi"}']);
  });
});

describe('plugin streams', () => {
  test('forwards messages to plugin and back', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', STREAMS);
    await harness.restart();
    await expect.poll(seen).toEqual(['enable']);

    const stream = harness.open('@test/a/echo');
    await stream.send(encode('one'));
    await stream.send(encode('two'));
    stream.close();

    expect(await responses(stream)).toEqual(['one', 'two']);
  });

  test('forwards cancel to plugin', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', STREAMS);
    await harness.restart();
    await expect.poll(seen).toEqual(['enable']);
    const stream = harness.open('@test/a/wait');
    await expect.poll(seen).toEqual(['enable', 'open']);

    stream.cancel();

    await expect.poll(seen).toEqual(['enable', 'open', 'aborted']);
  });

  test('ends stream to unhandled id as unimplemented', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', STREAMS);
    await harness.restart();
    await expect.poll(seen).toEqual(['enable']);

    const stream = harness.open('@test/a/missing');
    stream.close();

    await expect(responses(stream)).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
  });

  test("ends stream with plugin's transport error", async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', NOT_FOUND);
    await harness.restart();
    await expect.poll(seen).toEqual(['enable']);

    const stream = harness.open('@test/a/find');
    stream.close();

    await expect(responses(stream)).rejects.toMatchObject({ code: Code.NOT_FOUND, message: 'no such symbol' });
  });

  test('holds stream until its plugin is enabled', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/b', GATED);
    await harness.restart();
    await expect.poll(() => seenBy('@test/b')).toEqual(['enabling']);
    const stream = harness.open('@test/b/echo');
    await stream.send(encode('one'));
    stream.close();

    await fs.writeFile(harness.pluginAt('@test/b', 'gate'), '');

    expect(await responses(stream)).toEqual(['one']);
  });

  test('forwards to enabled plugin while another enables', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', STREAMS);
    await harness.install('@test/b', GATED);
    await harness.restart();
    await expect.poll(() => seenBy('@test/b')).toEqual(['enabling']);

    const stream = harness.open('@test/a/echo');
    await stream.send(encode('one'));
    stream.close();

    expect(await responses(stream)).toEqual(['one']);
    await fs.writeFile(harness.pluginAt('@test/b', 'gate'), '');
  });

  test('ends stream to missing plugin as unimplemented while another enables', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/b', GATED);
    await harness.restart();
    await expect.poll(() => seenBy('@test/b')).toEqual(['enabling']);

    const stream = harness.open('@test/missing/echo');
    stream.close();

    await expect(responses(stream)).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
    await fs.writeFile(harness.pluginAt('@test/b', 'gate'), '');
  });

  test('ends stream as unavailable after plugin host stops', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    harness = await PluginHostHarness.start({ plugins: { crashLimit: 1 } });
    await harness.install('@test/a', EXIT);
    await harness.restart();

    await expect
      .poll(async () => {
        const stream = harness.open('@test/a/echo');
        stream.close();
        return responses(stream).then(
          () => Code.OK,
          (error) => error.code,
        );
      })
      .toBe(Code.UNAVAILABLE);
  });
});
