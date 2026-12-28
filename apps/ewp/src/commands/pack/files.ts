import fs from 'node:fs';
import path from 'node:path';
import { readJsonSync } from '@elsewise/core/node';
import * as z from 'zod';
import { CliError } from '../../error';

export const MiB = 1024 * 1024;

/**
 * Returns every file and folder under `folder`, without following links.
 */
export function entriesOf(folder: string): fs.Dirent[] {
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? [entry, ...entriesOf(path.join(folder, entry.name))] : entry));
}

/**
 * Returns the JSON in `file` after checking it against `schema`. A missing file is read as `undefined`.
 */
export function readJson<T>(file: string, schema: z.ZodType<T>): T {
  let json: unknown;
  try {
    json = readJsonSync(file);
  } catch (error) {
    throw new CliError(`Cannot read ${file}: ${(error as Error).message}`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new CliError(`${file} is malformed:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/**
 * Formats a size in bytes for display (e.g. `1.5 MiB`).
 */
export function formatSize(size: number): string {
  return size < MiB ? `${(size / 1024).toFixed(1)} KiB` : `${(size / MiB).toFixed(1)} MiB`;
}
