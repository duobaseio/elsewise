import fs from 'node:fs';
import path from 'node:path';
import { frontendConfigDir, frontendDataDir, loadSettings, writeJsonSync } from '@elsewise/core/node';
import {
  DEFAULT_FRONTEND_SETTINGS,
  FrontendSettings,
  Keymap,
  PluginId,
  Theme,
  UserProjectSettings,
} from '@elsewise/frontend-plugin';
import { BrowserWindow, ipcMain } from 'electron';
import * as z from 'zod';
import { JsonFileId, readJsonFolder } from '../fs/json-folder';

const Segment = z.string().regex(/^[\w-]+$/);
const ProjectId = z.object({ daemon: Segment, project: Segment });

/**
 * Handles the renderer's settings channels:
 * - `settings:load` and `settings:save` read and replace `<frontend config folder>/settings.json`.
 * - `settings:load-user-project`, `settings:save-user-project` and `settings:delete-user-project` read, replace and delete
 *   `<frontend config folder>/projects/<daemon>/<project>.json`.
 * - `settings:load-plugin` and `settings:save-plugin` read and replace
 *   `<frontend data folder>/plugins/<id>/settings.json`.
 * - `settings:load-user-themes`, `settings:save-user-theme` and `settings:delete-user-theme` read, replace and delete
 *   the user's themes in `<frontend config folder>/themes`.
 * - `settings:load-user-keymaps`, `settings:save-user-keymap` and `settings:delete-user-keymap` do the same for the
 *   user's keymaps in `<frontend config folder>/keymaps`.
 */
export function handleSettings(): void {
  ipcMain.handle('settings:load', () =>
    loadSettings(path.join(frontendConfigDir(), 'settings.json'), FrontendSettings, DEFAULT_FRONTEND_SETTINGS),
  );
  ipcMain.handle('settings:save', (_event, value: unknown) => {
    writeJsonSync(path.join(frontendConfigDir(), 'settings.json'), FrontendSettings.parse(value));
  });
  ipcMain.handle('settings:load-user-project', (_event, project: unknown) =>
    loadSettings(userProjectFile(project), UserProjectSettings, {}),
  );
  ipcMain.handle('settings:save-user-project', (_event, project: unknown, value: unknown) => {
    writeJsonSync(userProjectFile(project), UserProjectSettings.parse(value));
  });
  ipcMain.handle('settings:delete-user-project', (_event, project: unknown) => {
    fs.rmSync(userProjectFile(project), { force: true });
  });
  ipcMain.handle('settings:load-plugin', (_event, plugin: unknown) => {
    try {
      return JSON.parse(fs.readFileSync(pluginFile(plugin), 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined;
      }
      throw error;
    }
  });
  ipcMain.handle('settings:save-plugin', (_event, plugin: unknown, value: unknown) => {
    const file = pluginFile(plugin);
    if (JSON.stringify(value) === undefined) {
      throw new Error(`settings: plugin ${plugin} saved a value that is not JSON`);
    }

    writeJsonSync(file, value);
  });
  ipcMain.handle('settings:load-user-themes', () =>
    readJsonFolder(path.join(frontendConfigDir(), 'themes'), Theme).map((entry) =>
      'error' in entry ? entry : { id: entry.id, theme: entry.content },
    ),
  );
  ipcMain.handle('settings:save-user-theme', (_event, id: unknown, theme: unknown) => {
    writeJsonSync(userFile('themes', id), Theme.parse(theme));
  });
  ipcMain.handle('settings:delete-user-theme', (_event, id: unknown) => {
    fs.rmSync(userFile('themes', id), { force: true });
  });
  ipcMain.handle('settings:load-user-keymaps', () =>
    readJsonFolder(path.join(frontendConfigDir(), 'keymaps'), Keymap).map((entry) =>
      'error' in entry ? entry : { id: entry.id, keymap: entry.content },
    ),
  );
  ipcMain.handle('settings:save-user-keymap', (_event, id: unknown, keymap: unknown) => {
    writeJsonSync(userFile('keymaps', id), Keymap.parse(keymap));
  });
  ipcMain.handle('settings:delete-user-keymap', (_event, id: unknown) => {
    fs.rmSync(userFile('keymaps', id), { force: true });
  });
}

function userProjectFile(project: unknown): string {
  const id = ProjectId.safeParse(project);
  if (!id.success) {
    throw new Error(`settings: invalid project id ${JSON.stringify(project)}`);
  }

  return path.join(frontendConfigDir(), 'projects', id.data.daemon, `${id.data.project}.json`);
}

function pluginFile(plugin: unknown): string {
  const id = PluginId.safeParse(plugin);
  if (!id.success) {
    throw new Error(`settings: invalid plugin id ${JSON.stringify(plugin)}`);
  }

  return path.join(frontendDataDir(), 'plugins', id.data, 'settings.json');
}

function userFile(folder: 'themes' | 'keymaps', id: unknown): string {
  const parsed = JsonFileId.safeParse(id);
  if (!parsed.success) {
    throw new Error(`settings: invalid ${folder === 'themes' ? 'theme' : 'keymap'} id ${JSON.stringify(id)}`);
  }

  return path.join(frontendConfigDir(), folder, `${parsed.data}.json`);
}

export function watchUserThemesAndKeymaps(): () => void {
  fs.mkdirSync(path.join(frontendConfigDir(), 'themes'), { recursive: true });
  fs.mkdirSync(path.join(frontendConfigDir(), 'keymaps'), { recursive: true });

  const timers = new Map<'themes' | 'keymaps', ReturnType<typeof setTimeout>>();
  const watcher = fs.watch(frontendConfigDir(), { recursive: true }, (_, file) => {
    const folder = file === null ? undefined : path.dirname(file);
    if ((folder !== 'themes' && folder !== 'keymaps') || path.extname(file ?? '') !== '.json') {
      return;
    }

    clearTimeout(timers.get(folder));
    timers.set(
      folder,
      setTimeout(() => {
        timers.delete(folder);
        for (const window of BrowserWindow.getAllWindows()) {
          window.webContents.send('settings:changed', folder);
        }
      }, 100),
    );
  });

  return () => {
    watcher.close();
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
  };
}
