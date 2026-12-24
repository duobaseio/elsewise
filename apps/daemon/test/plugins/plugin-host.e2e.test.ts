import fs from 'node:fs/promises';
import { Code } from '@elsewise/transport';
import { afterEach, describe, expect, test } from 'vitest';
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

// Handles a `greet` call and an `echo` stream once it is enabled, which takes a moment, and a `fail` call that throws.
const RESPONDER = `
export default () => ({
  async onEnable(scope, daemon) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    daemon.handleCall(scope, 'greet', (payload) => new TextEncoder().encode('hello ' + new TextDecoder().decode(payload)));
    daemon.handleCall(scope, 'fail', () => {
      throw new Error('no greeting');
    });
    daemon.handleStream(scope, 'echo', async function* (payloads) {
      for await (const payload of payloads) {
        yield payload;
        yield payload;
      }
    });
  },
});
`;

// Adds an agent and handles a `crash` call that ends the plugin host.
const AGENT = `
export default () => ({
  onEnable(scope, daemon) {
    const icon = { light: '<svg/>' };
    daemon.agents.add(scope, [{ id: 'claude', name: 'Claude Code', icon, terminal: { command: () => ({ program: 'claude' }) } }]);
    daemon.handleCall(scope, 'crash', () => process.exit(1));
  },
});
`;

let harness: PluginHostHarness;

afterEach(async () => {
  await harness.close();
});

async function seen(): Promise<string[]> {
  const text = await fs.readFile(harness.pluginAt('@test/a', 'seen'), 'utf8').catch(() => '');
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

  test("returns daemon part's response to call made while plugin is enabling", async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', RESPONDER);
    await harness.restart();

    const { payload } = await harness.plugins.call({
      pluginId: '@test/a',
      method: 'greet',
      payload: new TextEncoder().encode('world'),
    });

    expect(new TextDecoder().decode(payload)).toBe('hello world');
  });

  test("returns daemon part's responses to stream", async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', RESPONDER);
    await harness.restart();

    const stream = harness.plugins.stream();
    await stream.send({ kind: { case: 'open', value: { pluginId: '@test/a', method: 'echo' } } });
    await stream.send({ kind: { case: 'payload', value: new Uint8Array([1]) } });
    await stream.send({ kind: { case: 'payload', value: new Uint8Array([2]) } });
    stream.close();

    const payloads: Uint8Array[] = [];
    for await (const { payload } of stream.responses) {
      payloads.push(payload);
    }
    expect(payloads).toEqual([new Uint8Array([1]), new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([2])]);
  });

  test('fails call no plugin handles with UNIMPLEMENTED', async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', RESPONDER);
    await harness.restart();

    await expect(harness.plugins.call({ pluginId: '@test/a', method: 'missing' })).rejects.toMatchObject({
      code: Code.UNIMPLEMENTED,
    });
    await expect(harness.plugins.call({ pluginId: '@test/b', method: 'greet' })).rejects.toMatchObject({
      code: Code.UNIMPLEMENTED,
    });
  });

  test("fails call with UNKNOWN and handler's error message", async () => {
    harness = await PluginHostHarness.start();
    await harness.install('@test/a', RESPONDER);
    await harness.restart();

    await expect(harness.plugins.call({ pluginId: '@test/a', method: 'fail' })).rejects.toMatchObject({
      code: Code.UNKNOWN,
      message: expect.stringContaining('no greeting'),
    });
  });

  test("lists plugin's agents again after plugin host crashes", async () => {
    harness = await PluginHostHarness.start({ plugins: { restartDelay: 10 } });
    await harness.install('@test/a', AGENT);
    await harness.restart();
    const lists: string[][] = [];
    void (async () => {
      for await (const { agents } of harness.agents.watchAgents({})) {
        lists.push(agents.map(({ id }) => id));
      }
    })().catch(() => {});
    await expect.poll(() => lists.at(-1)).toEqual(['@test/a/claude']);

    const before = lists.length;
    await expect(harness.plugins.call({ pluginId: '@test/a', method: 'crash' })).rejects.toMatchObject({
      code: Code.UNAVAILABLE,
    });

    await expect.poll(() => lists.slice(before).at(-1)).toEqual(['@test/a/claude']);
    expect(lists[before]).toEqual([]);
  });
});
