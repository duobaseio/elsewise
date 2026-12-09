import {
  type DaemonSettings,
  DEFAULT_FRONTEND_SETTINGS,
  type Disposable,
  type FrontendSettings,
  type Json,
  type JsonSerializable,
  type LocalSettingsPanel,
  type PluginId,
  type ProjectId,
  type ProjectSettings,
  type ProjectSettingsPanel,
  type RemoteSettingsPanel,
  type Scope,
  type Settings,
  type SettingsLanguagePreview,
  type SettingUpdate,
  type UserProjectSettings,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import type { DaemonStore } from '@/daemon/daemon-store';
import { LANGUAGES } from '@/settings/languages';

/**
 * The settings as plugins see them.
 */
export class SettingsManager implements Settings {
  private readonly listeners = new Set<() => void>();
  private readonly frontendListeners = new Set<(settings: FrontendSettings) => void>();
  private sourceFrontend: FrontendSettings;
  private currentFrontend: FrontendSettings;
  private addedPanels: readonly (readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[])[] = [];
  private currentLocalPanels: readonly LocalSettingsPanel[] = [];
  private currentRemotePanels: readonly RemoteSettingsPanel[] = [];
  private currentProjectPanels: readonly ProjectSettingsPanel[] = [];
  private addedPreviews: readonly (readonly SettingsLanguagePreview[])[] = [];
  private currentPreviews: Readonly<Record<string, SettingsLanguagePreview>> = {};

  constructor(
    private readonly daemons: DaemonStore,
    defaults: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[] = [],
    frontend: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  ) {
    this.addedPanels = [defaults];
    this.updatePanels();
    this.sourceFrontend = frontend;
    this.currentFrontend = this.freeze(structuredClone(frontend));
  }

  get frontend(): FrontendSettings {
    return this.currentFrontend;
  }

  /**
   * Sets the frontend's settings to a frozen copy of `settings`, and calls the listeners only if they changed.
   */
  set frontend(settings: FrontendSettings) {
    if (settings === this.sourceFrontend) {
      return;
    }

    this.sourceFrontend = settings;
    this.currentFrontend = this.freeze(structuredClone(settings));
    for (const listener of this.frontendListeners) {
      try {
        listener(this.currentFrontend);
      } catch (error) {
        console.error('Frontend settings listener failed', error);
      }
    }
  }

  onFrontendChange(listener: (settings: FrontendSettings) => void): Disposable {
    this.frontendListeners.add(listener);
    return () => {
      this.frontendListeners.delete(listener);
    };
  }

  private freeze<T>(value: T): T {
    if (typeof value === 'object' && value !== null) {
      for (const child of Object.values(value)) {
        this.freeze(child);
      }
      Object.freeze(value);
    }
    return value;
  }

  /**
   * {@inheritDoc}
   */
  async daemon(daemon: string): Promise<DaemonSettings> {
    return (await this.daemons.get(daemon)).settings;
  }

  /**
   * The built-in local panels, then those plugins added in order of addition.
   */
  get localPanels(): readonly LocalSettingsPanel[] {
    return this.currentLocalPanels;
  }

  /**
   * The built-in remote panels, then those plugins added in order of addition.
   */
  get remotePanels(): readonly RemoteSettingsPanel[] {
    return this.currentRemotePanels;
  }

  /**
   * The built-in project panels, then those plugins added in order of addition.
   */
  get projectPanels(): readonly ProjectSettingsPanel[] {
    return this.currentProjectPanels;
  }

  /**
   * {@inheritDoc}
   */
  add(scope: Scope, panels: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[]): void {
    if (scope.disposed) {
      return;
    }

    const known = new Map(this.addedPanels.flat().map((panel) => [panel.id, panel]));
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
    this.addedPanels = [...this.addedPanels, added];
    this.updatePanels();
    scope.add(() => {
      const removed = new Set(added.map((panel) => panel.id));
      this.addedPanels = this.addedPanels
        .filter((other) => other !== added)
        .map((other) => other.filter((panel) => panel.in === undefined || !removed.has(panel.in)));
      this.updatePanels();
    });
  }

  private updatePanels() {
    const panels = this.addedPanels.flat();
    this.currentLocalPanels = panels.filter((panel) => panel.scope === 'local');
    this.currentRemotePanels = panels.filter((panel) => panel.scope === 'remote');
    this.currentProjectPanels = panels.filter((panel) => panel.scope === 'project');
    this.notify();
  }

  /**
   * The previews plugins added, by language, a later addition replacing an earlier one.
   */
  get previews(): Readonly<Record<string, SettingsLanguagePreview>> {
    return this.currentPreviews;
  }

  /**
   * {@inheritDoc}
   */
  addLanguagePreviews(scope: Scope, previews: readonly SettingsLanguagePreview[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...previews];
    this.addedPreviews = [...this.addedPreviews, added];
    this.updatePreviews();
    scope.add(() => {
      this.addedPreviews = this.addedPreviews.filter((other) => other !== added);
      this.updatePreviews();
    });
  }

  /**
   * {@inheritDoc}
   */
  async loadProjectSettings(workspace: WorkspaceId): Promise<ProjectSettings> {
    const daemon = await this.daemons.get(workspace.daemon);
    return daemon.loadProjectSettings(workspace.project, workspace.workspace);
  }

  /**
   * {@inheritDoc}
   */
  async loadUserProjectSettings(project: ProjectId): Promise<UserProjectSettings> {
    return (await window.bridge?.settings?.loadUserProject(project)) ?? {};
  }

  /**
   * {@inheritDoc}
   */
  async loadPluginSettings(plugin: PluginId): Promise<Json | undefined> {
    return window.bridge?.settings?.loadPluginSettings(plugin);
  }

  /**
   * {@inheritDoc}
   */
  async savePluginSettings<T>(plugin: PluginId, value: T & JsonSerializable<T>): Promise<void> {
    await window.bridge?.settings?.savePluginSettings<T>(plugin, value);
  }

  /**
   * {@inheritDoc}
   */
  async loadPluginDaemonSettings(plugin: PluginId, daemon: string): Promise<Json | undefined> {
    return (await this.daemons.get(daemon)).loadPluginSettings(plugin);
  }

  /**
   * {@inheritDoc}
   */
  async updatePluginDaemonSettings(plugin: PluginId, daemon: string, updates: readonly SettingUpdate[]): Promise<void> {
    await (await this.daemons.get(daemon)).updatePluginSettings(plugin, updates);
  }

  /**
   * {@inheritDoc}
   */
  async loadPluginProjectSettings(plugin: PluginId, workspace: WorkspaceId): Promise<Json | undefined> {
    const daemon = await this.daemons.get(workspace.daemon);
    return daemon.loadPluginProjectSettings(plugin, workspace.project, workspace.workspace);
  }

  /**
   * {@inheritDoc}
   */
  async updatePluginProjectSettings(
    plugin: PluginId,
    workspace: WorkspaceId,
    updates: readonly SettingUpdate[],
  ): Promise<void> {
    const daemon = await this.daemons.get(workspace.daemon);
    await daemon.updatePluginProjectSettings(plugin, workspace.project, workspace.workspace, updates);
  }

  /**
   * {@inheritDoc}
   */
  async loadPluginUserProjectSettings(plugin: PluginId, project: ProjectId): Promise<Json | undefined> {
    return window.bridge?.settings?.loadPluginUserProjectSettings(plugin, project);
  }

  /**
   * {@inheritDoc}
   */
  async savePluginUserProjectSettings<T>(
    plugin: PluginId,
    project: ProjectId,
    value: T & JsonSerializable<T>,
  ): Promise<void> {
    await window.bridge?.settings?.savePluginUserProjectSettings<T>(plugin, project, value);
  }

  private updatePreviews() {
    const previews: Record<string, SettingsLanguagePreview> = {};
    for (const preview of this.addedPreviews.flat()) {
      // Some languages, e.g. JS & JSX, share the same settings page.
      const canonical = LANGUAGES[preview.language];
      previews[canonical?.name ?? preview.language] = preview;
    }
    this.currentPreviews = previews;
    this.notify();
  }

  /**
   * Registers a `listener` that is called when a panel or preview is added or removed.
   *
   * Returns a disposable that unregisters the `listener`.
   */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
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
