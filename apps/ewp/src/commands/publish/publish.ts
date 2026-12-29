import fs from 'node:fs';
import path from 'node:path';
import type { DaemonTarget, Manifest } from '@elsewise/plugin';
import {
  marketplacePluginVersionControllerCreateUploadV1,
  marketplacePluginVersionControllerPublishV1,
  type StorageSignedUploadDto,
} from '@elsewise/service';
import * as z from 'zod';
import { REQUEST_TIMEOUT } from '../../auth';
import { currentKey, signInError } from '../../credentials';
import { env } from '../../env';
import { CliError } from '../../error';
import { step } from '../../step';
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

  const upload = await step(
    `Publishing ${manifest.id} ${manifest.version} to ${env().apiUrl}`,
    createUpload(key, { manifest, frontend, daemons }),
  );
  await uploadBundle(frontend, upload.frontend);
  for (const bundle of daemons) {
    const signed = upload.daemons.find(({ target }) => target === bundle.target);
    await uploadBundle(bundle, signed);
  }

  await step('Elsewise marketplace is verifying the plugin', publishUpload(key, manifest, upload.uploadId));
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

async function createUpload(key: string, { manifest, frontend, daemons }: PackedPlugin) {
  const { data, ...answer } = await marketplacePluginVersionControllerCreateUploadV1({
    ...versionRoute(key, manifest),
    body: { frontend: { size: frontend.size }, daemons: daemons.map(({ target, size }) => ({ target, size })) },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  requireAccepted(manifest, answer);
  if (!data) {
    throw new CliError('The service did not say where to upload the bundles.');
  }
  return data;
}

async function publishUpload(key: string, manifest: Manifest, uploadId: string): Promise<void> {
  const answer = await marketplacePluginVersionControllerPublishV1({
    ...versionRoute(key, manifest),
    body: { uploadId },
  });
  if (!answer.response || answer.response.status >= 500) {
    throw new CliError(
      `The marketplace did not confirm that ${manifest.id} ${manifest.version} was published. Run \`ewp publish\` again to check.`,
    );
  }
  requireAccepted(manifest, answer);
}

function versionRoute(key: string, { id, version }: Manifest) {
  const [scope = '', name = ''] = id.slice(1).split('/');
  return { baseUrl: env().apiUrl, auth: key, path: { scope, name, version } };
}

function requireAccepted({ id, version }: Manifest, answer: { error?: unknown; response?: Response }): void {
  const { error, response } = answer;
  if (!response) {
    throw new CliError(`No answer from ${env().apiUrl}.`);
  }
  if (response.status === 401) {
    throw signInError();
  }
  if (!response.ok) {
    const reason = Refusal.safeParse(error).data?.message ?? `The service answered ${response.status}.`;
    throw new CliError(`Could not publish ${id} ${version}: ${reason}`);
  }
}

async function uploadBundle(bundle: Bundle, signed: StorageSignedUploadDto | undefined): Promise<void> {
  await step(`Uploading ${path.basename(bundle.file)} (${formatSize(bundle.size)})`, send(bundle.file, signed));
}

async function send(file: string, signed: StorageSignedUploadDto | undefined): Promise<void> {
  const body = await fs.openAsBlob(file);
  const response =
    signed && (await fetch(signed.url, { method: 'PUT', headers: signed.headers, body }).catch(() => undefined));
  if (!response?.ok) {
    throw new CliError(
      `Could not upload ${path.basename(file)}${response ? `: The storage answered ${response.status}` : ''}.`,
    );
  }
}
