import fs from 'node:fs';
import path from 'node:path';
import type { LoadedFileIcon, LoadedFileIcons, LoadedFileIconTheme, LoadedSystemIconTheme } from '@elsewise/bridge';
import { type FileIcon, FileIcons, FileIconTheme, type IconPath, SystemIconTheme } from '@elsewise/frontend-plugin';
import { readJsonFile, readThemeFolders } from '../fs/json-folder';

/**
 * Returns the system icon theme in each of `folder`'s folders, sorted by id, or why it could not be read.
 */
export function readSystemIconThemes(
  folder: string,
): ({ id: string; theme: LoadedSystemIconTheme } | { id: string; error: string })[] {
  return readThemeFolders(folder, SystemIconTheme).map((entry) => {
    if ('error' in entry) {
      return entry;
    }

    const icons: LoadedSystemIconTheme['icons'] = {};
    for (const [name, icon] of Object.entries(entry.content.icons)) {
      const location = path.join(folder, entry.id, icon);
      try {
        const svg = fs.readFileSync(location, 'utf8');
        icons[name as keyof typeof icons] = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      } catch (error) {
        console.error(`${location}: unreadable, skipping it`, error);
      }
    }
    return { id: entry.id, theme: { name: entry.content.name, icons } };
  });
}

/**
 * Returns the file icon theme in each of `folder`'s folders, sorted by id, or why it could not be read.
 */
export function readFileIconThemes(
  folder: string,
  url: string,
  { versioned = false }: { versioned?: boolean } = {},
): ({ id: string; theme: LoadedFileIconTheme } | { id: string; error: string })[] {
  return readThemeFolders(folder, FileIconTheme).map((entry) => {
    if ('error' in entry) {
      return entry;
    }

    const { id, content } = entry;
    const load = (icon: FileIcon) => loadFileIcon(icon, path.join(folder, id), `${url}/${id}`, versioned);
    return {
      id,
      theme: {
        name: content.name,
        ...(content.names && { names: mapValues(content.names, load) }),
        ...(content.extensions && { extensions: mapValues(content.extensions, load) }),
        generic: load(content.generic),
        ...(content.folder && { folder: load(content.folder) }),
        ...(content.folderOpen && { folderOpen: load(content.folderOpen) }),
      },
    };
  });
}

/**
 * Returns the file icons in `folder`'s `icons.json`, none if it does not exist, or why it could not be read.
 */
export function readFileIcons(folder: string, url: string): { icons: LoadedFileIcons } | { error: string } {
  const location = path.join(folder, 'icons.json');
  if (!fs.existsSync(location)) {
    return { icons: {} };
  }

  const file = readJsonFile(location, FileIcons);
  if ('error' in file) {
    return file;
  }

  const { names, extensions } = file.content;
  const load = (icon: FileIcon) => loadFileIcon(icon, folder, url, false);
  return {
    icons: {
      ...(names && { names: mapValues(names, load) }),
      ...(extensions && { extensions: mapValues(extensions, load) }),
    },
  };
}

function loadFileIcon(icon: FileIcon, folder: string, url: string, versioned: boolean): LoadedFileIcon {
  const load = (icon: IconPath) => {
    const loaded = `${url}/${path.posix.normalize(icon).split('/').map(encodeURIComponent).join('/')}`;
    if (!versioned) {
      return loaded;
    }

    try {
      return `${loaded}?v=${fs.statSync(path.join(folder, icon)).mtimeMs}`;
    } catch {
      return loaded;
    }
  };
  return typeof icon === 'string' ? load(icon) : { light: load(icon.light), dark: load(icon.dark) };
}

function mapValues<T, R>(record: Record<string, T>, map: (value: T) => R): Record<string, R> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, map(value)]));
}
