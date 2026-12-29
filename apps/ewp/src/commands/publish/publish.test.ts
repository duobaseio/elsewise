import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createProgram } from '../../program';
import { step } from '../../step';
import { pack } from '../pack/pack';

const config = vi.hoisted(() => ({ path: '' }));

vi.mock('@elsewise/core/node', async (original) => ({
  ...(await original<object>()),
  ewpConfigDir: () => config.path,
}));

vi.mock('../../step', () => ({ step: vi.fn((_message, work) => work) }));

const API = 'http://localhost:3000';
const STORAGE = 'http://localhost:9000';
const VERSION = `${API}/v1/marketplace/plugins/example/git/versions/1.2.3`;
const UPLOAD_ID = '0b4f7c52-6d0e-4a39-9d5c-3f1f3c0f7a11';
const MANIFEST = {
  id: '@example/git',
  name: 'Git',
  version: '1.2.3',
  description: 'Git in Elsewise.',
  elsewise: '^0.1.0',
  frontend: { main: 'main.js' },
};

let folder: string;
let printed: string;
let fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>;

const run = (...args: string[]) => createProgram().parseAsync(['publish', folder, ...args], { from: 'user' });
const requests = () => fetch.mock.calls.map(([input, init]) => new Request(input, init));
const bundle = (name: string) => fs.readFileSync(path.join(folder, 'dist', 'bundles', name));

function write(files: Record<string, unknown>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

function writeDaemon(daemon: unknown): void {
  write({ 'dist/manifest.json': { ...MANIFEST, daemon }, 'dist/daemon/main.js': 'export {};' });
}

function answer(status: number, body?: unknown): void {
  fetch.mockResolvedValueOnce(body === undefined ? new Response(null, { status }) : Response.json(body, { status }));
}

function signed(name: string) {
  return { url: `${STORAGE}/${name}`, headers: { 'If-None-Match': '*' }, expiresAt: '2026-01-01T00:00:00.000Z' };
}

function answerUpload(...targets: string[]): void {
  answer(201, {
    uploadId: UPLOAD_ID,
    frontend: signed('frontend'),
    daemons: targets.map((target) => ({ ...signed(target), target })),
  });
}

function answerPublished(): void {
  const { id, version } = MANIFEST;
  const file = { size: 1, sha256: '0'.repeat(64) };
  const publishedAt = '2026-01-01T00:00:00.000Z';
  answer(201, {
    id,
    version,
    manifest: MANIFEST,
    publishedAt,
    yankedAt: null,
    yankReason: null,
    frontend: file,
    daemons: [],
  });
}

beforeEach(() => {
  vi.mocked(step).mockClear();
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-publish-test-'));
  config.path = path.join(folder, 'config');
  printed = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    printed += chunk;
    return true;
  });
  fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('ELSEWISE_API_URL', API);
  vi.stubEnv('ELSEWISE_TOKEN', 'ew_u_key');
  write({
    'README.md': '# Git',
    'package.json': {},
    'manifest.json': MANIFEST,
    'dist/manifest.json': MANIFEST,
    'dist/frontend/main.js': 'export {};',
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('publish', () => {
  test('uploads the bundle and publishes the version', async () => {
    answerUpload();
    answer(200);
    answerPublished();

    await run();

    const [create, upload, publish] = requests();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect([create?.method, create?.url]).toEqual(['POST', `${VERSION}/uploads`]);
    expect(create?.headers.get('x-api-key')).toBe('ew_u_key');
    expect(await create?.json()).toEqual({ frontend: { size: bundle('frontend.tgz').length }, daemons: [] });
    expect([upload?.method, upload?.url]).toEqual(['PUT', `${STORAGE}/frontend`]);
    expect(upload?.headers.get('If-None-Match')).toBe('*');
    expect(upload?.headers.get('x-api-key')).toBeNull();
    expect(Buffer.from((await upload?.arrayBuffer()) ?? [])).toEqual(bundle('frontend.tgz'));
    expect([publish?.method, publish?.url]).toEqual(['PUT', VERSION]);
    expect(await publish?.json()).toEqual({ uploadId: UPLOAD_ID });
    expect(vi.mocked(step).mock.calls[0]?.[0]).toBe(`Publishing @example/git 1.2.3 to ${API}`);
    expect(printed).toContain('Published @example/git 1.2.3.');
  });

  test('limits the wait for the upload links alone', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    answerUpload();
    answer(200);
    answerPublished();

    await run();

    expect(requests().map(({ signal }) => signal.aborted)).toEqual([true, false, false]);
  });

  test("uploads each platform's daemon bundle to its own URL", async () => {
    writeDaemon({ main: 'main.js', targets: ['linux-x64', 'win32-x64'] });
    answerUpload('win32-x64', 'linux-x64');
    answer(200);
    answer(200);
    answer(200);
    answerPublished();

    await run('--target', 'win32-x64', '--target', 'linux-x64');

    const [create, , ...uploads] = requests().slice(0, 4);
    expect(await create?.json()).toMatchObject({
      daemons: [
        { target: 'linux-x64', size: bundle('daemon-linux-x64.tgz').length },
        { target: 'win32-x64', size: bundle('daemon-win32-x64.tgz').length },
      ],
    });
    expect(uploads.map(({ url }) => url)).toEqual([`${STORAGE}/linux-x64`, `${STORAGE}/win32-x64`]);
    for (const [index, name] of ['daemon-linux-x64.tgz', 'daemon-win32-x64.tgz'].entries()) {
      expect(Buffer.from((await uploads[index]?.arrayBuffer()) ?? [])).toEqual(bundle(name));
    }
  });

  test('refuses to publish without every platform', async () => {
    writeDaemon({ main: 'main.js', targets: ['linux-x64', 'win32-x64'] });

    await expect(run('--target', 'linux-x64')).rejects.toThrow('--target linux-x64 --target win32-x64');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('publishes bundles that are already packed', async () => {
    writeDaemon({ main: 'main.js', targets: ['linux-x64'] });
    await pack(folder, ['linux-x64']);
    const packed = path.join(folder, 'packed');
    fs.renameSync(path.join(folder, 'dist', 'bundles'), packed);
    answerUpload('linux-x64');
    answer(200);
    answer(200);
    answerPublished();

    await createProgram().parseAsync(['publish', '--bundles', packed], { from: 'user' });

    const uploads = requests().slice(1, 3);
    for (const [index, name] of ['frontend.tgz', 'daemon-linux-x64.tgz'].entries()) {
      const content = Buffer.from((await uploads[index]?.arrayBuffer()) ?? []);
      expect(content).toEqual(fs.readFileSync(path.join(packed, name)));
    }
    expect(fs.existsSync(path.join(folder, 'dist', 'bundles'))).toBe(false);
    expect(printed).toContain('Published @example/git 1.2.3.');
  });

  test('refuses to pack when signed out', async () => {
    vi.stubEnv('ELSEWISE_TOKEN', '');

    await expect(run()).rejects.toThrow('Not signed in. Run `ewp login`.');
    expect(fs.existsSync(path.join(folder, 'dist', 'bundles'))).toBe(false);
  });

  test('fails when the service does not accept the key', async () => {
    answer(401, { message: 'Unauthorized', statusCode: 401 });

    await expect(run()).rejects.toThrow('The service did not accept the API key in ELSEWISE_TOKEN.');
  });

  test('uploads nothing when the service refuses the version', async () => {
    answer(409, { message: 'Version 1.2.3 of @example/git is already published.', statusCode: 409 });

    await expect(run()).rejects.toThrow(
      'Could not publish @example/git 1.2.3: Version 1.2.3 of @example/git is already published.',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('states the status when the service gives no reason', async () => {
    fetch.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));

    await expect(run()).rejects.toThrow('Could not publish @example/git 1.2.3: The service answered 502.');
  });

  test('does not publish when an upload fails', async () => {
    answerUpload();
    answer(403);

    await expect(run()).rejects.toThrow('Could not upload frontend.tgz: The storage answered 403.');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('fails when the service refuses the bundles', async () => {
    answerUpload();
    answer(200);
    answer(422, { message: 'frontend.tgz: manifest.json is missing.', statusCode: 422 });

    await expect(run()).rejects.toThrow(
      'Could not publish @example/git 1.2.3: frontend.tgz: manifest.json is missing.',
    );
  });

  test.each([
    ['gives no answer', () => fetch.mockRejectedValueOnce(new TypeError('fetch failed'))],
    ['times out', () => answer(504)],
  ])('says the version may be published when the last request %s', async (_, end) => {
    answerUpload();
    answer(200);
    end();

    await expect(run()).rejects.toThrow('The marketplace did not confirm that @example/git 1.2.3 was published.');
  });

  test('fails when the service cannot be reached', async () => {
    fetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(run()).rejects.toThrow(`No answer from ${API}.`);
  });
});
