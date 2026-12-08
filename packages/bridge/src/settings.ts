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

/**
 * The persisted application and plugins' settings.
 */
export interface SettingsBridge {
  /**
   * Returns the persisted application's settings.
   *
   * Missing and invalid values are replaced with their defaults.
   */
  load(): Promise<FrontendSettings>;

  /**
   * Saves the application's settings.
   *
   * Missing and invalid values are replaced with their defaults. Throws an error if `settings` or one of its sections
   * is not an object.
   */
  save(settings: FrontendSettings): Promise<void>;

  /**
   * Returns `project`'s user settings.
   *
   * Missing and invalid values are left out.
   */
  loadUserProject(project: ProjectId): Promise<UserProjectSettings>;

  /**
   * Saves `project`'s user settings.
   *
   * Invalid values are left out. Throws an error if `project` is not a project's id or `settings` is not an object.
   */
  saveUserProject(project: ProjectId, settings: UserProjectSettings): Promise<void>;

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
  loadPluginSettings(plugin: PluginId): Promise<Json | undefined>;

  /**
   * Saves `plugin`'s frontend settings.
   *
   * Throws an error if `plugin` is not a plugin's id.
   */
  savePluginSettings<T>(plugin: PluginId, value: T & JsonSerializable<T>): Promise<void>;

  /**
   * Returns `plugin`'s user settings for `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `project` is not a project's id.
   */
  loadPluginUserProjectSettings(plugin: PluginId, project: ProjectId): Promise<Json | undefined>;

  /**
   * Saves `plugin`'s user settings for `project`.
   *
   * Throws an error if `plugin` is not a plugin's id or `project` is not a project's id.
   */
  savePluginUserProjectSettings<T>(plugin: PluginId, project: ProjectId, value: T & JsonSerializable<T>): Promise<void>;

  /**
   * Returns the user's themes in `<frontend config folder>/themes`, each identified by its file name without `.json`,
   * or with why it could not be read.
   */
  loadUserThemes(): Promise<({ id: string; theme: Theme } | { id: string; error: string })[]>;

  /**
   * Saves the user's theme with `id`, replacing any existing one.
   *
   * Throws an error if `id` is invalid or `theme` is malformed.
   */
  saveUserTheme(id: string, theme: Theme): Promise<void>;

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
  loadUserKeymaps(): Promise<({ id: string; keymap: Keymap } | { id: string; error: string })[]>;

  /**
   * Saves the user's keymap with `id`, replacing any existing one.
   *
   * Throws an error if `id` is invalid or `keymap` is malformed.
   */
  saveUserKeymap(id: string, keymap: Keymap): Promise<void>;

  /**
   * Deletes the user's keymap with `id`, if any.
   *
   * Throws an error if `id` is invalid.
   */
  deleteUserKeymap(id: string): Promise<void>;

  /**
   * Calls `handler` when the user's themes or keymaps change on disk.
   */
  onChange(handler: (changed: 'themes' | 'keymaps') => void): void;
}
