import type {
  FrontendSettings,
  Json,
  JsonSerializable,
  Keymap,
  PluginId,
  ProjectId,
  Theme,
  UserProjectSettings,
} from '@elsewise/frontend-plugin';
import type { LoadedFileIconTheme, LoadedSystemIconTheme } from './icon';

/**
 * The persisted application and plugins' settings.
 */
export interface SettingsBridge {
  /**
   * Returns the persisted application's settings.
   *
   * Missing and invalid values are replaced with their defaults.
   */
  frontend(): Promise<FrontendSettings>;

  /**
   * Sets the application's settings.
   *
   * Missing and invalid values are replaced with their defaults. Throws an error if `settings` or one of its sections
   * is not an object.
   */
  setFrontend(settings: FrontendSettings): Promise<void>;

  /**
   * Returns `project`'s user settings.
   *
   * Missing and invalid values are left out.
   */
  userProject(project: ProjectId): Promise<UserProjectSettings>;

  /**
   * Sets `project`'s user settings.
   *
   * Invalid values are left out. Throws an error if `project` is not a project's id or `settings` is not an object.
   */
  setUserProject(project: ProjectId, settings: UserProjectSettings): Promise<void>;

  /**
   * Deletes `project`'s and its plugins' user settings, if any.
   *
   * Throws an error if `project` is not a project's id.
   */
  deleteUserProject(project: ProjectId): Promise<void>;

  /**
   * Returns `plugin`'s frontend settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  pluginFrontend(plugin: PluginId): Promise<Json | undefined>;

  /**
   * Sets `plugin`'s frontend settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  setPluginFrontend<T>(plugin: PluginId, value: T & JsonSerializable<T>): Promise<void>;

  /**
   * Returns `plugin`'s user settings for `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `project` is not a project's id.
   */
  pluginUserProject(plugin: PluginId, project: ProjectId): Promise<Json | undefined>;

  /**
   * Sets `plugin`'s user settings for `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `project` is not a project's id.
   */
  setPluginUserProject<T>(plugin: PluginId, project: ProjectId, value: T & JsonSerializable<T>): Promise<void>;

  /**
   * Returns the user's themes in `<frontend config folder>/themes`, each identified by its file name without `.json`,
   * or with why it could not be read.
   */
  userThemes(): Promise<UserTheme[]>;

  /**
   * Sets the user's theme with `id`, replacing any existing one.
   *
   * Throws an error if `id` is invalid or `theme` is malformed.
   */
  setUserTheme(id: string, theme: Theme): Promise<void>;

  /**
   * Deletes the user's theme with `id`, if any.
   *
   * Throws an error if `id` is invalid.
   */
  deleteUserTheme(id: string): Promise<void>;

  /**
   * Returns the user's keymaps in `<frontend config folder>/keymaps`, each identified by its file name without
   * `.json`, or with why it could not be read.
   */
  userKeymaps(): Promise<({ id: string; keymap: Keymap } | { id: string; error: string })[]>;

  /**
   * Sets the user's keymap with `id`, replacing any existing one.
   *
   * Throws an error if `id` is invalid or `keymap` is malformed.
   */
  setUserKeymap(id: string, keymap: Keymap): Promise<void>;

  /**
   * Deletes the user's keymap with `id`, if any.
   *
   * Throws an error if `id` is invalid.
   */
  deleteUserKeymap(id: string): Promise<void>;

  /**
   * Returns the user's system icon themes in `<frontend config folder>/system-icon-themes`, each identified by its
   * folder's name, or with why its `theme.json` could not be read.
   */
  userSystemIconThemes(): Promise<({ id: string; theme: LoadedSystemIconTheme } | { id: string; error: string })[]>;

  /**
   * Returns the user's file icon themes in `<frontend config folder>/file-icon-themes`, each identified by its folder's
   * name, or with why its `theme.json` could not be read.
   */
  userFileIconThemes(): Promise<({ id: string; theme: LoadedFileIconTheme } | { id: string; error: string })[]>;

  /**
   * Calls `listener` when the user's themes, keymaps or icon themes change on disk.
   */
  onChange(listener: (changed: 'themes' | 'keymaps' | 'system-icon-themes' | 'file-icon-themes') => void): void;
}

/**
 * A theme in the user's themes folder, or why it could not be read.
 */
export type UserTheme = { id: string; theme: Theme } | { id: string; error: string };
