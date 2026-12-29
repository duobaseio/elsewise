import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { createGunzip } from 'node:zlib';
import { CliError } from '../../error';
import { entriesOf, formatSize, MiB } from './files';

/**
 * The most bytes the marketplace accepts in a bundle.
 */
const MAX_SIZE = 100 * MiB;

/**
 * The most bytes the marketplace accepts in an unpacked bundle, including the tar headers.
 */
const MAX_UNPACKED_SIZE = 250 * MiB;

/**
 * The most bytes the marketplace accepts in a `manifest.json`.
 */
export const MAX_MANIFEST_SIZE = MiB / 4;

/**
 * The most bytes the marketplace accepts in a `README.md`.
 */
const MAX_README_SIZE = MiB;

/**
 * The most files and folders the marketplace accepts in a bundle.
 */
const MAX_ENTRIES = 10_000;

/**
 * The names of files that may hold secrets (e.g. `.env.local`).
 */
const SECRET_FILE = /^\.(npmrc|netrc|envrc|env(\.(?!example$).+)?)$/i;

/**
 * Throws an error unless `folder` has a plugin.
 */
export function requirePlugin(folder: string): void {
  const missing = ['package.json', 'manifest.json'].find((file) => !fs.existsSync(path.join(folder, file)));
  if (missing !== undefined) {
    throw new CliError(
      `There is no plugin in ${path.resolve(folder)}: it has no ${missing}. Run this in a plugin's folder, or give the folder's path.`,
    );
  }
}

/**
 * Throws an error unless `file` is a README the marketplace accepts.
 */
export function requireReadme(file: string): void {
  requireText(file, MAX_README_SIZE);
  if (!fs.readFileSync(file, 'utf8').trim()) {
    throw new CliError(`${file} is blank. The marketplace needs one with text.`);
  }
}

/**
 * Throws an error unless `file` is UTF-8 of at most `max` bytes.
 */
export function requireText(file: string, max: number): void {
  requireExists(file);
  const content = fs.readFileSync(file);
  requireAtMost(`${file} is`, content.length, max);
  if (!isUtf8(content)) {
    throw new CliError(`${file} is not UTF-8.`);
  }
}

/**
 * Throws an error unless the plugin's part in `folder` exists and has the file `main`.
 */
export function requirePart(folder: string, main: string | undefined): void {
  requireExists(folder);
  if (main === undefined) {
    return;
  }
  const file = path.join(folder, main);
  if (!entriesOf(folder).some((entry) => !entry.isDirectory() && path.join(entry.parentPath, entry.name) === file)) {
    throw new CliError(`${folder} has no file ${main}.`);
  }
}

/**
 * Throws an error if the bundle has anything the marketplace refuses, or a file that may hold secrets.
 *
 * @param staging The folder with the bundle's files.
 * @param name The bundle's file name for error output.
 */
export function requireAcceptable(staging: string, name: string): void {
  const entries = entriesOf(staging);
  if (entries.length > MAX_ENTRIES) {
    throw new CliError(
      `${name} has ${entries.length} files and folders. The marketplace accepts at most ${MAX_ENTRIES}.`,
    );
  }

  const paths = new Map<string, string>();
  for (const entry of entries) {
    const relative = path.relative(staging, path.join(entry.parentPath, entry.name));
    if (!entry.isFile() && !entry.isDirectory()) {
      throw new CliError(`${relative} is a link or a special file. The marketplace accepts only files and folders.`);
    }
    if (SECRET_FILE.test(entry.name)) {
      throw new CliError(
        `${name} would hold ${relative}, which may have secrets that anyone could read once published.`,
      );
    }
    const folded = relative.normalize('NFD').toLowerCase();
    const existing = paths.get(folded);
    if (existing !== undefined) {
      throw new CliError(
        `${name} would hold ${existing} and ${relative}, which are the same path on some file systems.`,
      );
    }
    paths.set(folded, relative);
  }
}

/**
 * Throws an error if the bundle has native code.
 */
export function requireUniversal(staging: string, name: string): void {
  const native = entriesOf(staging).find((entry) => entry.name.endsWith('.node'));
  if (native !== undefined) {
    const relative = path.relative(staging, path.join(native.parentPath, native.name));
    throw new CliError(
      `${name} would hold ${relative}, which only runs on some platforms. List the ones it runs on in \`daemon.targets\`.`,
    );
  }
}

/**
 * Throws an error unless the bundle at `file` is within the packed and unpacked marketplace's sizes.
 */
export async function requireSize(file: string): Promise<void> {
  const name = path.basename(file);
  requireAtMost(`${name} is`, fs.statSync(file).size, MAX_SIZE);
  requireAtMost(`${name} unpacks to`, await unpackedSize(file), MAX_UNPACKED_SIZE);
}

/**
 * Throws an error unless there is a file or folder at `location`.
 */
export function requireExists(location: string): void {
  if (!fs.existsSync(location)) {
    throw new CliError(`${location} does not exist.`);
  }
}

function requireAtMost(subject: string, size: number, max: number): void {
  if (size > max) {
    throw new CliError(`${subject} ${formatSize(size)}. The marketplace accepts at most ${formatSize(max)}.`);
  }
}

async function unpackedSize(file: string): Promise<number> {
  let size = 0;
  for await (const chunk of fs.createReadStream(file).pipe(createGunzip())) {
    size += chunk.length;
  }
  return size;
}
