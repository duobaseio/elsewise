import path from 'node:path';
import { loadSettings, readJsonSync } from '@elsewise/core/node';
import { ProjectSettings } from '@elsewise/daemon-plugin';
import type { DirectoryWatcher } from '../directory-watcher';
import type { SettingUpdate } from '../gen/elsewise/daemon/settings/v1/settings_pb';
import { pluginSettingsFile } from './plugin-settings';
import { validateSettingUpdates, writeSettingUpdates } from './updates';

/**
 * The store for the workspaces' project settings.
 */
export class ProjectSettingsStore {
  readonly #watcher: DirectoryWatcher;
  readonly #pollInterval: () => number;
  readonly #listeners = new Map<string, Set<() => void>>();

  /**
   * `pollInterval` returns how often a workspace with listeners is polled in milliseconds.
   */
  constructor(watcher: DirectoryWatcher, pollInterval: () => number) {
    this.#watcher = watcher;
    this.#pollInterval = pollInterval;
  }

  /**
   * Applies the updates to the workspace's project settings.
   *
   * Fails with INVALID_ARGUMENT if a path is not a project setting, a value is not JSON, or a value is invalid for its
   * setting, and with FAILED_PRECONDITION if the file is not a JSON object.
   */
  update(workspaceNativePath: string, updates: readonly SettingUpdate[]): void {
    writeSettingUpdates(settingsFile(workspaceNativePath), validateSettingUpdates(ProjectSettings, updates));
    this.#watcher.refresh();
    for (const listener of this.#listeners.get(workspaceNativePath) ?? []) {
      listener();
    }
  }

  /**
   * Applies the updates to the plugin's project settings in the workspace.
   *
   * Fails with INVALID_ARGUMENT if `plugin` is not a plugin's id, a path is empty, or a value is not JSON, and with
   * FAILED_PRECONDITION if the file is not a JSON object.
   */
  updatePlugin(workspaceNativePath: string, plugin: string, updates: readonly SettingUpdate[]): void {
    writeSettingUpdates(pluginFile(workspaceNativePath, plugin), validateSettingUpdates(undefined, updates));
    this.#watcher.refresh();
  }

  /**
   * Calls `listener` whenever the workspace's project settings may have changed, and every poll interval, until the
   * returned object is closed. `ready` settles once the workspace is watched.
   */
  onChange(workspaceNativePath: string, listener: () => void): { ready: Promise<void>; close(): void } {
    const registered = () => listener();
    const listeners = this.#listeners.get(workspaceNativePath) ?? new Set();
    this.#listeners.set(workspaceNativePath, listeners);
    listeners.add(registered);
    const watch = this.#watcher.watch(workspaceNativePath, (relativeProtocolPaths) => {
      if (relativeProtocolPaths.some(isProjectSettingsPath)) {
        listener();
      }
    });
    const poll = setInterval(listener, this.#pollInterval());

    return {
      ready: watch.ready,
      close: () => {
        clearInterval(poll);
        watch.close();
        listeners.delete(registered);
        if (listeners.size === 0) {
          this.#listeners.delete(workspaceNativePath);
        }
      },
    };
  }
}

/**
 * Returns whether the path relative to a workspace is the project settings file or its folder.
 */
export function isProjectSettingsPath(relativeProtocolPath: string): boolean {
  return relativeProtocolPath === '.elsewise' || relativeProtocolPath === '.elsewise/settings.json';
}

/**
 * Returns the workspace's project settings, or an empty settings if it does not have one.
 */
export function readProjectSettings(workspaceNativePath: string): ProjectSettings {
  return loadSettings(settingsFile(workspaceNativePath), ProjectSettings, {});
}

function settingsFile(workspaceNativePath: string): string {
  return path.join(workspaceNativePath, '.elsewise', 'settings.json');
}

/**
 * Returns the plugin's project settings in the workspace, or `undefined` if it does not have one.
 *
 * Fails with INVALID_ARGUMENT if `plugin` is not a plugin's id.
 */
export function readPluginProjectSettings(workspaceNativePath: string, plugin: string): unknown {
  return readJsonSync(pluginFile(workspaceNativePath, plugin));
}

function pluginFile(workspaceNativePath: string, plugin: string): string {
  return pluginSettingsFile(path.join(workspaceNativePath, '.elsewise', 'plugins'), plugin);
}
