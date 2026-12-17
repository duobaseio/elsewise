import fs from 'node:fs';
import path from 'node:path';
import { frontendConfigDir, loadSettings, readJsonSync, writeJsonSync } from '@elsewise/core/node';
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
import { readFileIconThemes, readSystemIconThemes } from './icons';

const Segment = z.string().regex(/^[\w-]+$/);
const ProjectId = z.object({ daemon: Segment, project: Segment });

const WATCHED = ['themes', 'keymaps', 'system-icon-themes', 'file-icon-themes'] as const;

/**
 * Handles the renderer's settings channels.
 */
export function handleSettings(): void {
  ipcMain.handle('settings:frontend', () =>
    loadSettings(path.join(frontendConfigDir(), 'settings.json'), FrontendSettings, DEFAULT_FRONTEND_SETTINGS),
  );
  ipcMain.handle('settings:set-frontend', (_event, value: unknown) => {
    writeJsonSync(path.join(frontendConfigDir(), 'settings.json'), FrontendSettings.parse(value));
  });

  ipcMain.handle('settings:user-project', (_event, project: unknown) =>
    loadSettings(path.join(projectConfigFolder(project), 'settings.json'), UserProjectSettings, {}),
  );
  ipcMain.handle('settings:set-user-project', (_event, project: unknown, value: unknown) => {
    writeJsonSync(path.join(projectConfigFolder(project), 'settings.json'), UserProjectSettings.parse(value));
  });
  ipcMain.handle('settings:delete-user-project', (_event, project: unknown) => {
    fs.rmSync(projectConfigFolder(project), { recursive: true, force: true });
  });

  ipcMain.handle('settings:plugin-frontend', (_event, plugin: unknown) =>
    readJsonSync(pluginSettingsFile(frontendConfigDir(), plugin)),
  );
  ipcMain.handle('settings:set-plugin-frontend', (_event, plugin: unknown, value: unknown) => {
    writeJsonSync(pluginSettingsFile(frontendConfigDir(), plugin), value);
  });

  ipcMain.handle('settings:plugin-user-project', (_event, plugin: unknown, project: unknown) =>
    readJsonSync(pluginSettingsFile(projectConfigFolder(project), plugin)),
  );
  ipcMain.handle('settings:set-plugin-user-project', (_event, plugin: unknown, project: unknown, value: unknown) => {
    writeJsonSync(pluginSettingsFile(projectConfigFolder(project), plugin), value);
  });

  ipcMain.handle('settings:user-themes', () =>
    readJsonFolder(path.join(frontendConfigDir(), 'themes'), Theme).map((entry) =>
      'error' in entry ? entry : { id: entry.id, theme: entry.content },
    ),
  );
  ipcMain.handle('settings:set-user-theme', (_event, id: unknown, theme: unknown) => {
    writeJsonSync(userFile('themes', id), Theme.parse(theme));
  });
  ipcMain.handle('settings:delete-user-theme', (_event, id: unknown) => {
    fs.rmSync(userFile('themes', id), { force: true });
  });
  ipcMain.handle('settings:user-keymaps', () =>
    readJsonFolder(path.join(frontendConfigDir(), 'keymaps'), Keymap).map((entry) =>
      'error' in entry ? entry : { id: entry.id, keymap: entry.content },
    ),
  );

  ipcMain.handle('settings:set-user-keymap', (_event, id: unknown, keymap: unknown) => {
    writeJsonSync(userFile('keymaps', id), Keymap.parse(keymap));
  });
  ipcMain.handle('settings:delete-user-keymap', (_event, id: unknown) => {
    fs.rmSync(userFile('keymaps', id), { force: true });
  });

  ipcMain.handle('settings:user-system-icon-themes', () =>
    readSystemIconThemes(path.join(frontendConfigDir(), 'system-icon-themes')),
  );
  ipcMain.handle('settings:user-file-icon-themes', () =>
    readFileIconThemes(path.join(frontendConfigDir(), 'file-icon-themes'), 'app://elsewise/file-icon-themes', {
      versioned: true,
    }),
  );
}

function projectConfigFolder(project: unknown): string {
  const id = ProjectId.safeParse(project);
  if (!id.success) {
    throw new Error(`settings: invalid project id ${JSON.stringify(project)}`);
  }

  return path.join(frontendConfigDir(), 'projects', id.data.daemon, id.data.project);
}

function pluginSettingsFile(root: string, plugin: unknown): string {
  const id = PluginId.safeParse(plugin);
  if (!id.success) {
    throw new Error(`settings: invalid plugin id ${JSON.stringify(plugin)}`);
  }

  return path.join(root, 'plugins', id.data, 'settings.json');
}

function userFile(folder: 'themes' | 'keymaps', id: unknown): string {
  const parsed = JsonFileId.safeParse(id);
  if (!parsed.success) {
    throw new Error(`settings: invalid ${folder === 'themes' ? 'theme' : 'keymap'} id ${JSON.stringify(id)}`);
  }

  return path.join(frontendConfigDir(), folder, `${parsed.data}.json`);
}

export function watchUserFiles(): () => void {
  for (const folder of WATCHED) {
    fs.mkdirSync(path.join(frontendConfigDir(), folder), { recursive: true });
  }

  const timers = new Map<(typeof WATCHED)[number], ReturnType<typeof setTimeout>>();
  const watcher = fs.watch(frontendConfigDir(), { recursive: true }, (_, file) => {
    const folder = WATCHED.find((folder) => folder === file?.split(path.sep)[0]);
    if (file === null || folder === undefined) {
      return;
    }

    const json = path.dirname(file) === folder && path.extname(file) === '.json';
    if ((folder === 'themes' || folder === 'keymaps') && !json) {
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
