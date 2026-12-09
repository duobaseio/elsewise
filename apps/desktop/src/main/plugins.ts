import path from 'node:path';
import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import type { InstalledPlugin, InvalidPlugin } from '@elsewise/core';
import { frontendDataDir, parsePluginEntries, readPluginsSync, writeJsonSync } from '@elsewise/core/node';
import { Keymap, Theme } from '@elsewise/frontend-plugin';
import { ipcMain } from 'electron';
import { readJsonFolder } from '../fs/json-folder';

const PLUGINS = path.join(frontendDataDir(), 'plugins.json');
const ROOT = path.join(frontendDataDir(), 'plugins');

/**
 * Handles the renderer's `plugins:list`, `plugins:get` and `plugins:set`.
 *
 * A list returns each plugin's folder in `<frontend data folder>/plugins` with its `manifest.json`, the themes and
 * keymaps in its frontend part, and whether `<frontend data folder>/plugins.json` enables it. A get returns only the
 * folder with the id, or `undefined` if there is none.
 *
 * A set replaces `plugins.json`.
 *
 * All reject a malformed `plugins.json` rather than repair it, so a set never silently overwrites entries a list
 * dropped.
 */
export function handlePlugins(): void {
  ipcMain.handle('plugins:list', (): (InstalledFrontendPlugin | InvalidPlugin)[] =>
    readPluginsSync(ROOT, PLUGINS).map(withData),
  );
  ipcMain.handle('plugins:get', (_event, id: unknown): InstalledFrontendPlugin | InvalidPlugin | undefined => {
    const plugin = readPluginsSync(ROOT, PLUGINS, id);
    return plugin === undefined ? undefined : withData(plugin);
  });
  ipcMain.handle('plugins:set', (_event, plugins: unknown) => {
    writeJsonSync(PLUGINS, parsePluginEntries(plugins));
  });
}

function withData(plugin: InstalledPlugin | InvalidPlugin): InstalledFrontendPlugin | InvalidPlugin {
  if ('error' in plugin) {
    return plugin;
  }

  const { manifest } = plugin;
  return {
    ...plugin,
    themes: readJsonFolder(path.join(ROOT, manifest.id, 'frontend', 'themes'), Theme).map((entry) =>
      'error' in entry ? entry : { id: entry.id, theme: entry.content },
    ),
    keymaps: readJsonFolder(path.join(ROOT, manifest.id, 'frontend', 'keymaps'), Keymap).map((entry) =>
      'error' in entry ? entry : { id: entry.id, keymap: entry.content },
    ),
    ...(manifest.frontend.main !== undefined && {
      url: `app://elsewise/plugins/${manifest.id}/frontend/${manifest.frontend.main}`,
    }),
  };
}
