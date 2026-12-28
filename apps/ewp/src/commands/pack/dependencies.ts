import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '@clack/prompts';
import { currentTarget } from '@elsewise/core/node';
import { execaSync } from 'execa';
import { satisfies } from 'semver';
import * as z from 'zod';
import { CliError } from '../../error';
import { run } from '../../run';
import { readJson } from './files';

const Dependencies = z.record(z.string(), z.string()).default({});

const PackageJson = z.object({ dependencies: Dependencies, optionalDependencies: Dependencies }).prefault({});

const ModulesState = z.object({ pendingBuilds: z.array(z.string()), skipped: z.array(z.string()) });

/**
 * Installs the daemon part's `dependencies` for `target` into `<staging>/node_modules`, with the versions in the
 * plugin's `pnpm-lock.yaml`.
 *
 * @param folder The plugin's folder.
 * @param target The platform to install for. `universal` installs for this machine.
 * @param staging The folder with the daemon part's files.
 */
export function installDependencies(folder: string, target: string, staging: string): void {
  const daemon = path.join(folder, 'daemon');
  const source = fs.existsSync(path.join(daemon, 'package.json')) ? daemon : folder;
  const { dependencies, optionalDependencies } = readJson(path.join(source, 'package.json'), PackageJson);
  if (Object.keys({ ...dependencies, ...optionalDependencies }).length === 0) {
    return;
  }

  requirePnpm(source);
  const platform = target === 'universal' ? currentTarget() : target;
  const scripts = platform === currentTarget() ? [] : ['--ignore-scripts'];
  const deployed = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-dependencies-'));
  log.step(`Installing the daemon part's dependencies for ${platform}`, { output: process.stderr });
  try {
    run('pnpm', ['install', '--frozen-lockfile', '--lockfile-only'], { cwd: source });
    run(
      'pnpm',
      [
        '--filter=.',
        'deploy',
        deployed,
        '--prod',
        '--node-linker=hoisted',
        '--config.packageImportMethod=copy',
        `--config.supportedArchitectures=["${platform}"]`,
        ...scripts,
      ],
      { cwd: source },
    );

    const modules = path.join(deployed, 'node_modules');
    const { pendingBuilds, skipped } = readJson(path.join(modules, '.modules.yaml'), ModulesState);
    if (target === 'universal' && skipped.length > 0) {
      throw new CliError(
        `The daemon part's dependencies differ between platforms (e.g. ${skipped[0]}). List the platforms it runs on in \`daemon.targets\`.`,
      );
    }
    if (pendingBuilds.length > 0) {
      log.warn(
        `The install scripts of these packages did not run: ${pendingBuilds.join(', ')}. If a script is required, please pack on ${platform} instead.`,
        { output: process.stderr },
      );
    }
    fs.cpSync(modules, path.join(staging, 'node_modules'), { recursive: true, filter: (file) => !isPnpmFile(file) });
  } finally {
    fs.rmSync(deployed, { recursive: true, force: true });
  }
}

function requirePnpm(folder: string): void {
  const { stdout } = execaSync('pnpm', ['--version'], { cwd: folder, reject: false });
  if (!satisfies(stdout, '>=12.8.0')) {
    throw new CliError(
      "Packing the daemon part's `dependencies` needs pnpm 12.8 or newer. Install pnpm globally or include it as a `devDependencies`.",
    );
  }
}

function isPnpmFile(file: string): boolean {
  return path.basename(path.dirname(file)) === 'node_modules' && path.basename(file).startsWith('.');
}
