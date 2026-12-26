import { isUtf8 } from 'node:buffer';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DirectoryListing_Entry_Type as Type } from '../gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import {
  copyAtomically,
  isCaseInsensitive,
  isDirectory,
  isRespelling,
  listDirectory,
  refuseCopy,
  refuseExisting,
  refuseMove,
} from './directory';
import { toProtocolPath } from './path';

let root: string;

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-directory-')));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe('listDirectory', () => {
  test('lists the entries sorted by name with types', async () => {
    await fs.mkdir(path.join(root, 'b'));
    await fs.writeFile(path.join(root, 'a'), '');
    await fs.writeFile(path.join(root, 'C'), '');

    await expect(listDirectory(root, 10)).resolves.toEqual({
      entries: [
        { name: 'C', type: Type.FILE, targetAbsolutePath: '' },
        { name: 'a', type: Type.FILE, targetAbsolutePath: '' },
        { name: 'b', type: Type.DIRECTORY, targetAbsolutePath: '' },
      ],
      truncated: 0,
      skipped: 0,
    });
  });

  test('types a symbolic link by what it points to', async () => {
    await fs.mkdir(path.join(root, 'dir'));
    await fs.writeFile(path.join(root, 'file'), '');
    await fs.symlink(path.join(root, 'dir'), path.join(root, 'to-dir'), 'dir');
    await fs.symlink(path.join(root, 'file'), path.join(root, 'to-file'));
    await fs.symlink(path.join(root, 'missing'), path.join(root, 'to-missing'));

    const { entries } = await listDirectory(root, 10);

    expect(entries).toEqual([
      { name: 'dir', type: Type.DIRECTORY, targetAbsolutePath: '' },
      { name: 'file', type: Type.FILE, targetAbsolutePath: '' },
      { name: 'to-dir', type: Type.DIRECTORY, targetAbsolutePath: toProtocolPath(path.join(root, 'dir')) },
      { name: 'to-file', type: Type.FILE, targetAbsolutePath: toProtocolPath(path.join(root, 'file')) },
      { name: 'to-missing', type: Type.OTHER, targetAbsolutePath: toProtocolPath(path.join(root, 'missing')) },
    ]);
  });

  test('names symbolic link by what its own link names, unfollowed', async () => {
    await fs.mkdir(path.join(root, 'dir'));
    await fs.writeFile(path.join(root, 'dir', 'file'), '');
    await fs.symlink(path.join('dir', 'file'), path.join(root, 'first'));
    await fs.symlink('first', path.join(root, 'second'));

    const { entries } = await listDirectory(root, 10);

    expect(entries?.map((entry) => entry.targetAbsolutePath)).toEqual([
      '',
      toProtocolPath(path.join(root, 'dir', 'file')),
      toProtocolPath(path.join(root, 'first')),
    ]);
  });

  test('names broken symbolic link by what its own link names', async () => {
    await fs.symlink(path.join('gone', 'file'), path.join(root, 'broken'));

    const { entries } = await listDirectory(root, 10);

    expect(entries).toEqual([
      { name: 'broken', type: Type.OTHER, targetAbsolutePath: toProtocolPath(path.join(root, 'gone', 'file')) },
    ]);
  });

  test('names symbolic link deleted while listing by its own path', async () => {
    await fs.symlink('gone', path.join(root, 'link'));
    vi.spyOn(fs, 'readlink').mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));

    const { entries } = await listDirectory(root, 10);

    expect(entries).toEqual([
      { name: 'link', type: Type.OTHER, targetAbsolutePath: toProtocolPath(path.join(root, 'link')) },
    ]);
  });

  test('keeps the first entries up to the limit', async () => {
    for (const name of ['c', 'a', 'd', 'b']) {
      await fs.writeFile(path.join(root, name), '');
    }

    const listing = await listDirectory(root, 3);

    expect(listing.entries?.map((entry) => entry.name)).toEqual(['a', 'b', 'c']);
    expect(listing.truncated).toBe(1);
  });

  test('skips an entry whose name is not UTF-8', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'ok'), '');
    const bad = Buffer.concat([Buffer.from(`${root}${path.sep}bad-`), Buffer.from([0xff])]);
    const created = await fs
      .writeFile(bad, '')
      .then(() => true)
      .catch(() => false);
    const names = await fs.readdir(root, { encoding: 'buffer' });
    if (!created || names.every((name) => isUtf8(name))) {
      skip('the file system does not allow a non UTF-8 file name.');
    }

    await expect(listDirectory(root, 10)).resolves.toEqual({
      entries: [{ name: 'ok', type: Type.FILE, targetAbsolutePath: '' }],
      truncated: 0,
      skipped: 1,
    });
  });

  test('fails for a missing directory', async () => {
    await expect(listDirectory(path.join(root, 'missing'), 10)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('isDirectory', () => {
  test('returns true for directory and false for file and missing path', async () => {
    const file = path.join(root, 'file');
    await fs.writeFile(file, '');
    expect(await isDirectory(root)).toBe(true);
    expect(await isDirectory(file)).toBe(false);
    expect(await isDirectory(path.join(root, 'missing'))).toBe(false);
  });

  test.skipIf(process.platform === 'win32')('returns false for directory without permission to enter it', async () => {
    const locked = path.join(root, 'locked');
    await fs.mkdir(locked, { mode: 0o600 });
    expect(await isDirectory(locked)).toBe(false);
  });
});

describe('isCaseInsensitive', () => {
  test('finds entry under other spelling', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'readme.md'), '');
    if (!(await fs.stat(path.join(root, 'README.md')).catch(() => undefined))) {
      skip('The file system is case-sensitive.');
    }

    await expect(isCaseInsensitive(path.join(root, 'readme.md'))).resolves.toBe(true);
  });

  test('misses entry under other spelling', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'readme.md'), '');
    if (await fs.stat(path.join(root, 'README.md')).catch(() => undefined)) {
      skip('The file system is case-insensitive.');
    }

    await expect(isCaseInsensitive(path.join(root, 'readme.md'))).resolves.toBe(false);
  });

  test('misses entry of other spelling beside it', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'readme.md'), 'a');
    if (await fs.stat(path.join(root, 'README.md')).catch(() => undefined)) {
      skip('The file system is case-insensitive.');
    }
    await fs.writeFile(path.join(root, 'README.md'), 'b');

    await expect(isCaseInsensitive(path.join(root, 'readme.md'))).resolves.toBe(false);
  });
});

describe('isRespelling', () => {
  test('finds entry itself', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');

    await expect(isRespelling(path.join(root, 'a.txt'), path.join(root, 'a.txt'))).resolves.toBe(true);
  });

  test('finds entry itself spelled differently', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'readme.md'), '');
    if (!(await fs.stat(path.join(root, 'README.md')).catch(() => undefined))) {
      skip('The file system is case-sensitive.');
    }

    await expect(isRespelling(path.join(root, 'readme.md'), path.join(root, 'README.md'))).resolves.toBe(true);
  });

  test('misses other entry', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.writeFile(path.join(root, 'b.txt'), '');

    await expect(isRespelling(path.join(root, 'a.txt'), path.join(root, 'b.txt'))).resolves.toBe(false);
  });

  test.runIf(process.platform !== 'win32')('misses hard link of entry', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.link(path.join(root, 'a.txt'), path.join(root, 'b.txt'));

    await expect(isRespelling(path.join(root, 'a.txt'), path.join(root, 'b.txt'))).resolves.toBe(false);
  });

  test('misses missing destination', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');

    await expect(isRespelling(path.join(root, 'a.txt'), path.join(root, 'b.txt'))).resolves.toBe(false);
  });
});

describe('refuseExisting', () => {
  test('accepts a missing path', async () => {
    await expect(refuseExisting(path.join(root, 'missing'), 'missing')).resolves.toBeUndefined();
    await expect(refuseExisting(path.join(root, 'missing'), 'empty')).resolves.toBeUndefined();
  });

  test('accepts an empty directory only when acceptable is empty', async () => {
    await fs.mkdir(path.join(root, 'empty'));
    await expect(refuseExisting(path.join(root, 'empty'), 'empty')).resolves.toBeUndefined();
    await expect(refuseExisting(path.join(root, 'empty'), 'missing')).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
  });

  test('refuses a directory with entries', async () => {
    await fs.mkdir(path.join(root, 'full'));
    await fs.writeFile(path.join(root, 'full', 'file'), '');
    await expect(refuseExisting(path.join(root, 'full'), 'empty')).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
    await expect(refuseExisting(path.join(root, 'full'), 'missing')).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
  });

  test('refuses a file', async () => {
    await fs.writeFile(path.join(root, 'file'), '');
    await expect(refuseExisting(path.join(root, 'file'), 'empty')).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
    await expect(refuseExisting(path.join(root, 'file'), 'missing')).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
  });
});

describe('refuseCopy', () => {
  test('accepts missing destination', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');

    for (const overwrite of [false, true]) {
      await expect(refuseCopy(path.join(root, 'a.txt'), path.join(root, 'b.txt'), overwrite)).resolves.toBeUndefined();
    }
  });

  test('refuses existing destination', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.mkdir(path.join(root, 'b'));

    await expect(refuseCopy(path.join(root, 'a.txt'), path.join(root, 'b'), false)).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
  });

  test('refuses entry itself spelled differently', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'readme.md'), '');
    if (!(await fs.stat(path.join(root, 'README.md')).catch(() => undefined))) {
      skip('The file system is case-sensitive.');
    }

    await expect(refuseCopy(path.join(root, 'readme.md'), path.join(root, 'README.md'), false)).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
  });

  test('accepts existing destination when overwriting', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.mkdir(path.join(root, 'b'));

    await expect(refuseCopy(path.join(root, 'a.txt'), path.join(root, 'b'), true)).resolves.toBeUndefined();
  });

  test('refuses overwriting entry itself', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');

    await expect(refuseCopy(path.join(root, 'a.txt'), path.join(root, 'a.txt'), true)).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('refuses overwriting folder containing entry', async () => {
    await fs.mkdir(path.join(root, 'dir'));
    await fs.writeFile(path.join(root, 'dir', 'a.txt'), '');

    await expect(refuseCopy(path.join(root, 'dir', 'a.txt'), path.join(root, 'dir'), true)).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('refuses folder into itself', async () => {
    await fs.mkdir(path.join(root, 'dir'));

    for (const overwrite of [false, true]) {
      await expect(
        refuseCopy(path.join(root, 'dir'), path.join(root, 'dir', 'nested', 'copy'), overwrite),
      ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    }
  });

  test('fails for missing entry', async () => {
    await expect(refuseCopy(path.join(root, 'missing'), path.join(root, 'b'), false)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });
});

describe('copyAtomically', () => {
  test('copies file and creates parent directories', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), 'a');

    await copyAtomically(path.join(root, 'a.txt'), path.join(root, 'nested', 'dir', 'a.txt'), false);

    await expect(fs.readFile(path.join(root, 'nested', 'dir', 'a.txt'), 'utf8')).resolves.toBe('a');
    await expect(fs.readFile(path.join(root, 'a.txt'), 'utf8')).resolves.toBe('a');
  });

  test('copies folder recursively', async () => {
    await fs.mkdir(path.join(root, 'dir', 'nested'), { recursive: true });
    await fs.writeFile(path.join(root, 'dir', 'nested', 'a.txt'), 'a');

    await copyAtomically(path.join(root, 'dir'), path.join(root, 'copy'), false);

    await expect(fs.readFile(path.join(root, 'copy', 'nested', 'a.txt'), 'utf8')).resolves.toBe('a');
  });

  test.runIf(process.platform !== 'win32')('copies symbolic link as link', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.symlink('a.txt', path.join(root, 'link'));

    await copyAtomically(path.join(root, 'link'), path.join(root, 'copy'), false);

    await expect(fs.readlink(path.join(root, 'copy'))).resolves.toBe('a.txt');
  });

  test('replaces destination when overwriting', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), 'a');
    await fs.mkdir(path.join(root, 'b'));
    await fs.writeFile(path.join(root, 'b', 'old.txt'), '');

    await copyAtomically(path.join(root, 'a.txt'), path.join(root, 'b'), true);

    await expect(fs.readFile(path.join(root, 'b'), 'utf8')).resolves.toBe('a');
    await expect(fs.readdir(root)).resolves.toEqual(['a.txt', 'b']);
  });

  test('keeps destination when rename fails', async () => {
    await fs.mkdir(path.join(root, 'a'));
    await fs.writeFile(path.join(root, 'a', 'new.txt'), '');
    await fs.mkdir(path.join(root, 'b'));
    await fs.writeFile(path.join(root, 'b', 'old.txt'), '');

    await expect(copyAtomically(path.join(root, 'a'), path.join(root, 'b'), false)).rejects.toThrow();

    await expect(fs.readdir(path.join(root, 'b'))).resolves.toEqual(['old.txt']);
    await expect(fs.readdir(root)).resolves.toEqual(['a', 'b']);
  });

  test('leaves nothing for missing entry', async () => {
    await expect(copyAtomically(path.join(root, 'missing'), path.join(root, 'copy'), false)).rejects.toThrow();

    await expect(fs.readdir(root)).resolves.toEqual([]);
  });
});

describe('refuseMove', () => {
  test('accepts missing destination', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');

    for (const overwrite of [false, true]) {
      await expect(refuseMove(path.join(root, 'a.txt'), path.join(root, 'b.txt'), overwrite)).resolves.toBeUndefined();
    }
  });

  test('refuses existing destination', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.mkdir(path.join(root, 'b'));

    await expect(refuseMove(path.join(root, 'a.txt'), path.join(root, 'b'), false)).rejects.toMatchObject({
      code: Code.ALREADY_EXISTS,
    });
  });

  test('accepts entry itself spelled differently', async ({ skip }) => {
    await fs.writeFile(path.join(root, 'readme.md'), '');
    if (!(await fs.stat(path.join(root, 'README.md')).catch(() => undefined))) {
      skip('The file system is case-sensitive.');
    }

    for (const overwrite of [false, true]) {
      await expect(
        refuseMove(path.join(root, 'readme.md'), path.join(root, 'README.md'), overwrite),
      ).resolves.toBeUndefined();
    }
  });

  test('accepts existing destination when overwriting', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.mkdir(path.join(root, 'b'));

    await expect(refuseMove(path.join(root, 'a.txt'), path.join(root, 'b'), true)).resolves.toBeUndefined();
  });

  test('accepts entry itself when overwriting', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');

    await expect(refuseMove(path.join(root, 'a.txt'), path.join(root, 'a.txt'), true)).resolves.toBeUndefined();
  });

  test.runIf(process.platform !== 'win32')('refuses overwriting hard link of entry', async () => {
    await fs.writeFile(path.join(root, 'a.txt'), '');
    await fs.link(path.join(root, 'a.txt'), path.join(root, 'b.txt'));

    await expect(refuseMove(path.join(root, 'a.txt'), path.join(root, 'b.txt'), true)).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('refuses overwriting folder containing entry', async () => {
    await fs.mkdir(path.join(root, 'dir'));
    await fs.writeFile(path.join(root, 'dir', 'a.txt'), '');

    await expect(refuseMove(path.join(root, 'dir', 'a.txt'), path.join(root, 'dir'), true)).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('refuses folder into itself', async () => {
    await fs.mkdir(path.join(root, 'dir'));

    for (const overwrite of [false, true]) {
      await expect(
        refuseMove(path.join(root, 'dir'), path.join(root, 'dir', 'nested', 'moved'), overwrite),
      ).rejects.toMatchObject({ code: Code.INVALID_ARGUMENT });
    }
  });

  test('accepts folder into sibling', async () => {
    await fs.mkdir(path.join(root, 'dir'));
    await fs.mkdir(path.join(root, 'dir2'));

    await expect(refuseMove(path.join(root, 'dir'), path.join(root, 'dir2', 'dir'), false)).resolves.toBeUndefined();
  });

  test('refuses mount point', async () => {
    await fs.mkdir(path.join(root, 'volume'));
    const lstat = fs.lstat;
    vi.spyOn(fs, 'lstat').mockImplementation(async (file, options) => {
      const stats = await lstat(file, { bigint: true });
      return file === path.join(root, 'volume') && options?.bigint
        ? { ...stats, dev: stats.dev + 1n }
        : lstat(file, options);
    });

    await expect(refuseMove(path.join(root, 'volume'), path.join(root, 'moved'), false)).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
      message: 'a mount point cannot be moved',
    });
  });

  test('fails for missing entry', async () => {
    await expect(refuseMove(path.join(root, 'missing'), path.join(root, 'b'), false)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });
});
