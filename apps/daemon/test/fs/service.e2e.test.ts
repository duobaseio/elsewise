import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { toProtocolPath } from '../../src/fs/path';
import {
  CopyEntriesResponse_Failure_Reason as CopyReason,
  WatchDirectoriesResponse_Unavailable_Reason as DirectoryReason,
  WatchFilesResponse_Unavailable_Reason as FileReason,
  WatchRootsResponse_Root_Mode as Mode,
  MoveEntriesResponse_Failure_Reason as MoveReason,
  WatchRootsResponse_Root_Reason as Reason,
  DirectoryListing_Entry_Type as Type,
  type WatchDirectoriesResponse,
  type WatchFilesResponse,
} from '../../src/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { collect } from '../harness';
import { FileSystemHarness } from './harness';

const posix = process.platform !== 'win32';
const permissions = posix && process.getuid?.() !== 0; // Root ignores permissions.

const NEVER_POLL = 60_000; // A poll interval no test outlasts.

let harness: FileSystemHarness;
let root: string;

async function start(pollInterval: number): Promise<void> {
  harness = await FileSystemHarness.start({ readLimitBytes: 1024, listingLimit: 3, pollInterval });
  root = harness.protocolRoot;
}

beforeEach(() => start(NEVER_POLL));

afterEach(async () => {
  vi.restoreAllMocks();
  await harness.close();
});

function sha256(content: string | Uint8Array): Uint8Array {
  return new Uint8Array(createHash('sha256').update(content).digest());
}

/**
 * Returns the names in the latest directory listing reported for the path or the reason it is unavailable.
 */
function directoryNames(
  seen: WatchDirectoriesResponse[],
  relativePath: string,
): string[] | DirectoryReason | undefined {
  const state = seen.findLast((response) => response.relativePath === relativePath)?.state;
  if (state?.case === 'unavailable') {
    return state.value.reason;
  }
  return state?.value?.entries.map((entry) => entry.name);
}

/**
 * Returns the latest hash reported for the path or the reason it is unavailable.
 */
function fileHash(seen: WatchFilesResponse[], relativePath: string): Uint8Array | FileReason | undefined {
  const state = seen.findLast((response) => response.relativePath === relativePath)?.state;
  return state?.case === 'unavailable' ? state.value.reason : state?.value?.hash;
}

/**
 * Watches the root for the whole test and returns once its changes are notified.
 *
 * On Windows, `@parcel/watcher` may subscribe before the OS starts watching, and a change made in between is lost.
 */
async function watchRoot(): Promise<void> {
  const call = harness.client.watchDirectories();
  const { seen } = collect(call.responses);
  await call.send({ root, relativePaths: [''] });
  await expect.poll(() => directoryNames(seen, '')).toEqual([]);

  const probe = harness.nativeAt('probe');
  let writes = 0;
  await expect
    .poll(async () => {
      await fs.writeFile(probe, `${writes++}`);
      return directoryNames(seen, '');
    })
    .toEqual(['probe']);
  await fs.rm(probe);
}

describe('paths', () => {
  test('rejects a unary call for a relative root or a path that leaves the root', async () => {
    const relative = harness.client.readFile({ root: 'relative', relativePath: 'a.txt' });
    await expect(relative).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    const outside = harness.client.readFile({ root, relativePath: '../outside' });
    await expect(outside).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('fails a watch stream for a path that leaves the root', async () => {
    const call = harness.client.watchFiles();
    const { ended } = collect(call.responses);

    await call.send({ root, relativePaths: ['../outside'] });

    await expect(ended).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
  });

  test('refuses changes directly on the root', async () => {
    const content = new TextEncoder().encode('new');
    const calls = [
      harness.client.writeFile({ root, relativePath: '', content }),
      harness.client.createDirectory({ root, relativePath: '' }),
      harness.client.copyEntries({
        root,
        entries: [{ relativePath: '', newRelativePath: 'copied' }],
      }),
      harness.client.moveEntries({
        root,
        entries: [{ relativePath: '', newRelativePath: 'moved' }],
      }),
      harness.client.deleteEntries({ root, relativePaths: [''] }),
    ];

    for (const call of calls) {
      await expect(call).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    }
  });
});

describe('WatchDirectories', () => {
  beforeEach(watchRoot);

  test('reports a directory immediately and whenever it changes', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), '');
    const call = harness.client.watchDirectories();
    const { seen } = collect(call.responses);

    await call.send({ root, relativePaths: [''] });
    await expect.poll(() => directoryNames(seen, '')).toEqual(['a.txt']);

    await fs.writeFile(harness.nativeAt('b.txt'), '');
    await expect.poll(() => directoryNames(seen, '')).toEqual(['a.txt', 'b.txt']);

    await fs.rm(harness.nativeAt('a.txt'));
    await expect.poll(() => directoryNames(seen, '')).toEqual(['b.txt']);
    call.cancel();
  });

  test('reports a missing directory as unavailable until it appears', async () => {
    const call = harness.client.watchDirectories();
    const { seen } = collect(call.responses);

    await call.send({ root, relativePaths: ['src'] });
    await expect.poll(() => directoryNames(seen, 'src')).toBe(DirectoryReason.NOT_FOUND);

    await fs.mkdir(harness.nativeAt('src'));
    await fs.writeFile(harness.nativeAt('src', 'a.ts'), '');
    await expect.poll(() => directoryNames(seen, 'src')).toEqual(['a.ts']);
    call.cancel();
  });

  test('reports a file as not a directory', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), '');
    const call = harness.client.watchDirectories();
    const { seen } = collect(call.responses);

    await call.send({ root, relativePaths: ['a.txt'] });

    await expect.poll(() => directoryNames(seen, 'a.txt')).toBe(DirectoryReason.NOT_A_DIRECTORY);
    call.cancel();
  });
});

describe('WatchFiles', () => {
  beforeEach(watchRoot);

  test('reports a file immediately and whenever its content changes', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'one');
    const call = harness.client.watchFiles();
    const { seen } = collect(call.responses);

    await call.send({ root, relativePaths: ['a.txt'] });
    await expect.poll(() => fileHash(seen, 'a.txt')).toEqual(sha256('one'));

    await fs.writeFile(harness.nativeAt('a.txt'), 'two');
    await expect.poll(() => fileHash(seen, 'a.txt')).toEqual(sha256('two'));
    call.cancel();
  });

  test('reports the hash WriteFile responded with', async () => {
    const call = harness.client.watchFiles();
    const { seen } = collect(call.responses);
    await call.send({ root, relativePaths: ['a.txt'] });
    await expect.poll(() => fileHash(seen, 'a.txt')).toBe(FileReason.NOT_FOUND);

    const content = new TextEncoder().encode('new');
    const { hash } = await harness.client.writeFile({ root, relativePath: 'a.txt', content });

    await expect.poll(() => fileHash(seen, 'a.txt')).toEqual(hash);
    call.cancel();
  });

  test('reports a deleted file and a directory as unavailable', async () => {
    await fs.mkdir(harness.nativeAt('dir'));
    const call = harness.client.watchFiles();
    const { seen } = collect(call.responses);
    await call.send({ root, relativePaths: ['a.txt', 'dir'] });
    await expect.poll(() => fileHash(seen, 'a.txt')).toBe(FileReason.NOT_FOUND);
    expect(fileHash(seen, 'dir')).toBe(FileReason.NOT_A_FILE);

    await fs.writeFile(harness.nativeAt('a.txt'), '');
    await expect.poll(() => fileHash(seen, 'a.txt')).toEqual(sha256(''));

    await fs.rm(harness.nativeAt('a.txt'));

    await expect.poll(() => fileHash(seen, 'a.txt')).toBe(FileReason.NOT_FOUND);
    call.cancel();
  });

  test.runIf(posix).each([
    ['link.txt', 'dir/a.txt'],
    ['dir/a.txt', 'link.txt'],
    ['other/link.txt', 'link.txt'],
  ])('reports a file written through %s at %s', async (written, other) => {
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.mkdir(harness.nativeAt('other'));
    await fs.writeFile(harness.nativeAt('dir', 'a.txt'), 'one');
    await fs.symlink(path.join('dir', 'a.txt'), harness.nativeAt('link.txt'));
    await fs.symlink(path.join('..', 'dir', 'a.txt'), harness.nativeAt('other', 'link.txt'));
    const call = harness.client.watchFiles();
    const { seen } = collect(call.responses);
    await call.send({ root, relativePaths: ['dir/a.txt', 'link.txt', 'other/link.txt'] });
    await expect.poll(() => fileHash(seen, other)).toEqual(sha256('one'));

    const content = new TextEncoder().encode('two');
    await harness.client.writeFile({ root, relativePath: written, content, overwrite: true });

    await expect.poll(() => fileHash(seen, other)).toEqual(sha256('two'));
    call.cancel();
  });

  test('reports a file whose directory was changed', async () => {
    const call = harness.client.watchFiles();
    const { seen } = collect(call.responses);
    await call.send({ root, relativePaths: ['src/a.ts'] });
    await expect.poll(() => fileHash(seen, 'src/a.ts')).toBe(FileReason.NOT_FOUND);

    await fs.mkdir(harness.nativeAt('src'));
    await fs.writeFile(harness.nativeAt('src', 'a.ts'), '');
    await expect.poll(() => fileHash(seen, 'src/a.ts')).toEqual(sha256(''));

    await fs.rename(harness.nativeAt('src'), harness.nativeAt('lib'));

    await expect.poll(() => fileHash(seen, 'src/a.ts')).toBe(FileReason.NOT_FOUND);
    call.cancel();
  });
});

describe('WatchRoots', () => {
  test('stream updates on roots', async () => {
    const abort = new AbortController();
    const { seen } = collect(harness.client.watchRoots({}, { signal: abort.signal }));
    await expect.poll(() => seen.at(-1)?.roots).toEqual([]);

    const call = harness.client.watchFiles();
    collect(call.responses);
    await call.send({ root, relativePaths: [] });
    await expect.poll(() => seen.at(-1)?.roots).toMatchObject([{ root, mode: Mode.NOTIFY }]);

    call.cancel();
    await expect.poll(() => seen.at(-1)?.roots).toEqual([]);
    abort.abort();
  });
});

describe('GetDirectory', () => {
  test('lists the entries sorted by name', async () => {
    await fs.mkdir(harness.nativeAt('src'));
    await fs.writeFile(harness.nativeAt('b.txt'), '');
    await fs.writeFile(harness.nativeAt('a.txt'), '');

    const { listing } = await harness.client.getDirectory({ root, relativePath: '' });

    expect(listing).toMatchObject({
      entries: [
        { name: 'a.txt', type: Type.FILE, targetAbsolutePath: '' },
        { name: 'b.txt', type: Type.FILE, targetAbsolutePath: '' },
        { name: 'src', type: Type.DIRECTORY, targetAbsolutePath: '' },
      ],
      truncated: 0,
      skipped: 0,
    });
  });

  test('counts the entries over the listing limit', async () => {
    for (const name of ['a', 'b', 'c', 'd', 'e']) {
      await fs.writeFile(harness.nativeAt(name), '');
    }

    const { listing } = await harness.client.getDirectory({ root, relativePath: '' });

    expect(listing?.entries.map((entry) => entry.name)).toEqual(['a', 'b', 'c']);
    expect(listing?.truncated).toBe(2);
  });

  test('fails for a missing directory and file', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), '');

    const missing = harness.client.getDirectory({ root, relativePath: 'missing' });
    await expect(missing).rejects.toMatchObject({ code: Code.NOT_FOUND });
    const file = harness.client.getDirectory({ root, relativePath: 'a.txt' });
    await expect(file).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
  });
});

describe('ReadFile', () => {
  test('returns the content with its hash', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'hello');

    const response = await harness.client.readFile({ root, relativePath: 'a.txt' });

    expect(new TextDecoder().decode(response.content)).toBe('hello');
    expect(response.hash).toEqual(sha256('hello'));
    expect(response.binary).toBe(false);
  });

  test('refuses a file over the read limit', async () => {
    await fs.writeFile(harness.nativeAt('big.txt'), 'x'.repeat(1025));

    const call = harness.client.readFile({ root, relativePath: 'big.txt' });
    await expect(call).rejects.toMatchObject({ code: Code.RESOURCE_EXHAUSTED });
  });

  test('fails for a missing file and directory', async () => {
    await fs.mkdir(harness.nativeAt('dir'));

    const missing = harness.client.readFile({ root, relativePath: 'missing.txt' });
    await expect(missing).rejects.toMatchObject({ code: Code.NOT_FOUND });
    const directory = harness.client.readFile({ root, relativePath: 'dir' });
    await expect(directory).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
  });
});

describe('WriteFile', () => {
  const content = new TextEncoder().encode('new');

  test('creates the file and its parent directories', async () => {
    const response = await harness.client.writeFile({ root, relativePath: 'a/b/c.txt', content });

    expect(response.hash).toEqual(sha256('new'));
    await expect(fs.readFile(harness.nativeAt('a', 'b', 'c.txt'), 'utf8')).resolves.toBe('new');
    await expect(fs.readdir(harness.nativeAt('a', 'b'))).resolves.toEqual(['c.txt']);
  });

  test('refuses to create a file that already exists', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'old');

    const call = harness.client.writeFile({ root, relativePath: 'a.txt', content });
    await expect(call).rejects.toMatchObject({ code: Code.ALREADY_EXISTS });
    await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('old');
  });

  test('replaces a file that matches the base hash', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'old');

    await harness.client.writeFile({ root, relativePath: 'a.txt', baseHash: sha256('old'), content });

    await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('new');
  });

  test('refuses a file that no longer matches the base hash', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'changed');

    const stale = harness.client.writeFile({ root, relativePath: 'a.txt', baseHash: sha256('old'), content });
    await expect(stale).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
    const deleted = harness.client.writeFile({ root, relativePath: 'gone.txt', baseHash: sha256('old'), content });
    await expect(deleted).rejects.toMatchObject({ code: Code.FAILED_PRECONDITION });
    await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('changed');
  });

  test('overwrites a file that no longer matches the base hash', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'changed');

    const response = await harness.client.writeFile({
      root,
      relativePath: 'a.txt',
      baseHash: sha256('old'),
      content,
      overwrite: true,
    });

    expect(response.hash).toEqual(sha256('new'));
    await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('new');
  });

  test('overwrites a file that already exists without a base hash', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'old');

    await harness.client.writeFile({ root, relativePath: 'a.txt', content, overwrite: true });

    await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('new');
  });

  test('creates the file when overwriting nothing', async () => {
    await harness.client.writeFile({ root, relativePath: 'a/b.txt', content, overwrite: true });

    await expect(fs.readFile(harness.nativeAt('a', 'b.txt'), 'utf8')).resolves.toBe('new');
  });
});

describe('CreateDirectory', () => {
  test('creates the directory and its parent directories', async () => {
    await harness.client.createDirectory({ root, relativePath: 'a/b' });

    expect((await fs.stat(harness.nativeAt('a', 'b'))).isDirectory()).toBe(true);
  });

  test('refuses a path that already has an entry', async () => {
    await fs.mkdir(harness.nativeAt('a'));

    const call = harness.client.createDirectory({ root, relativePath: 'a' });
    await expect(call).rejects.toMatchObject({ code: Code.ALREADY_EXISTS });
  });
});

describe('CopyEntries', () => {
  test('copies file into new folder', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');

    const response = await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'a.txt', newRelativePath: 'dir/b.txt' }],
    });

    expect(response.failures).toEqual([]);
    await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('a');
    await expect(fs.readFile(harness.nativeAt('dir', 'b.txt'), 'utf8')).resolves.toBe('a');
  });

  test('copies folder recursively', async () => {
    await fs.mkdir(harness.nativeAt('dir', 'nested'), { recursive: true });
    await fs.writeFile(harness.nativeAt('dir', 'nested', 'a.txt'), 'a');

    await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'dir', newRelativePath: 'copy' }],
    });

    await expect(fs.readFile(harness.nativeAt('copy', 'nested', 'a.txt'), 'utf8')).resolves.toBe('a');
    await expect(fs.readFile(harness.nativeAt('dir', 'nested', 'a.txt'), 'utf8')).resolves.toBe('a');
  });

  test.runIf(posix)('copies symbolic link as link', async () => {
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.symlink('../target', harness.nativeAt('dir', 'link'));

    await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'dir', newRelativePath: 'copy' }],
    });

    await expect(fs.readlink(harness.nativeAt('copy', 'link'))).resolves.toBe('../target');
  });

  test('copies entries in order', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');

    const response = await harness.client.copyEntries({
      root,
      entries: [
        { relativePath: 'a.txt', newRelativePath: 'b.txt' },
        { relativePath: 'b.txt', newRelativePath: 'c.txt' },
      ],
    });

    expect(response.failures).toEqual([]);
    await expect(fs.readFile(harness.nativeAt('c.txt'), 'utf8')).resolves.toBe('a');
  });

  test('reports failed entries and copies others', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');
    await fs.writeFile(harness.nativeAt('b.txt'), 'b');
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.writeFile(harness.nativeAt('dir', 'a.txt'), 'old');

    const response = await harness.client.copyEntries({
      root,
      entries: [
        { relativePath: 'a.txt', newRelativePath: 'dir/a.txt' },
        { relativePath: 'missing.txt', newRelativePath: 'dir/missing.txt' },
        { relativePath: 'b.txt', newRelativePath: 'dir/b.txt' },
      ],
    });

    expect(response.failures).toMatchObject([
      { relativePath: 'a.txt', reason: CopyReason.ALREADY_EXISTS },
      {
        relativePath: 'missing.txt',
        reason: CopyReason.OTHER,
        message: expect.stringContaining('ENOENT'),
      },
    ]);
    await expect(fs.readFile(harness.nativeAt('dir', 'a.txt'), 'utf8')).resolves.toBe('old');
    await expect(fs.readFile(harness.nativeAt('dir', 'b.txt'), 'utf8')).resolves.toBe('b');
  });

  test('refuses folder at new path, without merging', async () => {
    await fs.mkdir(harness.nativeAt('a'));
    await fs.writeFile(harness.nativeAt('a', 'new.txt'), '');
    await fs.mkdir(harness.nativeAt('b'));

    const response = await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'a', newRelativePath: 'b' }],
    });

    expect(response.failures).toMatchObject([{ relativePath: 'a', reason: CopyReason.ALREADY_EXISTS }]);
    await expect(fs.readdir(harness.nativeAt('b'))).resolves.toEqual([]);
  });

  test('refuses entry itself', async () => {
    await fs.writeFile(harness.nativeAt('readme.md'), 'a');

    for (const overwrite of [false, true]) {
      const response = await harness.client.copyEntries({
        root,
        entries: [{ relativePath: 'readme.md', newRelativePath: 'readme.md' }],
        overwrite,
      });
      expect(response.failures).toMatchObject([
        overwrite
          ? { reason: CopyReason.OTHER, message: 'an entry cannot overwrite itself' }
          : { reason: CopyReason.ALREADY_EXISTS },
      ]);
    }
    await expect(fs.readFile(harness.nativeAt('readme.md'), 'utf8')).resolves.toBe('a');
  });

  test('refuses entry itself spelled differently', async ({ skip }) => {
    await fs.writeFile(harness.nativeAt('readme.md'), 'a');
    if (!(await fs.stat(harness.nativeAt('README.md')).catch(() => undefined))) {
      skip('The file system is case-sensitive.');
    }

    for (const overwrite of [false, true]) {
      const response = await harness.client.copyEntries({
        root,
        entries: [{ relativePath: 'readme.md', newRelativePath: 'README.md' }],
        overwrite,
      });
      expect(response.failures).toMatchObject([
        overwrite
          ? { reason: CopyReason.OTHER, message: 'an entry cannot overwrite itself' }
          : { reason: CopyReason.ALREADY_EXISTS },
      ]);
    }
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['readme.md']);
  });

  test('overwrites file', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');
    await fs.writeFile(harness.nativeAt('b.txt'), 'b');

    await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'a.txt', newRelativePath: 'b.txt' }],
      overwrite: true,
    });

    await expect(fs.readFile(harness.nativeAt('b.txt'), 'utf8')).resolves.toBe('a');
  });

  test('replaces folder when overwriting', async () => {
    await fs.mkdir(harness.nativeAt('a'));
    await fs.writeFile(harness.nativeAt('a', 'new.txt'), '');
    await fs.mkdir(harness.nativeAt('b'));
    await fs.writeFile(harness.nativeAt('b', 'old.txt'), '');

    await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'a', newRelativePath: 'b' }],
      overwrite: true,
    });

    await expect(fs.readdir(harness.nativeAt('b'))).resolves.toEqual(['new.txt']);
  });

  test('refuses folder into itself', async () => {
    await fs.mkdir(harness.nativeAt('dir'));

    const response = await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'dir', newRelativePath: 'dir/copy' }],
    });

    expect(response.failures).toMatchObject([
      {
        relativePath: 'dir',
        reason: CopyReason.OTHER,
        message: 'an entry cannot be copied into itself',
      },
    ]);
    await expect(fs.readdir(harness.nativeAt('dir'))).resolves.toEqual([]);
  });

  test.runIf(permissions)('keeps overwritten entry when copy fails', async () => {
    await fs.mkdir(harness.nativeAt('a'));
    await fs.writeFile(harness.nativeAt('a', 'secret.txt'), '', { mode: 0o000 });
    await fs.mkdir(harness.nativeAt('b'));
    await fs.writeFile(harness.nativeAt('b', 'old.txt'), '');

    const response = await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'a', newRelativePath: 'b' }],
      overwrite: true,
    });

    expect(response.failures).toMatchObject([{ reason: CopyReason.OTHER, message: expect.stringContaining('EACCES') }]);
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['a', 'b']);
    await expect(fs.readdir(harness.nativeAt('b'))).resolves.toEqual(['old.txt']);
  });

  test.runIf(permissions)('leaves nothing when copy fails', async () => {
    await fs.mkdir(harness.nativeAt('a'));
    await fs.writeFile(harness.nativeAt('a', 'secret.txt'), '', { mode: 0o000 });

    const response = await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'a', newRelativePath: 'b' }],
    });

    expect(response.failures).toMatchObject([{ reason: CopyReason.OTHER, message: expect.stringContaining('EACCES') }]);
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['a']);
  });

  test('refuses overwriting folder containing entry', async () => {
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.writeFile(harness.nativeAt('dir', 'a.txt'), '');

    const response = await harness.client.copyEntries({
      root,
      entries: [{ relativePath: 'dir/a.txt', newRelativePath: 'dir' }],
      overwrite: true,
    });

    expect(response.failures).toMatchObject([
      { reason: CopyReason.OTHER, message: 'an entry cannot overwrite a folder containing it' },
    ]);
    await expect(fs.readdir(harness.nativeAt('dir'))).resolves.toEqual(['a.txt']);
  });

  describe('outside root', () => {
    let outside: string;

    beforeEach(async () => {
      outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-outside-')));
    });

    afterEach(async () => {
      await fs.rm(outside, { recursive: true, force: true });
    });

    test('copies file and folder', async () => {
      await fs.writeFile(path.join(outside, 'a.txt'), 'a');
      await fs.mkdir(path.join(outside, 'dir'));
      await fs.writeFile(path.join(outside, 'dir', 'b.txt'), 'b');

      const response = await harness.client.copyEntries({
        root: '',
        entries: [
          { relativePath: toProtocolPath(path.join(outside, 'a.txt')), newRelativePath: `${root}/a.txt` },
          { relativePath: toProtocolPath(path.join(outside, 'dir')), newRelativePath: `${root}/nested/dir` },
        ],
      });

      expect(response.failures).toEqual([]);
      await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('a');
      await expect(fs.readFile(harness.nativeAt('nested', 'dir', 'b.txt'), 'utf8')).resolves.toBe('b');
      await expect(fs.readFile(path.join(outside, 'a.txt'), 'utf8')).resolves.toBe('a');
    });

    test('reports failed entry by absolute path', async () => {
      await fs.writeFile(path.join(outside, 'a.txt'), 'new');
      await fs.writeFile(harness.nativeAt('a.txt'), 'old');
      const absolutePath = toProtocolPath(path.join(outside, 'a.txt'));

      const response = await harness.client.copyEntries({
        root: '',
        entries: [{ relativePath: absolutePath, newRelativePath: `${root}/a.txt` }],
      });

      expect(response.failures).toMatchObject([{ relativePath: absolutePath, reason: CopyReason.ALREADY_EXISTS }]);
      await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('old');
    });

    test('overwrites file', async () => {
      await fs.writeFile(path.join(outside, 'a.txt'), 'new');
      await fs.writeFile(harness.nativeAt('a.txt'), 'old');

      await harness.client.copyEntries({
        root: '',
        entries: [{ relativePath: toProtocolPath(path.join(outside, 'a.txt')), newRelativePath: `${root}/a.txt` }],
        overwrite: true,
      });

      await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('new');
    });

    test('refuses relative path', async () => {
      await expect(
        harness.client.copyEntries({
          root: '',
          entries: [{ relativePath: 'a.txt', newRelativePath: `${root}/a.txt` }],
        }),
      ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    });
  });
});

describe('MoveEntries', () => {
  test('moves the entry and creates the parent directories of its new path', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'hello');

    const response = await harness.client.moveEntries({
      root,
      entries: [{ relativePath: 'a.txt', newRelativePath: 'dir/b.txt' }],
    });

    expect(response.failures).toEqual([]);
    await expect(fs.readFile(harness.nativeAt('dir', 'b.txt'), 'utf8')).resolves.toBe('hello');
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['dir']);
  });

  test('moves entries in order', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');

    const response = await harness.client.moveEntries({
      root,
      entries: [
        { relativePath: 'a.txt', newRelativePath: 'b.txt' },
        { relativePath: 'b.txt', newRelativePath: 'c.txt' },
      ],
    });

    expect(response.failures).toEqual([]);
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['c.txt']);
  });

  test('reports failed entries and moves others', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');
    await fs.writeFile(harness.nativeAt('b.txt'), 'b');
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.writeFile(harness.nativeAt('dir', 'a.txt'), 'old');

    const response = await harness.client.moveEntries({
      root,
      entries: [
        { relativePath: 'a.txt', newRelativePath: 'dir/a.txt' },
        { relativePath: 'missing.txt', newRelativePath: 'dir/missing.txt' },
        { relativePath: 'b.txt', newRelativePath: 'dir/b.txt' },
      ],
    });

    expect(response.failures).toMatchObject([
      { relativePath: 'a.txt', reason: MoveReason.ALREADY_EXISTS },
      {
        relativePath: 'missing.txt',
        reason: MoveReason.OTHER,
        message: expect.stringContaining('ENOENT'),
      },
    ]);
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['a.txt', 'dir']);
    await expect(fs.readdir(harness.nativeAt('dir'))).resolves.toEqual(['a.txt', 'b.txt']);
  });

  test('renames an entry to another capitalization of the same name', async () => {
    await fs.writeFile(harness.nativeAt('readme.md'), '');

    await harness.client.moveEntries({
      root,
      entries: [{ relativePath: 'readme.md', newRelativePath: 'README.md' }],
    });

    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['README.md']);
  });

  test('overwrites entry at new path', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), 'a');
    await fs.mkdir(harness.nativeAt('b.txt'));
    await fs.writeFile(harness.nativeAt('b.txt', 'old.txt'), '');

    await harness.client.moveEntries({
      root,
      entries: [{ relativePath: 'a.txt', newRelativePath: 'b.txt' }],
      overwrite: true,
    });

    await expect(fs.readFile(harness.nativeAt('b.txt'), 'utf8')).resolves.toBe('a');
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['b.txt']);
  });

  test('refuses overwriting folder containing entry', async () => {
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.writeFile(harness.nativeAt('dir', 'a.txt'), '');

    const response = await harness.client.moveEntries({
      root,
      entries: [{ relativePath: 'dir/a.txt', newRelativePath: 'dir' }],
      overwrite: true,
    });

    expect(response.failures).toMatchObject([
      { reason: MoveReason.OTHER, message: 'an entry cannot overwrite a folder containing it' },
    ]);
    await expect(fs.readdir(harness.nativeAt('dir'))).resolves.toEqual(['a.txt']);
  });

  test('renames case only when overwriting', async () => {
    await fs.writeFile(harness.nativeAt('readme.md'), 'a');

    await harness.client.moveEntries({
      root,
      entries: [{ relativePath: 'readme.md', newRelativePath: 'README.md' }],
      overwrite: true,
    });

    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual(['README.md']);
    await expect(fs.readFile(harness.nativeAt('README.md'), 'utf8')).resolves.toBe('a');
  });

  describe('outside root', () => {
    let outside: string;

    beforeEach(async () => {
      outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-outside-')));
    });

    afterEach(async () => {
      await fs.rm(outside, { recursive: true, force: true });
    });

    test('moves file and folder', async () => {
      await fs.writeFile(path.join(outside, 'a.txt'), 'a');
      await fs.mkdir(path.join(outside, 'dir'));
      await fs.writeFile(path.join(outside, 'dir', 'b.txt'), 'b');

      const response = await harness.client.moveEntries({
        root: '',
        entries: [
          { relativePath: toProtocolPath(path.join(outside, 'a.txt')), newRelativePath: `${root}/a.txt` },
          { relativePath: toProtocolPath(path.join(outside, 'dir')), newRelativePath: `${root}/nested/dir` },
        ],
      });

      expect(response.failures).toEqual([]);
      await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('a');
      await expect(fs.readFile(harness.nativeAt('nested', 'dir', 'b.txt'), 'utf8')).resolves.toBe('b');
      await expect(fs.readdir(outside)).resolves.toEqual([]);
    });

    test('reports failed entry by absolute path', async () => {
      await fs.writeFile(path.join(outside, 'a.txt'), 'new');
      await fs.writeFile(harness.nativeAt('a.txt'), 'old');
      const absolutePath = toProtocolPath(path.join(outside, 'a.txt'));

      const response = await harness.client.moveEntries({
        root: '',
        entries: [{ relativePath: absolutePath, newRelativePath: `${root}/a.txt` }],
      });

      expect(response.failures).toMatchObject([{ relativePath: absolutePath, reason: MoveReason.ALREADY_EXISTS }]);
      await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('old');
      await expect(fs.readFile(path.join(outside, 'a.txt'), 'utf8')).resolves.toBe('new');
    });

    test('overwrites file', async () => {
      await fs.writeFile(path.join(outside, 'a.txt'), 'new');
      await fs.writeFile(harness.nativeAt('a.txt'), 'old');

      await harness.client.moveEntries({
        root: '',
        entries: [{ relativePath: toProtocolPath(path.join(outside, 'a.txt')), newRelativePath: `${root}/a.txt` }],
        overwrite: true,
      });

      await expect(fs.readFile(harness.nativeAt('a.txt'), 'utf8')).resolves.toBe('new');
      await expect(fs.readdir(outside)).resolves.toEqual([]);
    });

    test('moves across file systems', async () => {
      await fs.mkdir(path.join(outside, 'dir'));
      await fs.writeFile(path.join(outside, 'dir', 'a.txt'), 'a');
      vi.spyOn(fs, 'rename').mockRejectedValueOnce(
        Object.assign(new Error('EXDEV: cross-device link not permitted'), { code: 'EXDEV' }),
      );

      const response = await harness.client.moveEntries({
        root: '',
        entries: [{ relativePath: toProtocolPath(path.join(outside, 'dir')), newRelativePath: `${root}/dir` }],
      });

      expect(response.failures).toEqual([]);
      await expect(fs.readFile(harness.nativeAt('dir', 'a.txt'), 'utf8')).resolves.toBe('a');
      await expect(fs.readdir(outside)).resolves.toEqual([]);
    });
  });
});

describe('DeleteEntries', () => {
  test('deletes a directory recursively', async () => {
    await fs.mkdir(harness.nativeAt('dir', 'nested'), { recursive: true });
    await fs.writeFile(harness.nativeAt('dir', 'nested', 'a.txt'), '');

    const response = await harness.client.deleteEntries({ root, relativePaths: ['dir'] });

    expect(response.failures).toEqual([]);
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual([]);
  });

  test.runIf(posix)('deletes a symbolic link and not what it references', async () => {
    await fs.mkdir(harness.nativeAt('dir'));
    await fs.writeFile(harness.nativeAt('dir', 'a.txt'), '');
    await fs.symlink(harness.nativeAt('dir'), harness.nativeAt('link'));

    await harness.client.deleteEntries({ root, relativePaths: ['link'] });

    await expect(fs.readdir(harness.nativeAt('dir'))).resolves.toEqual(['a.txt']);
  });

  test('reports failed entries and deletes others', async () => {
    await fs.writeFile(harness.nativeAt('a.txt'), '');
    await fs.writeFile(harness.nativeAt('b.txt'), '');

    const response = await harness.client.deleteEntries({ root, relativePaths: ['a.txt', 'missing', 'b.txt'] });

    expect(response.failures).toMatchObject([{ relativePath: 'missing', message: expect.stringContaining('ENOENT') }]);
    await expect(fs.readdir(harness.nativeAt())).resolves.toEqual([]);
  });
});

describe('polling', () => {
  beforeEach(async () => {
    await harness.close();
    await start(200);
  });

  test('reports a directory whose changes are not notified', async () => {
    await fs.mkdir(harness.nativeAt('node_modules', 'pkg'), { recursive: true });
    const call = harness.client.watchDirectories();
    const { seen } = collect(call.responses);
    await call.send({ root, relativePaths: ['node_modules/pkg'] });
    await expect.poll(() => directoryNames(seen, 'node_modules/pkg')).toEqual([]);

    await fs.writeFile(harness.nativeAt('node_modules', 'pkg', 'index.js'), '');

    await expect.poll(() => directoryNames(seen, 'node_modules/pkg')).toEqual(['index.js']);
    call.cancel();
  });

  test('falls back to polling a root that cannot be notified', async () => {
    const missing = `${root}/missing`;
    const abort = new AbortController();
    const roots = collect(harness.client.watchRoots({}, { signal: abort.signal }));
    const call = harness.client.watchFiles();
    const { seen } = collect(call.responses);

    await call.send({ root: missing, relativePaths: ['a.txt'] });
    await expect
      .poll(() => roots.seen.at(-1)?.roots)
      .toMatchObject([{ root: missing, mode: Mode.POLL, reason: Reason.OTHER }]);
    await expect.poll(() => fileHash(seen, 'a.txt')).toBe(FileReason.NOT_FOUND);

    await fs.mkdir(harness.nativeAt('missing'));
    await fs.writeFile(harness.nativeAt('missing', 'a.txt'), 'late');

    await expect.poll(() => fileHash(seen, 'a.txt')).toEqual(sha256('late'));
    call.cancel();
    abort.abort();
  });
});
