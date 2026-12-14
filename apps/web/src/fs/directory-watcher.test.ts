import { create, type MessageInitShape } from '@bufbuild/protobuf';
import type { Client } from '@elsewise/transport';
import { describe, expect, test } from 'vitest';
import {
  DirectoryListing_Entry_Type,
  type FileSystemService,
  GetDirectoryResponseSchema,
  type WatchDirectoriesRequestSchema,
  type WatchDirectoriesResponse,
  WatchDirectoriesResponseSchema,
} from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { DirectoryWatcher, type DirectoryWatcherModel, type DirectoryWatcherSnapshot } from './directory-watcher';

// A model that keeps its paths in a set, and a stream that sends what `respond` is given, hiding `hidden` names.
function fake(restored: DirectoryWatcherSnapshot = { expanded: [], selected: [] }, hidden: readonly string[] = []) {
  const paths = new Set<string>(['stale.ts']);
  const selected = new Set<string>();
  const expanded = new Set<string>();
  const snapshots: DirectoryWatcherSnapshot[] = [];
  const symlinks: Record<string, string>[] = [];
  let created: DirectoryWatcher | undefined;
  let expansion: ((path: string, expanded: boolean) => void) | undefined;
  const expansions: string[] = [];
  const model = {
    batch: (operations) => {
      for (const operation of operations) {
        if (operation.type === 'add') {
          if (paths.has(operation.path)) {
            throw new Error(`Path already exists: "${operation.path}"`);
          }
          paths.add(operation.path);
        } else if (operation.type === 'remove') {
          if (!paths.has(operation.path)) {
            throw new Error(`Path does not exist: "${operation.path}"`);
          }
          for (const path of [...paths].filter((path) => path.startsWith(operation.path))) {
            paths.delete(path);
          }
        }
      }
    },
    resetPaths: (
      next: readonly string[] | { preparedInput: unknown },
      options?: { initialExpandedPaths?: readonly string[] },
    ) => {
      paths.clear();
      for (const path of 'preparedInput' in next ? [] : next) {
        paths.add(path);
      }
      expanded.clear();
      for (const path of options?.initialExpandedPaths ?? []) {
        expanded.add(path);
      }
      if (created !== undefined) {
        snapshots.push(created.snapshot());
      }
    },
    getItem: (path: string) => {
      if (!paths.has(path)) {
        return null;
      }

      const item = {
        deselect: () => {
          selected.delete(path);
        },
        focus: () => {},
        getPath: () => path,
        isFocused: () => false,
        isSelected: () => selected.has(path),
        select: () => {
          selected.add(path);
        },
        toggleSelect: () => {},
      };
      return path.endsWith('/')
        ? {
            ...item,
            collapse: () => {
              expanded.delete(path);
              expansion?.(path, false);
            },
            expand: () => {
              expansions.push(path);
              expanded.add(path);
              expansion?.(path, true);
            },
            isDirectory: () => true as const,
            isExpanded: () => expanded.has(path),
            toggle: () => {},
          }
        : { ...item, isDirectory: () => false as const };
    },
    getSelectedPaths: () => [...selected],
    setSymlinks: (next) => {
      symlinks.push(Object.fromEntries(next));
    },
    onExpansion: (listener) => {
      expansion = listener;
      return () => {
        expansion = undefined;
      };
    },
  } satisfies DirectoryWatcherModel;

  const sent: MessageInitShape<typeof WatchDirectoriesRequestSchema>[] = [];
  const pending: WatchDirectoriesResponse[] = [];
  let wake: (() => void) | undefined;
  let cancelled = false;
  let failure: Error | undefined;
  const call = {
    send: async (request: MessageInitShape<typeof WatchDirectoriesRequestSchema>) => {
      sent.push(request);
    },
    close() {},
    cancel() {
      cancelled = true;
      wake?.();
    },
    responses: (async function* () {
      while (!cancelled) {
        if (failure !== undefined) {
          throw failure;
        }

        const next = pending.shift();
        if (next) {
          yield next;
        } else {
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
      }
    })(),
    finished: new Promise<void>(() => {}),
  };

  const listable = new Map<string, readonly string[]>();
  const listed: string[] = [];
  const getDirectory: Client<typeof FileSystemService>['getDirectory'] = async ({ relativePath = '' }) => {
    listed.push(relativePath);
    const names = listable.get(relativePath);
    if (names === undefined) {
      throw new Error(`cannot list ${relativePath}`);
    }
    return create(GetDirectoryResponseSchema, {
      listing: {
        entries: names.map((name) => ({
          name: name.replace(/\/$/, ''),
          type: name.endsWith('/') ? DirectoryListing_Entry_Type.DIRECTORY : DirectoryListing_Entry_Type.FILE,
        })),
      },
    });
  };
  const watcher = new DirectoryWatcher(
    '/repo',
    model,
    { watchDirectories: () => call, getDirectory } as unknown as Client<typeof FileSystemService>,
    restored,
    hidden,
  );
  created = watcher;
  return {
    watcher,
    sent,
    paths: () => [...paths].sort(),
    selected: () => [...selected],
    expanded: () => [...expanded],
    rename(from: string, to: string) {
      paths.delete(from);
      paths.add(to);
    },
    snapshots: () => snapshots,
    symlinks: () => symlinks,
    cancelled: () => cancelled,
    expansions: () => expansions,
    fail(error: Error) {
      failure = error;
      wake?.();
    },
    listed,
    list(directory: string, names: readonly string[]) {
      listable.set(directory, names);
    },
    expand(path: string, open: boolean) {
      if (open) {
        expanded.add(path);
      } else {
        expanded.delete(path);
      }
      expansion?.(path, open);
    },
    respond(response: WatchDirectoriesResponse) {
      pending.push(response);
      wake?.();
    },
  };
}

function unavailable(directory: string) {
  return create(WatchDirectoriesResponseSchema, { relativePath: directory, state: { case: 'unavailable', value: {} } });
}

// A listing of `directory`, where a trailing `/` marks a folder and `targets` holds what a symbolic link leads to.
function listing(directory: string, names: string[], targets: Record<string, string> = {}) {
  return create(WatchDirectoriesResponseSchema, {
    relativePath: directory,
    state: {
      case: 'listing',
      value: {
        entries: names.map((name) => ({
          name: name.replace(/\/$/, ''),
          type: name.endsWith('/') ? DirectoryListing_Entry_Type.DIRECTORY : DirectoryListing_Entry_Type.FILE,
          targetAbsolutePath: targets[name] ?? '',
        })),
      },
    },
  });
}

describe('DirectoryWatcher', () => {
  test('watches root', () => {
    const { sent, paths } = fake();

    expect(sent).toEqual([{ root: '/repo', relativePaths: [''] }]);
    expect(paths()).toEqual([]);
  });

  test('adds listed entries', async () => {
    const { respond, paths } = fake();

    respond(listing('', ['src/', 'README.md']));

    await expect.poll(paths).toEqual(['README.md', 'src/']);
  });

  test('removes entries gone from listing', async () => {
    const { respond, paths } = fake();
    respond(listing('', ['src/', 'README.md']));
    await expect.poll(paths).toEqual(['README.md', 'src/']);

    respond(listing('', ['src/']));

    await expect.poll(paths).toEqual(['src/']);
  });

  test('skips entries tree already has', async () => {
    const { respond, paths, rename } = fake();
    respond(listing('', ['a.ts', 'c.ts']));
    await expect.poll(paths).toEqual(['a.ts', 'c.ts']);
    rename('a.ts', 'b.ts');

    respond(listing('', ['b.ts', 'd.ts']));

    await expect.poll(paths).toEqual(['b.ts', 'd.ts']);
  });

  test('hides name at any depth', async () => {
    const { respond, paths, expand } = fake(undefined, ['.git', '*.pyc', 'cache?']);
    respond(listing('', ['.git/', '.github/', 'main.pyc', 'cache1/', 'cache12/', 'src/']));
    await expect.poll(paths).toEqual(['.github/', 'cache12/', 'src/']);

    expand('src/', true);
    respond(listing('src', ['.git/', 'lib.pyc', 'lib.py']));

    await expect.poll(paths).toEqual(['.github/', 'cache12/', 'src/', 'src/lib.py']);
  });

  test('hides path from root', async () => {
    const { respond, paths, expand } = fake(undefined, ['src/gen', '/root.txt', 'packages/*/dist', '**/build']);
    respond(listing('', ['packages/', 'root.txt', 'src/']));
    await expect.poll(paths).toEqual(['packages/', 'src/']);

    expand('src/', true);
    respond(listing('src', ['gen/', 'root.txt', 'build/']));
    expand('packages/', true);
    respond(listing('packages', ['a/']));
    expand('packages/a/', true);
    respond(listing('packages/a', ['dist/', 'src/']));

    await expect.poll(paths).toEqual(['packages/', 'packages/a/', 'packages/a/src/', 'src/', 'src/root.txt']);
  });

  test('hides folders only by trailing slash', async () => {
    const { respond, paths } = fake(undefined, ['out/', '{dist,tmp}']);

    respond(listing('', ['out/', 'out', 'dist', 'tmp/', 'src/']));

    await expect.poll(paths).toEqual(['out', 'src/']);
  });

  test('hides leading exclamation mark literally', async () => {
    const { respond, paths } = fake(undefined, ['/!keep', '!src']);

    respond(listing('', ['!keep', '!src/', 'keep', 'src/']));

    await expect.poll(paths).toEqual(['keep', 'src/']);
  });

  test('stops watching remembered folder now hidden', async () => {
    const { respond, paths, sent } = fake({ expanded: ['node_modules/'], selected: [] }, ['node_modules']);

    respond(listing('', ['node_modules/', 'src/']));
    respond(listing('node_modules', ['react/']));

    await expect.poll(paths).toEqual(['src/']);
    expect(sent.at(-1)).toEqual({ root: '/repo', relativePaths: [''] });
  });

  test('sets symbolic links with targets', async () => {
    const { respond, symlinks } = fake();

    respond(listing('', ['lib/', 'CLAUDE.md', 'README.md'], { 'lib/': '/else/lib', 'CLAUDE.md': '/repo/AGENTS.md' }));

    await expect.poll(symlinks).toEqual([{ 'lib/': '/else/lib', 'CLAUDE.md': '/repo/AGENTS.md' }]);
  });

  test('sets symbolic links again once target changes', async () => {
    const { respond, symlinks } = fake();
    respond(listing('', ['CLAUDE.md'], { 'CLAUDE.md': '/repo/AGENTS.md' }));
    await expect.poll(symlinks).toHaveLength(1);

    respond(listing('', ['CLAUDE.md'], { 'CLAUDE.md': '/repo/README.md' }));

    await expect.poll(() => symlinks().at(-1)).toEqual({ 'CLAUDE.md': '/repo/README.md' });
  });

  test('keeps symbolic links on unchanged listing', async () => {
    const { respond, paths, symlinks } = fake();
    respond(listing('', ['CLAUDE.md'], { 'CLAUDE.md': '/repo/AGENTS.md' }));
    await expect.poll(symlinks).toHaveLength(1);

    respond(listing('', ['CLAUDE.md', 'new.ts'], { 'CLAUDE.md': '/repo/AGENTS.md' }));

    await expect.poll(paths).toEqual(['CLAUDE.md', 'new.ts']);
    expect(symlinks()).toHaveLength(1);
  });

  test('forgets symbolic links under removed folder', async () => {
    const { respond, expand, symlinks } = fake();
    respond(listing('', ['src/']));
    expand('src/', true);
    respond(listing('src', ['link.ts'], { 'link.ts': '/repo/a.ts' }));
    await expect.poll(() => symlinks().at(-1)).toEqual({ 'src/link.ts': '/repo/a.ts' });

    respond(listing('', []));

    await expect.poll(() => symlinks().at(-1)).toEqual({});
  });

  test('leaves out hidden symbolic links', async () => {
    const { respond, symlinks } = fake(undefined, ['.env']);

    respond(listing('', ['.env', 'a.ts'], { '.env': '/secrets/.env', 'a.ts': '/repo/b.ts' }));

    await expect.poll(() => symlinks().at(-1)).toEqual({ 'a.ts': '/repo/b.ts' });
  });

  test('watches opened folder until closed', () => {
    const { expand, sent } = fake();

    expand('src/', true);
    expand('src/', false);

    expect(sent.map((request) => request.relativePaths)).toEqual([[''], ['', 'src'], ['']]);
  });

  test('adds children under folder', async () => {
    const { respond, paths, expand } = fake();
    respond(listing('', ['src/']));
    await expect.poll(paths).toEqual(['src/']);
    expand('src/', true);

    respond(listing('src', ['main.ts', 'lib/']));

    await expect.poll(paths).toEqual(['src/', 'src/lib/', 'src/main.ts']);
  });

  test('relists recreated folder', async () => {
    const { respond, paths, expand } = fake();
    respond(listing('', ['src/']));
    await expect.poll(paths).toEqual(['src/']);
    expand('src/', true);
    respond(listing('src', ['main.ts']));
    respond(listing('', []));
    await expect.poll(paths).toEqual([]);

    respond(listing('', ['src/']));
    respond(listing('src', ['main.ts']));

    await expect.poll(paths).toEqual(['src/', 'src/main.ts']);
  });

  test('clears unavailable root', async () => {
    const { respond, paths } = fake();
    respond(listing('', ['src/']));
    await expect.poll(paths).toEqual(['src/']);

    respond(create(WatchDirectoriesResponseSchema, { relativePath: '', state: { case: 'unavailable', value: {} } }));

    await expect.poll(paths).toEqual([]);
  });

  test('watches remembered folders', () => {
    const { sent } = fake({ expanded: ['src/', 'src/lib/'], selected: [] });

    expect(sent).toEqual([{ root: '/repo', relativePaths: ['', 'src', 'src/lib'] }]);
  });

  test('waits for remembered folders', async () => {
    const { respond, paths } = fake({ expanded: ['src/'], selected: [] });

    respond(listing('', ['src/']));
    await new Promise((resolve) => setTimeout(resolve));

    expect(paths()).toEqual([]);
  });

  test('restores remembered folders in one reset', async () => {
    const { respond, paths, expanded } = fake({ expanded: ['src/', 'src/lib/'], selected: [] });

    respond(listing('', ['src/']));
    respond(listing('src', ['lib/']));
    respond(listing('src/lib', ['a.ts']));

    await expect.poll(paths).toEqual(['src/', 'src/lib/', 'src/lib/a.ts']);
    expect(expanded()).toEqual(['src/', 'src/lib/']);
  });

  test('selects remembered path', async () => {
    const { respond, selected } = fake({ expanded: ['src/'], selected: ['src/main.ts'] });

    respond(listing('', ['src/']));
    respond(listing('src', ['main.ts']));

    await expect.poll(selected).toEqual(['src/main.ts']);
  });

  test('stops watching missing remembered folders', async () => {
    const { respond, sent, watcher } = fake({ expanded: ['gone/', 'src/'], selected: [] });

    respond(listing('', ['src/']));
    respond(listing('src', []));
    respond(
      create(WatchDirectoriesResponseSchema, { relativePath: 'gone', state: { case: 'unavailable', value: {} } }),
    );

    await expect.poll(() => sent.at(-1)?.relativePaths).toEqual(['', 'src']);
    expect(watcher.snapshot()).toEqual({ expanded: ['src/'], selected: [] });
  });

  test('forgets remembered selection gone from listing', async () => {
    const { respond, paths, snapshots } = fake({ expanded: [], selected: ['gone.ts'] });

    respond(listing('', ['src/']));
    await expect.poll(paths).toEqual(['src/']);

    expect(snapshots().at(-1)?.selected).toEqual([]);
  });

  test('ignores listing of unwatched folder', async () => {
    const { respond, sent, paths } = fake({ expanded: ['gone/'], selected: [] });
    respond(listing('', ['src/']));
    respond(unavailable('gone'));
    await expect.poll(() => sent.at(-1)?.relativePaths).toEqual(['']);

    respond(listing('gone', ['a.ts']));
    respond(listing('', ['src/', 'README.md']));

    await expect.poll(paths).toEqual(['README.md', 'src/']);
  });

  test('waits for unavailable root', async () => {
    const { respond, paths, expanded } = fake({ expanded: ['src/'], selected: [] });

    respond(unavailable(''));
    respond(listing('src', ['a.ts']));
    respond(listing('', ['src/']));

    await expect.poll(paths).toEqual(['src/', 'src/a.ts']);
    expect(expanded()).toEqual(['src/']);
  });

  test('keeps folders under unavailable folder', async () => {
    const { respond, paths, sent, watcher } = fake({ expanded: ['src/', 'src/lib/'], selected: [] });

    respond(listing('', ['src/']));
    respond(unavailable('src'));
    respond(unavailable('src/lib'));

    await expect.poll(paths).toEqual(['src/']);
    expect(sent).toHaveLength(1);
    expect(watcher.snapshot()).toEqual({ expanded: ['src/', 'src/lib/'], selected: [] });
  });

  test('reports remembered state until restored', () => {
    const { watcher } = fake({ expanded: ['src/'], selected: ['src/a.ts'] });

    expect(watcher.snapshot()).toEqual({ expanded: ['src/'], selected: ['src/a.ts'] });
  });

  test('cancels stream on dispose', () => {
    const { watcher, cancelled } = fake();

    watcher.dispose();

    expect(cancelled()).toBe(true);
  });
});

describe('reveal', () => {
  test('lists folders at once and opens them', async () => {
    const { watcher, respond, list, listed, sent, paths, expansions } = fake();
    list('', ['src/']);
    list('src', ['lib/']);
    list('src/lib', ['a.ts']);
    respond(listing('', ['src/']));

    await expect(watcher.reveal('src/lib/a.ts')).resolves.toBe(true);

    expect(listed).toEqual(['', 'src', 'src/lib']);
    expect(paths()).toEqual(['src/', 'src/lib/', 'src/lib/a.ts']);
    expect(expansions()).toEqual(['src/', 'src/lib/']);
    expect(sent.map((request) => request.relativePaths)).toEqual([[''], ['', 'src', 'src/lib']]);
  });

  test('takes watched listing of revealed folder', async () => {
    const { watcher, respond, list, paths } = fake();
    list('', ['src/']);
    list('src', ['a.ts']);
    respond(listing('', ['src/']));
    await watcher.reveal('src/a.ts');

    respond(listing('src', ['a.ts']));
    respond(listing('src', ['a.ts', 'b.ts']));

    await expect.poll(paths).toEqual(['src/', 'src/a.ts', 'src/b.ts']);
  });

  test('adds path that open folder lacks', async () => {
    const { watcher, respond, expand, list, paths } = fake();
    list('', ['src/']);
    list('src', ['a.ts', 'b.ts']);
    respond(listing('', ['src/']));
    await expect.poll(paths).toEqual(['src/']);
    expand('src/', true);
    respond(listing('src', ['a.ts']));
    await expect.poll(paths).toEqual(['src/', 'src/a.ts']);

    await expect(watcher.reveal('src/b.ts')).resolves.toBe(true);

    expect(paths()).toEqual(['src/', 'src/a.ts', 'src/b.ts']);
  });

  test('waits for restore', async () => {
    const { watcher, respond, list, listed } = fake({ expanded: ['src/'], selected: [] });
    list('', ['src/']);
    list('src', ['a.ts']);
    const revealed = watcher.reveal('src/a.ts');
    await new Promise((resolve) => setTimeout(resolve));
    expect(listed).toEqual([]);

    respond(listing('', ['src/']));
    respond(listing('src', ['a.ts']));

    await expect(revealed).resolves.toBe(true);
  });

  test('keeps folder closed', async () => {
    const { watcher, respond, list, sent, expansions } = fake();
    list('', ['src/']);
    respond(listing('', ['src/']));

    await expect(watcher.reveal('src/')).resolves.toBe(true);
    expect(sent).toHaveLength(1);
    expect(expansions()).toEqual([]);
  });

  test('leaves tree as it was for missing path', async () => {
    const { watcher, respond, list, sent, paths, expansions } = fake();
    list('', ['src/']);
    list('src', ['lib/', 'x.ts']);
    list('src/lib', []);
    respond(listing('', ['src/']));

    await expect(watcher.reveal('src/lib/a.ts')).resolves.toBe(false);

    expect(paths()).toEqual(['src/']);
    expect(expansions()).toEqual([]);
    expect(sent).toHaveLength(1);
  });

  test('returns false under missing folder', async () => {
    const { watcher, respond, list } = fake();
    list('', ['src/']);
    respond(listing('', ['src/']));

    await expect(watcher.reveal('gone/a.ts')).resolves.toBe(false);
  });

  test('returns false for hidden path', async () => {
    const { watcher, respond, list } = fake(undefined, ['node_modules']);
    list('', ['node_modules/', 'src/']);
    list('node_modules', ['a/']);
    list('node_modules/a', ['index.js']);
    respond(listing('', ['node_modules/', 'src/']));

    await expect(watcher.reveal('node_modules/a/index.js')).resolves.toBe(false);
  });

  test('throws for listed folder that cannot be listed', async () => {
    const { watcher, respond, list } = fake();
    list('', ['src/']);
    respond(listing('', ['src/']));

    await expect(watcher.reveal('src/a.ts')).rejects.toThrow('cannot list src');
  });

  test('returns false for unavailable root', async () => {
    const { watcher, respond } = fake();
    const revealed = watcher.reveal('a.ts');

    respond(unavailable(''));

    await expect(revealed).resolves.toBe(false);
  });

  test('reveals once unavailable root is listed', async () => {
    const { watcher, respond, list, paths } = fake();
    list('', ['a.ts']);
    respond(unavailable(''));
    await watcher.reveal('a.ts');

    respond(listing('', ['a.ts']));
    await expect.poll(paths).toEqual(['a.ts']);

    await expect(watcher.reveal('a.ts')).resolves.toBe(true);
  });

  test('returns false once watching fails', async () => {
    const { watcher, fail } = fake();
    const revealed = watcher.reveal('a.ts');

    fail(new Error('connection lost'));

    await expect(revealed).resolves.toBe(false);
  });

  test('returns false on dispose', async () => {
    const { watcher } = fake();
    const revealed = watcher.reveal('a.ts');

    watcher.dispose();

    await expect(revealed).resolves.toBe(false);
  });
});
