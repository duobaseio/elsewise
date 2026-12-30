import { InstalledPlugin, type InvalidPlugin, type PluginEntry } from '@elsewise/core';
import { Keymap, Theme } from '@elsewise/frontend-plugin';
import * as z from 'zod';
import { LoadedFileIcons, LoadedFileIconTheme, LoadedSystemIconTheme } from './icon';

export type InstalledFrontendPlugin = z.infer<typeof InstalledFrontendPlugin>;

/**
 * The plugins installed on this machine in `<frontend data folder>/plugin/installed`.
 */
export interface PluginsBridge {
  /**
   * Returns every installed plugin, enabled or not, and every folder whose manifest is missing or malformed.
   */
  list(): Promise<(InstalledFrontendPlugin | InvalidPlugin)[]>;

  /**
   * Returns the installed plugin with `id`, or `undefined` if none is installed.
   *
   * Throws an error if `id` is not a plugin id.
   */
  get(id: string): Promise<InstalledFrontendPlugin | InvalidPlugin | undefined>;

  /**
   * Replaces whether each plugin is enabled with `entries`.
   *
   * Throws an error if two of `entries` share an id.
   */
  set(entries: PluginEntry[]): Promise<void>;
}

/**
 * A plugin installed on this machine with its frontend part.
 */
export const InstalledFrontendPlugin = InstalledPlugin.extend({
  /**
   * The themes in the plugin's `frontend/themes` folder, each identified by its file name without `.json`.
   * `dusk` for `dusk.json`, or with why it could not be read.
   */
  themes: z.array(
    z.union([z.object({ id: z.string(), theme: Theme }), z.object({ id: z.string(), error: z.string() })]),
  ),
  /**
   * The keymaps in the plugin's `frontend/keymaps` folder, each identified by its file name without `.json`.
   */
  keymaps: z.array(
    z.union([z.object({ id: z.string(), keymap: Keymap }), z.object({ id: z.string(), error: z.string() })]),
  ),
  /**
   * The system icon themes in the plugin's `frontend/system-icon-themes` folder, each identified by its folder's name,
   * or with why its `theme.json` could not be read.
   */
  systemIconThemes: z.array(
    z.union([
      z.object({ id: z.string(), theme: LoadedSystemIconTheme }),
      z.object({ id: z.string(), error: z.string() }),
    ]),
  ),
  /**
   * The file icon themes in the plugin's `frontend/file-icon-themes` folder, each identified by its folder's name, or
   * with why its `theme.json` could not be read.
   */
  fileIconThemes: z.array(
    z.union([
      z.object({ id: z.string(), theme: LoadedFileIconTheme }),
      z.object({ id: z.string(), error: z.string() }),
    ]),
  ),
  /**
   * The file icons in the plugin's `frontend/file-icons/icons.json`, or why it could not be read.
   */
  fileIcons: z.union([z.object({ icons: LoadedFileIcons }), z.object({ error: z.string() })]),
});
