import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { session } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { handleAppScheme } from './protocol';

// Hoisted with the mocks below, which the imports above already use.
const { DATA, files } = vi.hoisted(() => ({
  DATA: `${process.cwd()}/test-data`,
  // The files on disk, by `file:` url. Electron's `net.fetch` rejects for any other.
  files: new Map<string, string>(),
}));
const PLUGINS = path.join(DATA, 'plugin', 'installed');
const FILE_ICON_THEMES = path.join(DATA, 'config', 'file-icon-themes');
const RENDERER = path.join(__dirname, '../renderer');

vi.mock('electron', () => ({
  net: {
    fetch: vi.fn(async (url: string) => {
      const body = files.get(url);
      if (body === undefined) {
        throw new Error('net::ERR_FILE_NOT_FOUND');
      }

      return new Response(body);
    }),
  },
  session: { defaultSession: { protocol: { handle: vi.fn() } } },
}));
vi.mock('@elsewise/core/node', () => ({
  frontendConfigDir: () => `${DATA}/config`,
  frontendDataDir: () => DATA,
}));

beforeEach(() => {
  files.clear();
  files.set(pathToFileURL(path.join(RENDERER, 'index.html')).href, 'index');
});

// Returns the response to a request for `url`.
function request(url: string, { accept = '*/*' }: { accept?: string } = {}) {
  handleAppScheme();

  const handler = vi.mocked(session.defaultSession.protocol.handle).mock.calls[0]?.[1] as unknown as (
    request: Request,
  ) => Promise<Response>;
  return handler(new Request(url, { headers: { Accept: accept } }));
}

describe('handleAppScheme', () => {
  test("serves a file from a plugin's folder", async () => {
    files.set(pathToFileURL(path.join(PLUGINS, '@acme', 'hello', 'frontend', 'main.js')).href, 'plugin');

    const response = await request('app://elsewise/plugins/@acme/hello/frontend/main.js');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/javascript');
    expect(await response.text()).toBe('plugin');
  });

  test.each([
    ['file.svg', 'file.svg'],
    ['file.svg?v=1000.5', 'file.svg'],
    ['icons/c%23%20%3F%2520.svg', 'icons/c# ?%20.svg'],
  ])("serves %s from user's file icon theme", async (url, file) => {
    files.set(pathToFileURL(path.join(FILE_ICON_THEMES, 'mine', file)).href, 'icon');

    const response = await request(`app://elsewise/file-icon-themes/mine/${url}`);

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
    expect(await response.text()).toBe('icon');
  });

  test.each([
    ['file-icon-themes/mine/missing.svg', 404],
    ['file-icon-themes/mine', 404],
    ['file-icon-themes/.hidden/file.svg', 404],
    ['file-icon-themes/..%2fsecret.svg', 404],
    ['file-icon-themes/mine/..%2fother/file.svg', 403],
    ['file-icon-themes/mine/..%2f..%2fsecret.svg', 403],
  ])('refuses %s with %i', async (url, status) => {
    for (const file of ['mine', '.hidden/file.svg', 'other/file.svg', '../secret.svg']) {
      files.set(pathToFileURL(path.join(FILE_ICON_THEMES, file)).href, 'secret');
    }

    const response = await request(`app://elsewise/${url}`, { accept: 'text/html' });

    expect(response.status).toBe(status);
  });

  test('serves any other file from the renderer folder', async () => {
    files.set(pathToFileURL(path.join(RENDERER, 'assets', 'index.css')).href, 'styles');

    const response = await request('app://elsewise/assets/index.css');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/css');
    expect(await response.text()).toBe('styles');
  });

  test('serves a file of an unknown type as a byte stream', async () => {
    files.set(pathToFileURL(path.join(PLUGINS, '@acme', 'hello', 'frontend', 'data.bin')).href, 'bytes');

    const response = await request('app://elsewise/plugins/@acme/hello/frontend/data.bin');

    expect(response.headers.get('Content-Type')).toBe('application/octet-stream');
  });

  test('serves the index for a page load of a route', async () => {
    const response = await request('app://elsewise/settings', { accept: 'text/html,application/xhtml+xml' });

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(await response.text()).toBe('index');
  });

  test("responds 404 for a page load of a missing file in a plugin's folder", async () => {
    const response = await request('app://elsewise/plugins/@acme/hello/frontend/missing.html', {
      accept: 'text/html,application/xhtml+xml',
    });

    expect(response.status).toBe(404);
  });

  test('responds 404 for a missing module', async () => {
    const response = await request('app://elsewise/plugins/@acme/hello/frontend/missing.js');

    expect(response.status).toBe(404);
  });

  test('responds 404 for another host', async () => {
    files.set(pathToFileURL(path.join(PLUGINS, '@acme', 'hello', 'frontend', 'main.js')).href, 'plugin');

    const response = await request('app://other/plugins/@acme/hello/frontend/main.js');

    expect(response.status).toBe(404);
  });

  test('responds 400 for a malformed escape', async () => {
    const response = await request('app://elsewise/plugins/@acme/hello/frontend/%E0%A4%A');

    expect(response.status).toBe(400);
  });

  test.each([
    'app://elsewise/plugins/..%2f..%2fsecret.js',
    'app://elsewise/plugins/@acme/..%2f..%2fsecret.js',
    'app://elsewise/plugins/@acme/hello',
    'app://elsewise/plugins/hello/frontend/main.js',
  ])("responds 404 for %s, which is not in a plugin's folder", async (url) => {
    // Everything it could reach exists, so only the check refuses it.
    for (const file of [
      path.join(DATA, 'secret.js'),
      path.join(DATA, 'plugin', 'secret.js'),
      path.join(PLUGINS, '@acme', 'hello'),
      path.join(PLUGINS, 'hello', 'frontend', 'main.js'),
    ]) {
      files.set(pathToFileURL(file).href, 'secret');
    }

    const response = await request(url);

    expect(response.status).toBe(404);
  });

  test.each([
    'app://elsewise/plugins/@acme/hello/frontend/..%2f..%2f..%2fsecret.js',
    'app://elsewise/plugins/@acme/hello/..%2fother/frontend/main.js',
    'app://elsewise/..%2fsecret.js',
  ])('responds 403 for %s, which climbs out of its folder', async (url) => {
    // Everything it could reach exists, so only the check refuses it.
    for (const file of [
      path.join(DATA, 'secret.js'),
      path.join(PLUGINS, '@acme', 'other', 'frontend', 'main.js'),
      path.join(RENDERER, '..', 'secret.js'),
    ]) {
      files.set(pathToFileURL(file).href, 'secret');
    }

    const response = await request(url);

    expect(response.status).toBe(403);
  });
});
