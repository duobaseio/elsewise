import {
  type DaemonSettings,
  DEFAULT_FRONTEND_SETTINGS,
  type Disposable,
  type FrontendSettings,
  type LocalSettingsPanel,
  type ProjectId,
  type ProjectSettings,
  type ProjectSettingsPanel,
  type RemoteSettingsPanel,
  type Scope,
  type Settings,
  type SettingsLanguagePreview,
  type UserProjectSettings,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { replaceEqualDeep } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { type DaemonsManager, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { LANGUAGES } from '@/settings/languages';
import { PluginSettingsManager } from '@/settings/plugin-settings-manager';

export class SettingsManager implements Settings {
  readonly #listeners = new Set<() => void>();
  readonly #frontendListeners = new Set<(settings: FrontendSettings) => void>();
  readonly #userProjectListeners = new Set<(project: ProjectId, settings: UserProjectSettings) => void>();
  readonly #daemons: DaemonsManager;
  readonly plugins: PluginSettingsManager;
  #addedPanels: readonly (readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[])[] = [];
  #currentLocalPanels: readonly LocalSettingsPanel[] = [];
  #currentRemotePanels: readonly RemoteSettingsPanel[] = [];
  #currentProjectPanels: readonly ProjectSettingsPanel[] = [];
  #addedPreviews: readonly (readonly SettingsLanguagePreview[])[] = [];
  #currentPreviews: Readonly<Record<string, SettingsLanguagePreview>> = {};
  #currentFrontend: FrontendSettings;

  constructor(
    daemons: DaemonsManager,
    defaults: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[] = [],
    frontend: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  ) {
    this.#daemons = daemons;
    this.plugins = new PluginSettingsManager(daemons);
    this.#addedPanels = [defaults];
    this.#updatePanels();
    this.#currentFrontend = frontend;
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

    return {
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
    };
  }

  get frontend(): FrontendSettings {
    return this.#currentFrontend;
  }

  async setFrontend(settings: FrontendSettings): Promise<void> {
    const frontend = replaceEqualDeep(this.#currentFrontend, settings);
    if (frontend === this.#currentFrontend) {
      return;
    }

    this.#currentFrontend = frontend;
    for (const listener of this.#frontendListeners) {
      try {
        listener(frontend);
      } catch (error) {
        console.error('Frontend settings listener failed', error);
      }
    }

    await window.bridge?.settings?.setFrontend(frontend);
  }

  onFrontendChange(listener: (settings: FrontendSettings) => void): Disposable {
    this.#frontendListeners.add(listener);
    return () => {
      this.#frontendListeners.delete(listener);
    };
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

  async project(workspace: WorkspaceId): Promise<ProjectSettings> {
    const daemon = await this.#daemons.get(workspace.daemon);
    return daemon.projectSettings(workspace.project, workspace.workspace);
  }

  async userProject(project: ProjectId): Promise<UserProjectSettings> {
    return (await window.bridge?.settings?.userProject(project)) ?? {};
  }

  async setUserProject(project: ProjectId, settings: UserProjectSettings): Promise<void> {
    for (const listener of this.#userProjectListeners) {
      try {
        listener(project, settings);
      } catch (error) {
        console.error('User project settings listener failed', error);
      }
    }

    await window.bridge?.settings?.setUserProject(project, settings);
  }

  onUserProjectChange(listener: (project: ProjectId, settings: UserProjectSettings) => void): Disposable {
    this.#userProjectListeners.add(listener);
    return () => {
      this.#userProjectListeners.delete(listener);
    };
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
