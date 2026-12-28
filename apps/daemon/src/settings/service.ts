import fs from 'node:fs/promises';
import { loadSettings, readJsonSync } from '@elsewise/core/node';
import { DaemonSettings, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { isEqual } from '@elsewise/otherwise';
import { Code, type HandlerContext, type ServiceImpl, TransportError } from '@elsewise/transport';
import type { ConfigDirectory } from '../directories';
import { errnoOf } from '../fs/error';
import { toNativeAbsolutePath } from '../fs/path';
import type {
  GetPluginProjectSettingsRequest,
  GetPluginSettingsRequest,
  GetProjectSettingsRequest,
  SettingsService,
  UpdatePluginProjectSettingsRequest,
  UpdatePluginSettingsRequest,
  UpdateProjectSettingsRequest,
  UpdateSettingsRequest,
  WatchPluginSettingsRequest,
  WatchProjectSettingsRequest,
  WatchSettingsRequest,
} from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import type { ProjectStore } from '../project/store';
import { pluginSettingsFile } from './plugin-settings';
import { type ProjectSettingsStore, readPluginProjectSettings, readProjectSettings } from './project-settings';
import { validateSettingUpdates, writeSettingUpdates } from './updates';

/**
 * The `SettingsService`.
 */
export class SettingsServiceImpl implements ServiceImpl<typeof SettingsService> {
  readonly #directory: ConfigDirectory;
  readonly #projects: ProjectStore;
  readonly #projectSettings: ProjectSettingsStore;
  readonly #listeners = new Set<(settings: DaemonSettings) => void>();
  readonly #pluginListeners = new Set<(pluginId: string, settings: string) => void>();
  #current: DaemonSettings;

  constructor(directory: ConfigDirectory, projects: ProjectStore, projectSettings: ProjectSettingsStore) {
    this.#directory = directory;
    this.#projects = projects;
    this.#projectSettings = projectSettings;
    this.#current = loadSettings(directory.settings, DaemonSettings, DEFAULT_DAEMON_SETTINGS);
  }

  /**
   * The current settings.
   */
  get current(): DaemonSettings {
    return this.#current;
  }

  async *watchSettings(_request: WatchSettingsRequest, { signal }: HandlerContext) {
    let dirty = true;
    let wake: (() => void) | undefined;
    const mark = () => {
      dirty = true;
      wake?.();
    };
    const unsubscribe = this.onChange(mark);
    signal.addEventListener('abort', mark, { once: true });

    let last: string | undefined;
    try {
      while (!signal.aborted) {
        if (dirty) {
          dirty = false;
          const settings = JSON.stringify(this.#current);
          if (settings !== last) {
            last = settings;
            yield { settings };
          }
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      signal.removeEventListener('abort', mark);
      unsubscribe();
    }
  }

  getSettings() {
    return { settings: JSON.stringify(this.#current) };
  }

  updateSettings(request: UpdateSettingsRequest) {
    const raw = writeSettingUpdates(this.#directory.settings, validateSettingUpdates(DaemonSettings, request.updates));
    this.#update(DaemonSettings.safeParse(raw).data ?? DEFAULT_DAEMON_SETTINGS);
    return {};
  }

  async *watchProjectSettings(request: WatchProjectSettingsRequest, { signal }: HandlerContext) {
    const workspaceNativePath = await this.#refuseMissingWorkspaceFolder(request.projectId, request.workspaceId);

    let dirty = true;
    let wake: (() => void) | undefined;
    const mark = () => {
      dirty = true;
      wake?.();
    };
    const subscription = this.#projectSettings.onChange(workspaceNativePath, mark);
    signal.addEventListener('abort', mark, { once: true });

    let last: string | undefined;
    try {
      await subscription.ready;
      while (!signal.aborted) {
        if (dirty) {
          dirty = false;
          const settings = JSON.stringify(readProjectSettings(workspaceNativePath));
          if (settings !== last) {
            last = settings;
            yield { settings };
          }
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      signal.removeEventListener('abort', mark);
      subscription.close();
    }
  }

  async getProjectSettings(request: GetProjectSettingsRequest) {
    const workspaceNativePath = await this.#refuseMissingWorkspaceFolder(request.projectId, request.workspaceId);
    return { settings: JSON.stringify(readProjectSettings(workspaceNativePath)) };
  }

  async updateProjectSettings(request: UpdateProjectSettingsRequest) {
    this.#projectSettings.update(
      await this.#refuseMissingWorkspaceFolder(request.projectId, request.workspaceId),
      request.updates,
    );
    return {};
  }

  async *watchPluginSettings(_request: WatchPluginSettingsRequest, { signal }: HandlerContext) {
    const pending: { pluginId: string; settings: string }[] = [];
    let wake: (() => void) | undefined;
    const listener = (pluginId: string, settings: string) => {
      pending.push({ pluginId, settings });
      wake?.();
    };
    const abort = () => wake?.();
    this.#pluginListeners.add(listener);
    signal.addEventListener('abort', abort, { once: true });

    try {
      while (!signal.aborted) {
        const next = pending.shift();
        if (next !== undefined) {
          yield next;
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      signal.removeEventListener('abort', abort);
      this.#pluginListeners.delete(listener);
    }
  }

  getPluginSettings(request: GetPluginSettingsRequest) {
    const settings = readJsonSync(pluginSettingsFile(this.#directory.plugins, request.pluginId));
    return { settings: settings === undefined ? '' : JSON.stringify(settings) };
  }

  updatePluginSettings(request: UpdatePluginSettingsRequest) {
    const updates = validateSettingUpdates(undefined, request.updates);
    const file = pluginSettingsFile(this.#directory.plugins, request.pluginId);
    let before: string | undefined;
    try {
      before = JSON.stringify(readJsonSync(file));
    } catch {
      // `writeSettingUpdates` reports the file's failure.
    }

    const settings = JSON.stringify(writeSettingUpdates(file, updates));
    if (settings !== before) {
      for (const listener of this.#pluginListeners) {
        listener(request.pluginId, settings);
      }
    }
    return {};
  }

  async getPluginProjectSettings(request: GetPluginProjectSettingsRequest) {
    const settings = readPluginProjectSettings(
      await this.#refuseMissingWorkspaceFolder(request.projectId, request.workspaceId),
      request.pluginId,
    );
    return { settings: settings === undefined ? '' : JSON.stringify(settings) };
  }

  async updatePluginProjectSettings(request: UpdatePluginProjectSettingsRequest) {
    this.#projectSettings.updatePlugin(
      await this.#refuseMissingWorkspaceFolder(request.projectId, request.workspaceId),
      request.pluginId,
      request.updates,
    );
    return {};
  }

  /**
   * Calls `listener` with the settings whenever they change.
   */
  onChange(listener: (settings: DaemonSettings) => void): () => void {
    const registered = (settings: DaemonSettings) => listener(settings);
    this.#listeners.add(registered);
    return () => {
      this.#listeners.delete(registered);
    };
  }

  async #refuseMissingWorkspaceFolder(projectId: string, workspaceId: string): Promise<string> {
    const workspace = await this.#projects.getWorkspace(projectId, workspaceId);
    if (!workspace) {
      throw new TransportError(Code.NOT_FOUND, 'the workspace does not exist');
    }

    const workspaceNativePath = toNativeAbsolutePath(workspace.absolute_path);
    let directory = false;
    try {
      directory = (await fs.stat(workspaceNativePath)).isDirectory();
    } catch (error) {
      if (errnoOf(error) !== 'ENOENT' && errnoOf(error) !== 'ENOTDIR') {
        throw error;
      }
    }
    if (!directory) {
      throw new TransportError(Code.FAILED_PRECONDITION, 'the workspace is missing');
    }

    return workspaceNativePath;
  }

  #update(settings: DaemonSettings): void {
    if (isEqual(settings, this.#current)) {
      return;
    }

    this.#current = settings;
    for (const listener of this.#listeners) {
      listener(settings);
    }
  }
}
