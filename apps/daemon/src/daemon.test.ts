import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createDaemon } from './daemon';

let root: string;

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-daemon-')));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 10 });
});

describe('createDaemon', () => {
  test('runs plugin host with data directory until close', async () => {
    const data = path.join(root, 'data');
    const host = path.join(root, 'host.mjs');
    await fs.writeFile(
      host,
      `
import fs from 'node:fs';
import path from 'node:path';
const root = process.argv[2];
fs.writeFileSync(path.join(root, 'started'), '');
process.once('disconnect', () => {
  fs.writeFileSync(path.join(root, 'closed'), '');
  process.exit();
});
`,
    );

    const daemon = await createDaemon({
      configDirectory: path.join(root, 'config'),
      dataDirectory: data,
      codeDirectory: path.join(root, 'code'),
      pluginHost: { module: host },
    });
    await expect.poll(() => fs.readdir(data)).toContain('started');
    await daemon.close();

    expect(await fs.readdir(data)).toContain('closed');
  });

  test('runs without plugin host', async () => {
    const data = path.join(root, 'data');

    const daemon = await createDaemon({
      configDirectory: path.join(root, 'config'),
      dataDirectory: data,
      codeDirectory: path.join(root, 'code'),
    });
    await daemon.close();

    expect(await fs.readdir(data)).toContain('elsewise.db');
  });
});
