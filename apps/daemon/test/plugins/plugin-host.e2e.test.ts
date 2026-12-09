import fs from 'node:fs/promises';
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
});
