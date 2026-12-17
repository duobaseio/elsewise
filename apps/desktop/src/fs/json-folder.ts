import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';

/**
 * A theme, keymap or icon theme's id (e.g. `dusk`).
 */
export const JsonFileId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);

/**
 * Returns each `<id>.json` in `folder`, sorted by id, with its content that `schema` parses or with why it could not
 * be read.
 *
 * Ignores anything but files, and `folder` when it does not exist or cannot be read.
 */
export function readJsonFolder<T>(
  folder: string,
  schema: z.ZodType<T>,
): ({ id: string; content: T } | { id: string; error: string })[] {
  return list(folder, (file, stats) => file.endsWith('.json') && stats.isFile()).map((file) => {
    const id = file.slice(0, -'.json'.length);
    const location = path.join(folder, file);
    if (!JsonFileId.safeParse(id).success) {
      return { id, error: `${location} has an invalid id` };
    }

    return { id, ...readJsonFile(location, schema) };
  });
}

/**
 * Returns each `<id>/theme.json` in `folder`, sorted by id, with its content that `schema` parses or with why it could
 * not be read.
 *
 * Ignores anything but folders, and `folder` when it does not exist or cannot be read.
 */
export function readThemeFolders<T>(
  folder: string,
  schema: z.ZodType<T>,
): ({ id: string; content: T } | { id: string; error: string })[] {
  return list(folder, (_, stats) => stats.isDirectory()).map((id) => {
    if (!JsonFileId.safeParse(id).success) {
      return { id, error: `${path.join(folder, id)} has an invalid id` };
    }

    return { id, ...readJsonFile(path.join(folder, id, 'theme.json'), schema) };
  });
}

function list(folder: string, keep: (name: string, stats: fs.Stats) => boolean): string[] {
  try {
    return fs
      .readdirSync(folder)
      .filter((name) => {
        const stats = fs.statSync(path.join(folder, name), { throwIfNoEntry: false });
        return stats !== undefined && keep(name, stats);
      })
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`${folder}: unreadable, skipping it`, error);
    }
    return [];
  }
}

/**
 * Returns the JSON file's content that `schema` parses, or why it could not be read.
 */
export function readJsonFile<T>(location: string, schema: z.ZodType<T>): { content: T } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(location, 'utf8'));
  } catch (error) {
    return {
      error:
        error instanceof SyntaxError
          ? `${location} is not JSON: ${error.message}`
          : `failed to read ${location}: ${(error as Error).message}`,
    };
  }

  const content = schema.safeParse(parsed);
  if (!content.success) {
    return { error: `${location} is malformed:\n${z.prettifyError(content.error)}` };
  }

  return { content: content.data };
}
