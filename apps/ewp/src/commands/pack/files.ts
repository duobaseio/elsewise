import fs from 'node:fs';
import path from 'node:path';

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
 * Formats a size in bytes for display (e.g. `1.5 MiB`).
 */
export function formatSize(size: number): string {
  return size < MiB ? `${(size / 1024).toFixed(1)} KiB` : `${(size / MiB).toFixed(1)} MiB`;
}
