import fs from 'node:fs/promises';
import path from 'node:path';
import { type Client, createClient } from '@elsewise/transport';
import { AgentService } from '../../src/gen/elsewise/daemon/agent/v1/agent_service_pb';
import { PluginService } from '../../src/gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { ProjectService } from '../../src/gen/elsewise/daemon/project/v1/project_service_pb';
import { SettingsService } from '../../src/gen/elsewise/daemon/settings/v1/settings_service_pb';
import { TerminalService } from '../../src/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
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
   * A client of the agent service that is connected to the daemon.
   */
  get agents(): Client<typeof AgentService> {
    return createClient(this.channel, AgentService);
  }

  /**
   * A client of the plugin service that is connected to the daemon.
   */
  get plugins(): Client<typeof PluginService> {
    return createClient(this.channel, PluginService);
  }

  /**
   * A client of the project service that is connected to the daemon.
   */
  get projects(): Client<typeof ProjectService> {
    return createClient(this.channel, ProjectService);
  }

  /**
   * A client of the terminal service that is connected to the daemon.
   */
  get terminals(): Client<typeof TerminalService> {
    return createClient(this.channel, TerminalService);
  }

  /**
   * Installs an enabled plugin whose daemon part's main module is `code`. The plugin host loads it at its next start.
   */
  async install(id: string, code: string): Promise<void> {
    const folder = path.join(this.data.plugins, id);
    await fs.mkdir(path.join(folder, 'daemon'), { recursive: true });
    await fs.writeFile(
      path.join(folder, 'manifest.json'),
      JSON.stringify({ id, name: id, version: '1.0.0', elsewise: '*', frontend: {}, daemon: {} }),
    );
    await fs.writeFile(path.join(folder, 'daemon', 'main.js'), code);
    await fs.writeFile(this.data.pluginsManifest, JSON.stringify([{ id, enabled: true }]));
  }

  /**
   * Returns the native path of a file in the plugin's daemon part.
   */
  pluginAt(id: string, name: string): string {
    return path.join(this.data.plugins, id, 'daemon', name);
  }
}
