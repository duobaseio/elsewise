import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { MiB } from './files';
import {
  requireAcceptable,
  requirePart,
  requirePlugin,
  requireReadme,
  requireSize,
  requireText,
  requireUniversal,
} from './validation';

let folder: string;

function write(name: string, content: string | Uint8Array = ''): string {
  const file = path.join(folder, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-validation-test-'));
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('requirePlugin', () => {
  test('accepts a folder with a package.json and a manifest.json', () => {
    write('package.json');
    write('manifest.json');

    expect(() => requirePlugin(folder)).not.toThrow();
  });

  test.each([
    ['package.json', 'manifest.json'],
    ['manifest.json', 'package.json'],
  ])('refuses a folder with only a %s', (existing, missing) => {
    write(existing);

    expect(() => requirePlugin(folder)).toThrow(`There is no plugin in ${folder}: it has no ${missing}.`);
  });
});

describe('requireReadme', () => {
  test('accepts text', () => {
    expect(() => requireReadme(write('README.md', '# Git'))).not.toThrow();
  });

  test.each(['', ' \n'])('refuses %j', (content) => {
    expect(() => requireReadme(write('README.md', content))).toThrow('README.md is blank.');
  });

  test('refuses more than 1 MiB', () => {
    expect(() => requireReadme(write('README.md', 'a'.repeat(MiB)))).not.toThrow();
    expect(() => requireReadme(write('README.md', 'a'.repeat(MiB + 1)))).toThrow('accepts at most 1.0 MiB.');
  });
});

describe('requireText', () => {
  test('accepts UTF-8 of the most bytes', () => {
    expect(() => requireText(write('manifest.json', 'Café'), 5)).not.toThrow();
  });

  test('refuses a missing file', () => {
    expect(() => requireText(path.join(folder, 'manifest.json'), 5)).toThrow('manifest.json does not exist.');
  });

  test('refuses more than the most bytes', () => {
    expect(() => requireText(write('manifest.json', 'Cafés'), 5)).toThrow('manifest.json is 0.0 KiB.');
  });

  test('refuses another encoding', () => {
    const file = write('manifest.json', Buffer.from('Café', 'latin1'));

    expect(() => requireText(file, 5)).toThrow('manifest.json is not UTF-8.');
  });
});

describe('requirePart', () => {
  beforeEach(() => {
    write('frontend/lib/main.js');
  });

  test.each([undefined, 'lib/main.js', './lib/main.js'])('accepts the main %s', (main) => {
    expect(() => requirePart(path.join(folder, 'frontend'), main)).not.toThrow();
  });

  test.each(['main.js', 'lib', 'lib/Main.js', '../manifest.json'])('refuses the main %s', (main) => {
    write('manifest.json');

    expect(() => requirePart(path.join(folder, 'frontend'), main)).toThrow(`frontend has no file ${main}.`);
  });

  test('refuses a missing folder', () => {
    expect(() => requirePart(path.join(folder, 'daemon'), undefined)).toThrow('daemon does not exist.');
  });
});

describe('requireAcceptable', () => {
  test.each(['.env', '.ENV', '.env.local', '.env.example.local', '.envrc', '.netrc', '.npmrc'])(
    'refuses %s',
    (name) => {
      write(`frontend/config/${name}`);

      expect(() => requireAcceptable(folder, 'frontend.tgz')).toThrow(
        `frontend.tgz would hold ${path.join('frontend', 'config', name)}, which may have secrets`,
      );
    },
  );

  test.each(['.env.example', 'env.js', 'npmrc'])('accepts %s', (name) => {
    write(`frontend/config/${name}`);

    expect(() => requireAcceptable(folder, 'frontend.tgz')).not.toThrow();
  });

  test('refuses a link', () => {
    fs.symlinkSync(write('README.md'), path.join(folder, 'linked.md'));

    expect(() => requireAcceptable(folder, 'frontend.tgz')).toThrow('linked.md is a link');
  });

  test('refuses paths that differ only in case', ({ skip }) => {
    write('icons/git.svg');
    write('icons/Git.svg');
    skip(fs.readdirSync(path.join(folder, 'icons')).length === 1, 'the file system ignores case');

    expect(() => requireAcceptable(folder, 'frontend.tgz')).toThrow('which are the same path on some file systems.');
  });

  test('refuses more than 10,000 files and folders', { timeout: 30_000 }, () => {
    for (let index = 0; index < 10_000; index++) {
      write(`${index}.svg`);
    }
    expect(() => requireAcceptable(folder, 'frontend.tgz')).not.toThrow();

    write('one-more.svg');
    expect(() => requireAcceptable(folder, 'frontend.tgz')).toThrow('frontend.tgz has 10001 files and folders.');
  });
});

describe('requireUniversal', () => {
  test('refuses native code', () => {
    write('daemon/main.js');
    expect(() => requireUniversal(folder, 'daemon-universal.tgz')).not.toThrow();

    const native = path.relative(folder, write('daemon/watcher.node'));
    expect(() => requireUniversal(folder, 'daemon-universal.tgz')).toThrow(`would hold ${native}, which only runs on`);
  });
});

describe('requireSize', () => {
  test('refuses more than 100 MiB', async () => {
    const file = write('frontend.tgz');
    fs.truncateSync(file, 100 * MiB + 1);

    await expect(requireSize(file)).rejects.toThrow('frontend.tgz is 100.0 MiB.');
  });

  test('refuses more than 250 MiB once unpacked', async () => {
    const file = write('frontend.tgz', Buffer.concat(Array(250).fill(gzipSync(Buffer.alloc(MiB)))));
    await expect(requireSize(file)).resolves.toBeUndefined();

    fs.appendFileSync(file, gzipSync('a'));
    await expect(requireSize(file)).rejects.toThrow('frontend.tgz unpacks to 250.0 MiB.');
  });
});
