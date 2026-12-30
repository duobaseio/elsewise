import fs from 'node:fs';
import path from 'node:path';
import { Manifest, PluginId } from '@elsewise/plugin';
import * as z from 'zod';
import { type InstalledPlugin, type InvalidPlugin, PluginEntry } from '../plugins/plugin';

/**
 * Returns the plugins in `folder`, enabled as `pluginsManifest` says.
 *
 * A plugin's folder is `<folder>/<id>` (e.g. `plugin/installed/@elsewise/git`). Any other folder directly in `folder`
 * is reported as an invalid plugin.
 *
 * Disables every plugin if `pluginsManifest` does not exist. Throws an error if it is malformed.
 */
export function readPluginsSync(folder: string, pluginsManifest: string): (InstalledPlugin | InvalidPlugin)[];

/**
 * Returns the plugin with `id` in `folder`, or `undefined` if it is not installed.
 *
 * Throws an error if `id` is not a plugin id.
 */
export function readPluginsSync(
  folder: string,
  pluginsManifest: string,
  id: unknown,
): InstalledPlugin | InvalidPlugin | undefined;

export function readPluginsSync(
  folder: string,
  pluginsManifest: string,
  id?: unknown,
): (InstalledPlugin | InvalidPlugin)[] | InstalledPlugin | InvalidPlugin | undefined {
  // No `plugin/manifest.json` means no entries, so every plugin is disabled.
  let entries: PluginEntry[] = [];
  try {
    entries = parsePluginEntries(JSON.parse(fs.readFileSync(pluginsManifest, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
  const enabled = new Set(entries.filter((entry) => entry.enabled).map((entry) => entry.id));

  if (id !== undefined) {
    const parsed = PluginId.safeParse(id);
    if (!parsed.success) {
      throw new Error(`plugins: ${id} is not a plugin id`);
    }

    return isFolder(path.join(folder, parsed.data)) ? read(folder, parsed.data, enabled.has(parsed.data)) : undefined;
  }

  let scopes: string[];
  try {
    scopes = fs.readdirSync(folder).filter((scope) => isFolder(path.join(folder, scope)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const plugins: (InstalledPlugin | InvalidPlugin)[] = [];
  for (const scope of scopes.sort()) {
    if (!scope.startsWith('@')) {
      plugins.push({
        id: scope,
        enabled: false,
        error: `${path.join(folder, scope)} is not in a scope folder such as @elsewise`,
      });
      continue;
    }

    let names: string[];
    try {
      names = fs.readdirSync(path.join(folder, scope));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        plugins.push({
          id: scope,
          enabled: false,
          error: `failed to read ${path.join(folder, scope)}: ${(error as Error).message}`,
        });
      }
      continue;
    }

    for (const name of names.sort()) {
      if (isFolder(path.join(folder, scope, name))) {
        plugins.push(read(folder, `${scope}/${name}`, enabled.has(`${scope}/${name}`)));
      }
    }
  }

  return plugins;
}

/**
 * Returns `entries` without unknown properties.
 *
 * Throws an error if it is not a list of entries, or if two share an id.
 */
export function parsePluginEntries(entries: unknown): PluginEntry[] {
  if (!Array.isArray(entries)) {
    throw new Error('plugins: not an array');
  }

  const ids = new Set<string>();
  return entries.map((entry, index) => {
    const parsed = PluginEntry.safeParse(entry);
    if (!parsed.success) {
      throw new Error(`plugins: entry ${index} is malformed`);
    }
    if (ids.has(parsed.data.id)) {
      throw new Error(`plugins: two plugins share the id ${parsed.data.id}`);
    }

    ids.add(parsed.data.id);
    return parsed.data;
  });
}

function isFolder(target: string): boolean {
  return fs.statSync(target, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function read(folder: string, id: string, enabled: boolean): InstalledPlugin | InvalidPlugin {
  const file = path.join(folder, id, 'manifest.json');
  let json: string;
  try {
    json = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { id, enabled, error: `${file} does not exist` };
    }
    return { id, enabled, error: `failed to read ${file}: ${(error as Error).message}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    return { id, enabled, error: `${file} is not JSON: ${(error as Error).message}` };
  }

  const manifest = Manifest.safeParse(parsed);
  if (!manifest.success) {
    return { id, enabled, error: `${file} is malformed:\n${z.prettifyError(manifest.error)}` };
  }

  if (manifest.data.id !== id) {
    return { id, enabled, error: `${file} declares the id ${manifest.data.id}, not its folder's ${id}` };
  }

  return { manifest: manifest.data, enabled };
}
