import {
  type DaemonSettings,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type Json,
  type JsonSerializable,
  type LocalSettingsPanel,
  type PluginId,
  type ProjectId,
  type ProjectSettings,
  type ProjectSettingsPanel,
  type RemoteSettingsPanel,
  type Settings,
  type SettingsLanguagePreview,
  type SettingUpdate,
  type UserProjectSettings,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import type { Disposable, Scope } from '@elsewise/otherwise';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { type DaemonsManager, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { LANGUAGES } from '@/settings/languages';

/**
 * The settings as plugins see them.
 */
export class SettingsManager implements Settings {
  readonly #listeners = new Set<() => void>();
  readonly #frontendListeners = new Set<(settings: FrontendSettings) => void>();
  readonly #pluginFrontendListeners = new Set<(plugin: PluginId, settings: Json) => void>();
  #sourceFrontend: FrontendSettings;
  #currentFrontend: FrontendSettings;
  #addedPanels: readonly (readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[])[] = [];
  #currentLocalPanels: readonly LocalSettingsPanel[] = [];
  #currentRemotePanels: readonly RemoteSettingsPanel[] = [];
  #currentProjectPanels: readonly ProjectSettingsPanel[] = [];
  #addedPreviews: readonly (readonly SettingsLanguagePreview[])[] = [];
  #currentPreviews: Readonly<Record<string, SettingsLanguagePreview>> = {};
  readonly #daemons: DaemonsManager;

  constructor(
    daemons: DaemonsManager,
    defaults: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[] = [],
    frontend: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  ) {
    this.#daemons = daemons;
    this.#addedPanels = [defaults];
    this.#updatePanels();
    this.#sourceFrontend = frontend;
    this.#currentFrontend = this.#freeze(structuredClone(frontend));
  }

  get frontend(): FrontendSettings {
    return this.#currentFrontend;
  }

  /**
   * Sets the frontend's settings to a frozen copy of `settings`, and calls the listeners only if they changed.
   */
  set frontend(settings: FrontendSettings) {
    if (settings === this.#sourceFrontend) {
      return;
    }

    this.#sourceFrontend = settings;
    this.#currentFrontend = this.#freeze(structuredClone(settings));
    for (const listener of this.#frontendListeners) {
      try {
        listener(this.#currentFrontend);
      } catch (error) {
        console.error('Frontend settings listener failed', error);
      }
    }
  }

  onFrontendChange(listener: (settings: FrontendSettings) => void): Disposable {
    this.#frontendListeners.add(listener);
    return () => {
      this.#frontendListeners.delete(listener);
    };
  }

  #freeze<T>(value: T): T {
    if (typeof value === 'object' && value !== null) {
      for (const child of Object.values(value)) {
        this.#freeze(child);
      }
      Object.freeze(value);
    }
    return value;
  }

  async daemon(daemon: string): Promise<DaemonSettings> {
    return (await this.#daemons.get(daemon)).settings;
  }

  onDaemonChange(listener: (id: string, settings: DaemonSettings) => void): Disposable {
    // TODO: Listen again when the daemon reconnects, and to every connected daemon once remote daemons exist.
    let disposed = false;
    let stop = () => {};
    this.#daemons.get(LOCAL_DAEMON_ID).then(
      (daemon) => {
        if (!disposed) {
          stop = daemon.onSettingsChange(() => listener(LOCAL_DAEMON_ID, daemon.settings));
        }
      },
      (error: unknown) => console.error('Listening to the settings of the local daemon failed', error),
    );
    return () => {
      disposed = true;
      stop();
    };
  }

  /**
   * The built-in local panels, then those plugins added in order of addition.
   */
  get localPanels(): readonly LocalSettingsPanel[] {
    return this.#currentLocalPanels;
  }

  /**
   * The built-in remote panels, then those plugins added in order of addition.
   */
  get remotePanels(): readonly RemoteSettingsPanel[] {
    return this.#currentRemotePanels;
  }

  /**
   * The built-in project panels, then those plugins added in order of addition.
   */
  get projectPanels(): readonly ProjectSettingsPanel[] {
    return this.#currentProjectPanels;
  }

  add(scope: Scope, panels: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[]): void {
    if (scope.disposed) {
      return;
    }

    const known = new Map(this.#addedPanels.flat().map((panel) => [panel.id, panel]));
    const added = panels.filter((panel) => {
      if (known.has(panel.id)) {
        console.warn(`Settings panel ${panel.id} already exists`);
        return false;
      }

      if (panel.in !== undefined) {
        const parent = known.get(panel.in);
        if (parent === undefined) {
          console.warn(`Settings panel ${panel.id} is in unknown panel ${panel.in}`);
          return false;
        }

        if (parent.in !== undefined) {
          console.warn(`Settings panel ${panel.id} is in ${panel.in}, which is itself in a panel`);
          return false;
        }

        if (parent.scope !== panel.scope) {
          console.warn(`Settings panel ${panel.id} is ${panel.scope}, but ${panel.in} is ${parent.scope}`);
          return false;
        }
      }

      known.set(panel.id, panel);
      return true;
    });
    this.#addedPanels = [...this.#addedPanels, added];
    this.#updatePanels();
    scope.add(() => {
      const removed = new Set(added.map((panel) => panel.id));
      this.#addedPanels = this.#addedPanels
        .filter((other) => other !== added)
        .map((other) => other.filter((panel) => panel.in === undefined || !removed.has(panel.in)));
      this.#updatePanels();
    });
  }

  #updatePanels() {
    const panels = this.#addedPanels.flat();
    this.#currentLocalPanels = panels.filter((panel) => panel.scope === 'local');
    this.#currentRemotePanels = panels.filter((panel) => panel.scope === 'remote');
    this.#currentProjectPanels = panels.filter((panel) => panel.scope === 'project');
    this.#notify();
  }

  /**
   * The previews plugins added, by language, a later addition replacing an earlier one.
   */
  get previews(): Readonly<Record<string, SettingsLanguagePreview>> {
    return this.#currentPreviews;
  }

  addLanguagePreviews(scope: Scope, previews: readonly SettingsLanguagePreview[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...previews];
    this.#addedPreviews = [...this.#addedPreviews, added];
    this.#updatePreviews();
    scope.add(() => {
      this.#addedPreviews = this.#addedPreviews.filter((other) => other !== added);
      this.#updatePreviews();
    });
  }

  async resolvedFrontend(workspace: WorkspaceId): Promise<FrontendSettings> {
    const [project, user] = await Promise.all([
      this.project(workspace),
      this.userProject({ daemon: workspace.daemon, project: workspace.project }),
    ]);
    const frontend = this.frontend;
    const languages = { ...frontend.editor.languages };

    for (const [name, values] of Object.entries(user.editor?.languages ?? {})) {
      languages[name] = { ...languages[name], ...values };
    }

    return this.#freeze({
      ...frontend,
      editor: {
        ...frontend.editor,
        tabSize: user.editor?.tabSize ?? frontend.editor.tabSize,
        visualGuides: user.editor?.visualGuides ?? frontend.editor.visualGuides,
        languages,
      },
      fileTree: {
        ...frontend.fileTree,
        hidden: user.fileTree?.hidden ?? project.fileTree?.hidden ?? frontend.fileTree.hidden,
      },
      workspace: {
        ...frontend.workspace,
        defaultBranchPrefix:
          user.workspace?.defaultBranchPrefix ??
          project.workspace?.defaultBranchPrefix ??
          frontend.workspace.defaultBranchPrefix,
      },
    });
  }

  async project(workspace: WorkspaceId): Promise<ProjectSettings> {
    const daemon = await this.#daemons.get(workspace.daemon);
    return daemon.projectSettings(workspace.project, workspace.workspace);
  }

  async userProject(project: ProjectId): Promise<UserProjectSettings> {
    return (await window.bridge?.settings?.userProject(project)) ?? {};
  }

  async pluginFrontend(plugin: PluginId): Promise<Json | undefined> {
    return window.bridge?.settings?.pluginFrontend(plugin);
  }

  async setPluginFrontend<T>(plugin: PluginId, value: T & JsonSerializable<T>): Promise<void> {
    const before = JSON.stringify(await window.bridge?.settings?.pluginFrontend(plugin));
    await window.bridge?.settings?.setPluginFrontend<T>(plugin, value);
    if (JSON.stringify(value) === before) {
      return;
    }

    for (const listener of this.#pluginFrontendListeners) {
      try {
        listener(plugin, value);
      } catch (error) {
        console.error('Plugin frontend settings listener failed', error);
      }
    }
  }

  onPluginFrontendChange(listener: (plugin: PluginId, settings: Json) => void): Disposable {
    this.#pluginFrontendListeners.add(listener);
    return () => {
      this.#pluginFrontendListeners.delete(listener);
    };
  }

  async pluginDaemon(plugin: PluginId, daemon: string): Promise<Json | undefined> {
    return (await this.#daemons.get(daemon)).pluginSettings(plugin);
  }

  async updatePluginDaemon(plugin: PluginId, daemon: string, updates: readonly SettingUpdate[]): Promise<void> {
    await (await this.#daemons.get(daemon)).updatePluginSettings(plugin, updates);
  }

  async pluginProject(plugin: PluginId, workspace: WorkspaceId): Promise<Json | undefined> {
    const daemon = await this.#daemons.get(workspace.daemon);
    return daemon.pluginProjectSettings(plugin, workspace.project, workspace.workspace);
  }

  async updatePluginProject(
    plugin: PluginId,
    workspace: WorkspaceId,
    updates: readonly SettingUpdate[],
  ): Promise<void> {
    const daemon = await this.#daemons.get(workspace.daemon);
    await daemon.updatePluginProjectSettings(plugin, workspace.project, workspace.workspace, updates);
  }

  async pluginUserProject(plugin: PluginId, project: ProjectId): Promise<Json | undefined> {
    return window.bridge?.settings?.pluginUserProject(plugin, project);
  }

  async setPluginUserProject<T>(plugin: PluginId, project: ProjectId, value: T & JsonSerializable<T>): Promise<void> {
    await window.bridge?.settings?.setPluginUserProject<T>(plugin, project, value);
  }

  #updatePreviews() {
    const previews: Record<string, SettingsLanguagePreview> = {};
    for (const preview of this.#addedPreviews.flat()) {
      // Some languages, e.g. JS & JSX, share the same settings page.
      const canonical = LANGUAGES[preview.language];
      previews[canonical?.name ?? preview.language] = preview;
    }
    this.#currentPreviews = previews;
    this.#notify();
  }

  /**
   * Calls `listener` when a panel or preview is added or removed.
   */
  onChange(listener: () => void): Disposable {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #notify() {
    for (const listener of this.#listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Settings listener failed', error);
      }
    }
  }
}

/**
 * Returns the settings as plugins see them.
 */
export function useSettingsManager(): SettingsManager;
export function useSettingsManager<T>(select: (settings: SettingsManager) => T): T;
export function useSettingsManager<T>(select?: (settings: SettingsManager) => T): SettingsManager | T {
  const settings = useApplicationManager().settings;
  const subscribe = useCallback((listener: () => void) => settings.onChange(listener), [settings]);
  return useSyncExternalStore(subscribe, () => (select === undefined ? settings : select(settings)));
}
