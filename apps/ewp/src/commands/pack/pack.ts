import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { currentTarget, readJsonSync } from '@elsewise/core/node';
import { type DaemonTarget, Manifest } from '@elsewise/plugin';
import { create } from 'tar';
import * as z from 'zod';
import { CliError } from '../../error';
import {
  MAX_MANIFEST_SIZE,
  requireAcceptable,
  requirePart,
  requireReadme,
  requireSize,
  requireText,
} from './validation';

const PackageJson = z
  .object({
    elsewise: z.strictObject({ build: z.string().trim().min(1).optional() }).optional(),
    scripts: z.record(z.string(), z.string()).optional(),
  })
  .default({});

/**
 * The names of files an operating system adds to folders (e.g. `.DS_Store`).
 */
const SYSTEM_FILE = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

/**
 * A packed part of a plugin.
 */
export interface Bundle {
  /**
   * The path of the gzip-compressed tar.
   */
  file: string;

  /**
   * The size of `file` in bytes.
   */
  size: number;
}

/**
 * Builds the plugin in `folder` and packs it into `<folder>/dist/bundles`. Replaces an existing bundle if it exists.
 *
 * The files go through these folders:
 * - `folder`: the plugin's source.
 * - `built`: what the plugin's build makes, in `<folder>/dist`. A plugin without a build is packed from `folder`.
 * - `staging`: a temporary folder with a copy of the files for one bundle.
 * - `output`: the finished bundles, in `<folder>/dist/bundles`.
 *
 * @param folder The plugin's folder.
 * @param forced The platforms given with `--target`. When empty, a daemon part that lists `daemon.targets` is packed
 * for this machine, and any other is packed as universal.
 * @throws {CliError} The build failed, or the marketplace would refuse the plugin.
 */
export async function pack(folder: string, forced: DaemonTarget[] = []): Promise<Bundle[]> {
  const output = path.join(folder, 'dist', 'bundles');
  fs.rmSync(output, { recursive: true, force: true });

  requireReadme(path.join(folder, 'README.md'));
  const built = build(folder);
  const manifest = readManifest(path.join(built, 'manifest.json'));
  const targets = daemonTargets(manifest, forced);

  requirePart(path.join(built, 'frontend'), manifest.frontend.main);
  if (manifest.daemon) {
    requirePart(path.join(built, 'daemon'), manifest.daemon.main);
  }

  fs.mkdirSync(output, { recursive: true });
  try {
    const bundles = [await packPart(folder, built, 'frontend', path.join(output, 'frontend.tgz'))];
    // TODO: Pack the daemon part's dependencies into its bundle.
    for (const target of targets) {
      bundles.push(await packPart(folder, built, 'daemon', path.join(output, `daemon-${target}.tgz`)));
    }
    return bundles;
  } catch (error) {
    fs.rmSync(output, { recursive: true, force: true });
    throw error;
  }
}

function build(folder: string): string {
  const dist = path.join(folder, 'dist');
  const { elsewise, scripts } = readJson(path.join(folder, 'package.json'), PackageJson);
  const command = elsewise?.build ?? (scripts?.build && 'node --run build');
  if (!command) {
    return fs.existsSync(path.join(dist, 'manifest.json')) ? dist : folder;
  }
  log.step(`Building with \`${command}\``, { output: process.stderr });
  const { status } = spawnSync(command, { cwd: folder, shell: true, stdio: ['inherit', 2, 'inherit'] });
  if (status !== 0) {
    throw new CliError(`\`${command}\` failed.`);
  }
  return dist;
}

function readManifest(file: string): Manifest {
  requireText(file, MAX_MANIFEST_SIZE);
  const manifest = readJson(file, Manifest);
  if (manifest.description === undefined) {
    throw new CliError(`${file} has no description.`);
  }
  return manifest;
}

function daemonTargets({ daemon }: Manifest, forced: DaemonTarget[]): string[] {
  const supported: string[] | undefined = daemon?.targets;
  if (supported === undefined) {
    if (forced.length > 0) {
      throw new CliError('`--target` needs a daemon part that lists its platforms in `daemon.targets`.');
    }
    return daemon ? ['universal'] : [];
  }
  const targets = forced.length > 0 ? [...new Set(forced)] : [currentTarget()];
  const unsupported = targets.find((target) => !supported.includes(target));
  if (unsupported !== undefined) {
    throw new CliError(
      `The daemon part does not run on ${unsupported}. Pack a platform it runs on with \`--target\`: ${supported.join(', ')}.`,
    );
  }
  return targets;
}

function readJson<T>(file: string, schema: z.ZodType<T>): T {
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

async function packPart(folder: string, built: string, part: 'frontend' | 'daemon', file: string): Promise<Bundle> {
  const modules = path.join(built, 'daemon', 'node_modules');
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-pack-'));
  try {
    fs.copyFileSync(path.join(built, 'manifest.json'), path.join(staging, 'manifest.json'));
    if (part === 'frontend') {
      fs.copyFileSync(path.join(folder, 'README.md'), path.join(staging, 'README.md'));
    }
    fs.cpSync(path.join(built, part), path.join(staging, part), {
      recursive: true,
      filter: (source) => !SYSTEM_FILE.test(path.basename(source)) && source !== modules,
    });
    requireAcceptable(staging, path.basename(file));
    await create({ cwd: staging, file, gzip: true, portable: true, strict: true }, fs.readdirSync(staging));
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }

  await requireSize(file);
  return { file, size: fs.statSync(file).size };
}
