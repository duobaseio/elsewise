import fs from 'node:fs/promises';
import path from 'node:path';
import type { RequesterStream } from '@elsewise/transport';
import { SettingsService } from '../../src/gen/elsewise/daemon/settings/v1/settings_service_pb';
import { Harness } from '../harness';

/**
 * The plugin host's entry point, run from source.
 */
export const PLUGIN_HOST = path.join(import.meta.dirname, 'plugin-host.mjs');

/**
 * A harness that starts a daemon with a plugin host and a client of the settings service.
 */
export class PluginHostHarness extends Harness<typeof SettingsService> {
  /**
   * Starts a daemon with the settings and returns the harness.
   */
  static start(settings?: object): Promise<PluginHostHarness> {
    return PluginHostHarness.connect(SettingsService, { pluginHost: { module: PLUGIN_HOST }, settings });
  }

  /**
   * Installs an enabled plugin whose daemon part's main module is `code`, beside the plugins already installed. The
   * plugin host loads it at its next start.
   */
  async install(id: string, code: string): Promise<void> {
    const folder = path.join(this.data.plugins, id);
    await fs.mkdir(path.join(folder, 'daemon'), { recursive: true });
    await fs.writeFile(
      path.join(folder, 'manifest.json'),
      JSON.stringify({ id, name: id, version: '1.0.0', elsewise: '*', frontend: {}, daemon: {} }),
    );
    await fs.writeFile(path.join(folder, 'daemon', 'main.js'), code);
    const installed: { id: string }[] = JSON.parse(
      await fs.readFile(this.data.pluginsManifest, 'utf8').catch(() => '[]'),
    );
    await fs.writeFile(
      this.data.pluginsManifest,
      JSON.stringify([...installed.filter((plugin) => plugin.id !== id), { id, enabled: true }]),
    );
  }

  /**
   * Opens a stream to `method` on the daemon.
   */
  open(method: string): RequesterStream {
    return this.channel.open(method);
  }

  /**
   * Returns the native path of a file in the plugin's daemon part.
   */
  pluginAt(id: string, name: string): string {
    return path.join(this.data.plugins, id, 'daemon', name);
  }
}
