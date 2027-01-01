import {
  type DaemonSettings,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type LocalSettingsPanel,
  type ProjectId,
  type ProjectSettings,
  type ProjectSettingsPanel,
  type RemoteSettingsPanel,
  type Settings,
  type SettingsLanguagePreview,
  type UserProjectSettings,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import {
  awaited,
  computed,
  type Disposable,
  KeyedMap,
  type PromiseListenable,
  type PromiseNotifier,
  type Scope,
  type ValueListenable,
  ValueNotifier,
} from '@elsewise/otherwise';
import { useApplicationManager } from '@/application-manager';
import { type DaemonsManager, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { LANGUAGES } from '@/settings/languages';
import { PluginSettingsManager } from '@/settings/plugin-settings-manager';

export class SettingsManager implements Settings {
  readonly plugins: PluginSettingsManager;
  readonly localPanels: ValueListenable<readonly LocalSettingsPanel[]>;
  readonly remotePanels: ValueListenable<readonly RemoteSettingsPanel[]>;
  readonly projectPanels: ValueListenable<readonly ProjectSettingsPanel[]>;
  readonly previews: ValueListenable<Readonly<Record<string, SettingsLanguagePreview>>>;
  readonly #frontend: ValueNotifier<FrontendSettings>;
  readonly #addedPanels = new ValueNotifier<
    readonly (readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[])[]
  >([]);
  readonly #addedPreviews = new ValueNotifier<readonly (readonly SettingsLanguagePreview[])[]>([]);
  readonly #userProjects = new KeyedMap<ProjectId, PromiseNotifier<UserProjectSettings>>(({ daemon, project }) => [
    daemon,
    project,
  ]);
  readonly #scope: Scope;
  readonly #daemons: DaemonsManager;

  constructor(
    scope: Scope,
    daemons: DaemonsManager,
    defaults: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[] = [],
    frontend: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  ) {
    this.#scope = scope;
    this.#daemons = daemons;
    this.plugins = new PluginSettingsManager(daemons);

    this.#addedPanels.set([defaults]);
    this.localPanels = computed(({ watch }) =>
      watch(this.#addedPanels)
        .flat()
        .filter((panel) => panel.scope === 'local'),
    );
    this.remotePanels = computed(({ watch }) =>
      watch(this.#addedPanels)
        .flat()
        .filter((panel) => panel.scope === 'remote'),
    );
    this.projectPanels = computed(({ watch }) =>
      watch(this.#addedPanels)
        .flat()
        .filter((panel) => panel.scope === 'project'),
    );

    this.previews = computed(({ watch }) => {
      const previews: Record<string, SettingsLanguagePreview> = {};
      for (const preview of watch(this.#addedPreviews).flat()) {
        // Some languages, e.g. JS & JSX, share the same settings page.
        const canonical = LANGUAGES[preview.language];
        previews[canonical?.name ?? preview.language] = preview;
      }
      return previews;
    });

    this.#frontend = new ValueNotifier(frontend);
  }

  get frontend(): ValueListenable<FrontendSettings> {
    return this.#frontend;
  }

  updateFrontend(update: (settings: FrontendSettings) => FrontendSettings): void {
    const settings = update(this.#frontend.peek());
    this.#frontend.set(settings);
    // TODO: Log this properly
    window.bridge?.settings?.setFrontend(settings).catch((error: unknown) => {
      console.error('settings: save failed', error);
    });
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

  add(scope: Scope, panels: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[]): void {
    if (scope.disposed) {
      return;
    }

    const known = new Map(
      this.#addedPanels
        .peek()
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
    this.#addedPanels.set([...this.#addedPanels.peek(), added]);
    scope.add(() => {
      const removed = new Set(added.map((panel) => panel.id));
      this.#addedPanels.set(
        this.#addedPanels
          .peek()
          .filter((other) => other !== added)
          .map((other) => other.filter((panel) => panel.in === undefined || !removed.has(panel.in))),
      );
    });
  }

  addLanguagePreviews(scope: Scope, previews: readonly SettingsLanguagePreview[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...previews];
    this.#addedPreviews.set([...this.#addedPreviews.peek(), added]);
    scope.add(() => this.#addedPreviews.set(this.#addedPreviews.peek().filter((other) => other !== added)));
  }

  async resolvedFrontend(workspace: WorkspaceId): Promise<FrontendSettings> {
    const [project, user] = await Promise.all([this.project(workspace), this.userProject(workspace).peekPromise()]);
    const frontend = this.#frontend.peek();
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

  async project(workspace: WorkspaceId): Promise<ProjectSettings> {
    const daemon = await this.#daemons.get(workspace.daemon);
    return daemon.projectSettings(workspace.project, workspace.workspace);
  }

  userProject(project: ProjectId): PromiseListenable<UserProjectSettings> {
    return this.#userProject(project);
  }

  setUserProject(project: ProjectId, settings: UserProjectSettings): void {
    this.#userProject(project).set(settings);
    // TODO: Log this properly
    window.bridge?.settings?.setUserProject(project, settings).catch((error: unknown) => {
      console.error('settings: save failed', error);
    });
  }

  async deleteUserProject(project: ProjectId): Promise<void> {
    this.#userProjects.delete(project);
    await window.bridge?.settings?.deleteUserProject(project);
  }

  #userProject(project: ProjectId): PromiseNotifier<UserProjectSettings> {
    const existing = this.#userProjects.get(project);
    if (existing !== undefined) {
      return existing;
    }

    const id = { daemon: project.daemon, project: project.project };
    const settings = awaited(this.#scope, async () => (await window.bridge?.settings?.userProject(id)) ?? {});
    this.#userProjects.set(project, settings);
    return settings;
  }
}

export function useUpdateFrontendSettingsSection<S extends keyof FrontendSettings>(
  section: S,
): (changes: Partial<FrontendSettings[S]>) => void {
  const { settings } = useApplicationManager();
  return (changes) =>
    settings.updateFrontend((settings) => ({ ...settings, [section]: { ...settings[section], ...changes } }));
}
