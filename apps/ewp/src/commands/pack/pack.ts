import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { currentTarget } from '@elsewise/core/node';
import { type DaemonTarget, Manifest } from '@elsewise/plugin';
import { create } from 'tar';
import * as z from 'zod';
import { CliError } from '../../error';
import { run } from '../../run';
import { installDependencies } from './dependencies';
import { readJson } from './files';
import {
  MAX_MANIFEST_SIZE,
  requireAcceptable,
  requirePart,
  requirePlugin,
  requireReadme,
  requireSize,
  requireText,
  requireUniversal,
} from './validation';

const PackageJson = z.object({
  elsewise: z.strictObject({ build: z.string().trim().min(1).optional() }).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
});

/**
 * The names of files an operating system adds to folders (e.g. `.DS_Store`).
 */
const SYSTEM_FILE = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

/**
 * What a daemon part's bundle runs on.
 */
export type BundleTarget = DaemonTarget | 'universal';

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
 * A packed plugin.
 */
export interface PackedPlugin {
  manifest: Manifest;
  frontend: Bundle;

  /**
   * The daemon part's bundles. Empty for a plugin without a daemon part.
   */
  daemons: (Bundle & { target: BundleTarget })[];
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
export async function pack(folder: string, forced: DaemonTarget[] = []): Promise<PackedPlugin> {
  requirePlugin(folder);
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
    const frontend = await packPart(folder, built, path.join(output, 'frontend.tgz'));
    const daemons: PackedPlugin['daemons'] = [];
    for (const target of targets) {
      const bundle = await packPart(folder, built, path.join(output, `daemon-${target}.tgz`), target);
      daemons.push({ ...bundle, target });
    }
    return { manifest, frontend, daemons };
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
  run(command, [], { cwd: folder, shell: true });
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

function daemonTargets({ daemon }: Manifest, forced: DaemonTarget[]): BundleTarget[] {
  const supported = daemon?.targets;
  if (supported === undefined) {
    if (forced.length > 0) {
      throw new CliError('`--target` needs a daemon part that lists its platforms in `daemon.targets`.');
    }
    return daemon ? ['universal'] : [];
  }
  const requested: string[] = forced.length > 0 ? forced : [currentTarget()];
  const unsupported = requested.find((target) => !supported.some((platform) => platform === target));
  if (unsupported !== undefined) {
    throw new CliError(
      `The daemon part does not run on ${unsupported}. Pack a platform it runs on with \`--target\`: ${supported.join(', ')}.`,
    );
  }
  return supported.filter((target) => requested.includes(target));
}

async function packPart(folder: string, built: string, file: string, target?: BundleTarget): Promise<Bundle> {
  const part = target === undefined ? 'frontend' : 'daemon';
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
    if (target !== undefined) {
      installDependencies(folder, target, path.join(staging, part));
    }
    if (target === 'universal') {
      requireUniversal(staging, path.basename(file));
    }
    requireAcceptable(staging, path.basename(file));
    await create({ cwd: staging, file, gzip: true, portable: true, strict: true }, fs.readdirSync(staging));
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }

  await requireSize(file);
  return { file, size: fs.statSync(file).size };
}
