import {
  type DaemonSettings,
  DEFAULT_FRONTEND_SETTINGS,
  type Disposable,
  type FrontendSettings,
  type LocalSettingsPanel,
  type ProjectId,
  type ProjectSettings,
  type ProjectSettingsPanel,
  type ReadonlySignal,
  type RemoteSettingsPanel,
  type Scope,
  type Settings,
  type SettingsLanguagePreview,
  type UserProjectSettings,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { replaceEqualDeep } from '@tanstack/react-query';
import { computed, type IObservableValue, observable, untracked } from 'mobx';
import { useApplicationManager } from '@/application-context';
import { type DaemonsManager, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { LANGUAGES } from '@/settings/languages';
import { PluginSettingsManager } from '@/settings/plugin-settings-manager';
import type { ProjectSettingsStore } from '@/settings/project-settings-store';
import { useSignal } from '@/signals';

export class SettingsManager implements Settings {
  readonly plugins: PluginSettingsManager;
  readonly projects: ProjectSettingsStore;
  readonly #addedPanels = observable.box<
    readonly (readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[])[]
  >([], { deep: false });
  readonly #localPanels = computed(
    () =>
      this.#addedPanels
        .get()
        .flat()
        .filter((panel) => panel.scope === 'local'),
    { keepAlive: true },
  );
  readonly #remotePanels = computed(
    () =>
      this.#addedPanels
        .get()
        .flat()
        .filter((panel) => panel.scope === 'remote'),
    { keepAlive: true },
  );
  readonly #projectPanels = computed(
    () =>
      this.#addedPanels
        .get()
        .flat()
        .filter((panel) => panel.scope === 'project'),
    { keepAlive: true },
  );
  readonly #addedPreviews = observable.box<readonly (readonly SettingsLanguagePreview[])[]>([], { deep: false });
  readonly #previews = computed(
    () => {
      const previews: Record<string, SettingsLanguagePreview> = {};
      for (const preview of this.#addedPreviews.get().flat()) {
        // Some languages, e.g. JS & JSX, share the same settings page.
        const canonical = LANGUAGES[preview.language];
        previews[canonical?.name ?? preview.language] = preview;
      }
      return previews;
    },
    { keepAlive: true },
  );
  readonly #frontend: IObservableValue<FrontendSettings>;
  readonly #userProjectListeners = new Set<(project: ProjectId, settings: UserProjectSettings) => void>();
  readonly #daemons: DaemonsManager;

  constructor(
    daemons: DaemonsManager,
    projects: ProjectSettingsStore,
    defaults: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[] = [],
    frontend: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  ) {
    this.plugins = new PluginSettingsManager(daemons);
    this.projects = projects;
    this.#addedPanels.set([defaults]);
    this.#frontend = observable.box(frontend, { deep: false });
    this.#daemons = daemons;
  }

  /**
   * The built-in local panels, then those plugins added in order of addition.
   */
  get localPanels(): ReadonlySignal<readonly LocalSettingsPanel[]> {
    return this.#localPanels;
  }

  /**
   * The built-in remote panels, then those plugins added in order of addition.
   */
  get remotePanels(): ReadonlySignal<readonly RemoteSettingsPanel[]> {
    return this.#remotePanels;
  }

  /**
   * The built-in project panels, then those plugins added in order of addition.
   */
  get projectPanels(): ReadonlySignal<readonly ProjectSettingsPanel[]> {
    return this.#projectPanels;
  }

  add(scope: Scope, panels: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[]): void {
    if (scope.disposed) {
      return;
    }

    const known = new Map(
      this.#addedPanels
        .get()
        .flat()
        .map((panel) => [panel.id, panel]),
    );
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
    this.#addedPanels.set([...this.#addedPanels.get(), added]);
    scope.add(() => {
      const removed = new Set(added.map((panel) => panel.id));
      this.#addedPanels.set(
        this.#addedPanels
          .get()
          .filter((other) => other !== added)
          .map((other) => other.filter((panel) => panel.in === undefined || !removed.has(panel.in))),
      );
    });
  }

  /**
   * The previews plugins added, by language, a later addition replacing an earlier one.
   */
  get previews(): ReadonlySignal<Readonly<Record<string, SettingsLanguagePreview>>> {
    return this.#previews;
  }

  addLanguagePreviews(scope: Scope, previews: readonly SettingsLanguagePreview[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...previews];
    this.#addedPreviews.set([...this.#addedPreviews.get(), added]);
    scope.add(() => {
      this.#addedPreviews.set(this.#addedPreviews.get().filter((other) => other !== added));
    });
  }

  async resolvedFrontend(workspace: WorkspaceId): Promise<FrontendSettings> {
    const [project, user] = await Promise.all([
      this.project(workspace),
      this.userProject({ daemon: workspace.daemon, project: workspace.project }),
    ]);
    const frontend = this.#frontend.get();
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

  get frontend(): ReadonlySignal<FrontendSettings> {
    return this.#frontend;
  }

  async setFrontend(settings: FrontendSettings): Promise<void> {
    const current = untracked(() => this.#frontend.get());
    const frontend = replaceEqualDeep(current, settings);
    if (frontend === current) {
      return;
    }

    this.#frontend.set(frontend);
    await window.bridge?.settings?.setFrontend(frontend);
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
}

export function useSettingsManager<T>(select: (settings: SettingsManager) => ReadonlySignal<T>): T {
  return useSignal(select(useApplicationManager().settings));
}
