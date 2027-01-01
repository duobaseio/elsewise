import type { PromiseListenable, Scope, ValueListenable } from '@elsewise/otherwise';
import type {
  DaemonSettings,
  Json,
  JsonSerializable,
  PluginId,
  ProjectSettings,
  SettingUpdate,
} from '@elsewise/plugin';
import type { ComponentType, ReactNode } from 'react';
import type { FrontendSettings } from './frontend-settings';
import type { ProjectId } from './projects/projects';
import type { WorkspaceId } from './projects/workspaces';
import type { UserProjectSettings } from './user-project-settings';

/**
 * The settings.
 */
export interface Settings {
  /**
   * The frontend's unresolved settings, i.e. without merging a project's settings and user project settings. See
   * {@link resolvedFrontend}.
   */
  readonly frontend: ValueListenable<FrontendSettings>;

  /**
   * The plugins' settings.
   */
  readonly plugins: PluginSettings;

  /**
   * Returns `daemon`'s unresolved settings, i.e. without merging a project's settings.
   */
  daemon(daemon: string): Promise<DaemonSettings>;

  /**
   * Adds `panels` to the settings sidebar.
   *
   * ```ts
   * settings.add(scope, [
   *   {
   *     scope: 'local',
   *     id: '@example/plugin/words',
   *     label: 'Words',
   *     terms: { dictionary: { label: 'Dictionary', keywords: ['spelling', 'language'] } },
   *     component: Words,
   *   },
   * ]);
   * ```
   *
   * Disposing `scope` removes the `panels`.
   */
  add(scope: Scope, panels: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[]): void;

  /**
   * Adds `previews` of languages to their editor settings, a later addition replacing an earlier one for the same
   * language.
   *
   * ```ts
   * settings.addLanguagePreviews(scope, [{ language: 'Dotenv', path: '.env', code: 'PORT=3000\n' }]);
   * ```
   *
   * Disposing `scope` removes the `previews`.
   */
  addLanguagePreviews(scope: Scope, previews: readonly SettingsLanguagePreview[]): void;

  /**
   * Returns the resolved frontend settings for `workspace` that merge the frontend, project, and user project settings.
   *
   * Throws an error if `workspace` does not exist.
   */
  resolvedFrontend(workspace: WorkspaceId): Promise<FrontendSettings>;

  /**
   * Returns `workspace`'s project settings.
   *
   * Throws an error if `workspace` does not exist.
   */
  project(workspace: WorkspaceId): Promise<ProjectSettings>;

  /**
   * Returns `project`'s user settings.
   *
   * The value is an error if `project` is not a project's id.
   */
  userProject(project: ProjectId): PromiseListenable<UserProjectSettings>;
}

/**
 * The plugins' settings.
 */
export interface PluginSettings {
  /**
   * Returns `plugin`'s frontend settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  frontend(plugin: PluginId): Promise<Json | undefined>;

  /**
   * Sets `plugin`'s frontend settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  setFrontend<T>(plugin: PluginId, value: T & JsonSerializable<T>): Promise<void>;

  /**
   * Returns `plugin`'s daemon settings for `daemon`.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  daemon(plugin: PluginId, daemon: string): Promise<Json | undefined>;

  /**
   * Applies `updates` to `plugin`'s daemon settings for `daemon`.
   *
   * Throws an error if `plugin` is not a plugin's id or its settings file does not contain a JSON object.
   */
  updateDaemon(plugin: PluginId, daemon: string, updates: readonly SettingUpdate[]): Promise<void>;

  /**
   * Returns `plugin`'s project settings for `workspace`.
   *
   * Throws an error if `plugin` is not a plugin's id or `workspace` does not exist.
   */
  project(plugin: PluginId, workspace: WorkspaceId): Promise<Json | undefined>;

  /**
   * Applies `updates` to `plugin`'s project settings for `workspace`.
   *
   * Throws an error if `plugin` is not a plugin's id, `workspace` does not exist or its settings file does not contain
   * a JSON object.
   */
  updateProject(plugin: PluginId, workspace: WorkspaceId, updates: readonly SettingUpdate[]): Promise<void>;

  /**
   * Returns `plugin`'s user settings for `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `project` is not a project's id.
   */
  userProject(plugin: PluginId, project: ProjectId): Promise<Json | undefined>;

  /**
   * Sets `plugin`'s user settings for `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `project` is not a project's id.
   */
  setUserProject<T>(plugin: PluginId, project: ProjectId, value: T & JsonSerializable<T>): Promise<void>;
}

/**
 * A code snippet, shown in a language's editor settings.
 */
export interface SettingsLanguagePreview {
  /**
   * CodeMirror's name for the language, e.g. `Dotenv`.
   */
  readonly language: string;

  /**
   * The code snippet's path, which is matched to its language like a file's, e.g. `.env`.
   */
  readonly path: string;

  /**
   * The code snippet.
   */
  readonly code: string;
}

/**
 * A panel in the settings.
 */
export interface SettingsPanel {
  /**
   * The settings scope the panel is shown under:
   * * `local`: the local application's and daemon's settings.
   * * `remote`: a remote daemon's settings.
   * * `project`: a project's settings.
   */
  readonly scope: 'local' | 'remote' | 'project';

  /**
   * The panel's id, namespaced by the plugin's, e.g. `@example/plugin/words`. Omitted if the id already exists.
   */
  readonly id: string;

  /**
   * The id of the panel it is listed in, or `undefined` to list it at the top level. Omitted if the panel does not
   * exist or is itself in a panel.
   */
  readonly in?: string;

  /**
   * The panel's label in the sidebar.
   */
  readonly label: string;

  /**
   * The panel's search terms by the id of their row, which a search result scrolls to and highlights.
   */
  readonly terms: Readonly<Record<string, SettingsSearchTerm>>;
}

/**
 * A local settings panel, at `/settings/local/<id>`.
 *
 * Typically contains both application and daemon settings.
 */
export interface LocalSettingsPanel extends SettingsPanel {
  readonly scope: 'local';

  /**
   * The panel, rendered inside Elsewise's React tree.
   *
   * It may be lazy, e.g. `lazy(() => import('./panel'))`.
   */
  readonly component: ComponentType;
}

/**
 * A remote settings panel, at `/settings/remote/<daemon id>/<id>`.
 *
 * Typically contains only daemon settings.
 */
export interface RemoteSettingsPanel extends SettingsPanel {
  readonly scope: 'remote';

  /**
   * The panel, rendered inside Elsewise's React tree with the given remote's id.
   *
   * It may be lazy, e.g. `lazy(() => import('./panel'))`.
   */
  readonly component: ComponentType<{ readonly id: string }>;
}

/**
 * A project settings panel, at `/settings/project/<daemon id>/<project id>/<id>`.
 */
export interface ProjectSettingsPanel extends SettingsPanel {
  readonly scope: 'project';

  /**
   * The panel, rendered inside Elsewise's React tree with the given project's id.
   *
   * It may be lazy, e.g. `lazy(() => import('./panel'))`.
   */
  readonly component: ComponentType<{
    readonly id: ProjectId;

    /**
     * The workspace which project settings are edited, or `undefined` for the user's.
     */
    readonly workspace: WorkspaceId | undefined;

    /**
     * The row selecting which project settings are edited.
     */
    readonly scope: ReactNode;
  }>;
}

/**
 * What a setting is searched by.
 */
export interface SettingsSearchTerm {
  /**
   * The setting's label.
   */
  readonly label: string;

  /**
   * Synonyms, e.g. `['typeface', 'ui font']` for a font.
   */
  readonly keywords: readonly string[];
}
