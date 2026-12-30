import path from 'node:path';
import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import type { InstalledPlugin, InvalidPlugin } from '@elsewise/core';
import { frontendDataDir, parsePluginEntries, readPluginsSync, writeJsonSync } from '@elsewise/core/node';
import { Keymap, Theme } from '@elsewise/frontend-plugin';
import { ipcMain } from 'electron';
import { readJsonFolder } from '../fs/json-folder';
import { readFileIcons, readFileIconThemes, readSystemIconThemes } from './icons';

const PLUGINS = path.join(frontendDataDir(), 'plugin', 'manifest.json');
const ROOT = path.join(frontendDataDir(), 'plugin', 'installed');

/**
 * Handles the renderer's `plugins:list`, `plugins:get` and `plugins:set`.
 *
 * A list returns each plugin's folder in `<frontend data folder>/plugin/installed` with its `manifest.json`, the
 * themes, keymaps and icons in its frontend part, and whether `<frontend data folder>/plugin/manifest.json` enables it.
 * A get returns only the folder with the id, or `undefined` if there is none.
 *
 * A set replaces `plugin/manifest.json`.
 *
 * All reject a malformed `plugin/manifest.json` rather than repair it, so a set never silently overwrites entries a
 * list dropped.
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
  const frontend = path.join(ROOT, manifest.id, 'frontend');
  const url = `app://elsewise/plugins/${manifest.id}/frontend`;
  return {
    ...plugin,
    themes: readJsonFolder(path.join(frontend, 'themes'), Theme).map((entry) =>
      'error' in entry ? entry : { id: entry.id, theme: entry.content },
    ),
    keymaps: readJsonFolder(path.join(frontend, 'keymaps'), Keymap).map((entry) =>
      'error' in entry ? entry : { id: entry.id, keymap: entry.content },
    ),
    systemIconThemes: readSystemIconThemes(path.join(frontend, 'system-icon-themes')),
    fileIconThemes: readFileIconThemes(path.join(frontend, 'file-icon-themes'), `${url}/file-icon-themes`),
    fileIcons: readFileIcons(path.join(frontend, 'file-icons'), `${url}/file-icons`),
    ...(manifest.frontend.main !== undefined && { url: `${url}/${manifest.frontend.main}` }),
  };
}
