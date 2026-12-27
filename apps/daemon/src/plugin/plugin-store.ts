import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { type EnabledSnapshot, type InstalledPlugin, type InvalidPlugin, PluginResolver } from '@elsewise/core';
import { readPluginsSync } from '@elsewise/core/node';
import type { Plugin } from '@elsewise/daemon-plugin';
import type { Scope } from '@elsewise/otherwise';
import type { DataDirectory } from '../directories';
import { TARGET, VERSION } from '../global';
import type { DaemonManager } from './daemon-manager';

/**
 * The installed plugins, loaded from the data directory, whose daemon parts run in the plugin host.
 *
 * A load returns each plugin's folder in `plugin/installed/` with its `manifest.json`, and whether
 * `plugin/manifest.json` enables it. It rejects a malformed `plugin/manifest.json` rather than repair it.
 */
export class PluginStore extends PluginResolver<InstalledPlugin, DaemonManager, Plugin, EnabledSnapshot> {
  protected readonly part = 'daemon';
  protected readonly version = VERSION;
  protected override readonly target = TARGET;
  readonly #data: DataDirectory;

  constructor(data: DataDirectory) {
    super();
    this.#data = data;
  }

  protected installed(): Promise<(InstalledPlugin | InvalidPlugin)[]>;
  protected installed(id: string): Promise<InstalledPlugin | InvalidPlugin | undefined>;
  protected async installed(
    id?: string,
  ): Promise<(InstalledPlugin | InvalidPlugin)[] | InstalledPlugin | InvalidPlugin | undefined> {
    if (id !== undefined) {
      const plugin = readPluginsSync(this.#data.plugins, this.#data.pluginsManifest, id);
      return plugin === undefined ? undefined : this.#withUrl(plugin);
    }
    return readPluginsSync(this.#data.plugins, this.#data.pluginsManifest).map((plugin) => this.#withUrl(plugin));
  }

  #withUrl(plugin: InstalledPlugin | InvalidPlugin): InstalledPlugin | InvalidPlugin {
    if ('error' in plugin || plugin.manifest.daemon === undefined) {
      return plugin;
    }

    const { id, daemon } = plugin.manifest;
    return { ...plugin, url: pathToFileURL(path.join(this.#data.plugins, id, 'daemon', daemon.main)).href };
  }

  protected onEnable(_scope: Scope, listeners: Scope, id: string, plugin: Plugin, daemon: DaemonManager): void {
    if (plugin.onDaemonSettingsChange) {
      listeners.add(
        daemon.settings.onDaemonChange((settings) =>
          this.call(id, 'onDaemonSettingsChange', () => plugin.onDaemonSettingsChange?.(daemon, settings)),
        ),
      );
    }

    if (plugin.onPluginDaemonSettingsChange) {
      listeners.add(
        daemon.settings.onPluginDaemonChange((changed, settings) => {
          if (changed === id) {
            this.call(id, 'onPluginDaemonSettingsChange', () =>
              plugin.onPluginDaemonSettingsChange?.(daemon, settings),
            );
          }
        }),
      );
    }
  }

  protected describe(_plugin: InstalledPlugin, snapshot: EnabledSnapshot): EnabledSnapshot {
    return snapshot;
  }
}
