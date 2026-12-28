import fs from 'node:fs';
import path from 'node:path';
import { log } from '@clack/prompts';
import type { DaemonTarget, Manifest } from '@elsewise/plugin';
import {
  marketplacePluginVersionControllerCreateUploadV1,
  marketplacePluginVersionControllerPublishV1,
  type StorageSignedUploadDto,
} from '@elsewise/service';
import * as z from 'zod';
import { currentKey, signInError } from '../../credentials';
import { env } from '../../env';
import { CliError } from '../../error';
import { formatSize } from '../pack/files';
import { type Bundle, type PackedPlugin, pack } from '../pack/pack';
import { readBundles } from './bundles';

const Refusal = z.object({ message: z.string() });

/**
 * What `publish` takes besides the plugin's folder.
 */
export interface PublishOptions {
  /**
   * The platforms given with `--target`.
   */
  target?: DaemonTarget[];

  /**
   * A folder with the plugin's bundles, to publish instead of packing the plugin.
   */
  bundles?: string;
}

/**
 * Packs the plugin in `folder` and publishes it to the marketplace. Returns the manifest it was published with.
 */
export async function publish(folder: string, { target, bundles }: PublishOptions = {}): Promise<Manifest> {
  const key = currentKey();
  if (!key) {
    throw signInError();
  }

  const { manifest, frontend, daemons } =
    bundles === undefined ? await pack(folder, target) : await readBundles(bundles);
  requireEveryTarget(manifest, daemons);

  const [scope = '', name = ''] = manifest.id.slice(1).split('/');
  const version = { baseUrl: env().apiUrl, auth: key, path: { scope, name, version: manifest.version } };
  const { data: upload, ...answer } = await marketplacePluginVersionControllerCreateUploadV1({
    ...version,
    body: { frontend: { size: frontend.size }, daemons: daemons.map(({ target, size }) => ({ target, size })) },
  });
  requireAccepted(manifest, answer);
  if (!upload) {
    throw new CliError('The service did not say where to upload the bundles.');
  }

  await uploadBundle(frontend, upload.frontend);
  for (const bundle of daemons) {
    const signed = upload.daemons.find(({ target }) => target === bundle.target);
    await uploadBundle(bundle, signed);
  }

  log.step('Waiting for the marketplace to check the plugin', { output: process.stderr });
  const published = await marketplacePluginVersionControllerPublishV1({
    ...version,
    body: { uploadId: upload.uploadId },
  });
  if (!published.response || published.response.status >= 500) {
    throw new CliError(
      `The marketplace did not confirm that ${manifest.id} ${manifest.version} was published. Run \`ewp publish\` again to check.`,
    );
  }
  requireAccepted(manifest, published);
  return manifest;
}

function requireEveryTarget({ daemon }: Manifest, daemons: PackedPlugin['daemons']): void {
  const targets = daemon?.targets ?? [];
  if (targets.some((target) => !daemons.some((bundle) => bundle.target === target))) {
    const options = targets.map((target) => `--target ${target}`).join(' ');
    throw new CliError(
      `Every platform in \`daemon.targets\` has to be published together. Use \`${options}\`, or \`--bundles\` for bundles packed on other machines.`,
    );
  }
}

function requireAccepted({ id, version }: Manifest, answer: { error?: unknown; response?: Response }): void {
  const { error, response } = answer;
  if (!response) {
    throw new CliError(`Could not reach ${env().apiUrl}.`);
  }
  if (response.status === 401) {
    throw signInError();
  }
  if (!response.ok) {
    const reason = Refusal.safeParse(error).data?.message ?? `The service answered ${response.status}.`;
    throw new CliError(`Could not publish ${id} ${version}: ${reason}`);
  }
}

async function uploadBundle({ file, size }: Bundle, signed: StorageSignedUploadDto | undefined): Promise<void> {
  const name = path.basename(file);
  log.step(`Uploading ${name} (${formatSize(size)})`, { output: process.stderr });
  const body = await fs.openAsBlob(file);
  const response =
    signed && (await fetch(signed.url, { method: 'PUT', headers: signed.headers, body }).catch(() => undefined));
  if (!response?.ok) {
    throw new CliError(`Could not upload ${name}${response ? `: The storage answered ${response.status}` : ''}.`);
  }
}
