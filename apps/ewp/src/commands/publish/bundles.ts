import fs from 'node:fs';
import path from 'node:path';
import { Manifest } from '@elsewise/plugin';
import { entries } from 'tar';
import { CliError } from '../../error';
import type { Bundle, BundleTarget, PackedPlugin } from '../pack/pack';
import { requireExists } from '../pack/validation';

/**
 * Reads the plugin that `ewp pack` packed into the bundles in the given `folder`.
 */
export async function readBundles(folder: string): Promise<PackedPlugin> {
  const frontend = path.join(folder, 'frontend.tgz');
  const text = await manifestText(frontend);
  const manifest = parseManifest(frontend, text);

  const targets: BundleTarget[] = manifest.daemon ? (manifest.daemon.targets ?? ['universal']) : [];
  const daemons: PackedPlugin['daemons'] = [];
  for (const target of targets) {
    const file = path.join(folder, `daemon-${target}.tgz`);
    if ((await manifestText(file)) !== text) {
      throw new CliError(`${file} and ${frontend} have different manifests. Pack them from the same source.`);
    }
    daemons.push({ ...bundle(file), target });
  }
  return { manifest, frontend: bundle(frontend), daemons };
}

async function manifestText(file: string): Promise<string> {
  requireExists(file);
  let text: string | undefined;
  try {
    for await (const entry of entries(fs.createReadStream(file), { strict: true })) {
      if (entry.path === 'manifest.json') {
        text = await entry.text();
      }
    }
  } catch (error) {
    throw new CliError(`Cannot read ${file}: ${(error as Error).message}`);
  }
  if (text === undefined) {
    throw new CliError(`${file} has no manifest.json.`);
  }
  return text;
}

function parseManifest(file: string, text: string): Manifest {
  try {
    return Manifest.parse(JSON.parse(text));
  } catch {
    throw new CliError(`The manifest.json in ${file} is malformed.`);
  }
}

function bundle(file: string): Bundle {
  return { file, size: fs.statSync(file).size };
}
