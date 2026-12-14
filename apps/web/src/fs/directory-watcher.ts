import type { MessageInitShape } from '@bufbuild/protobuf';
import type { FileTreeModel } from '@elsewise/components/components/file-tree';
import { toast } from '@elsewise/components/components/toast';
import type { BidiCall, Client } from '@elsewise/transport';
import picomatch from 'picomatch';
import {
  type DirectoryListing,
  DirectoryListing_Entry_Type,
  type FileSystemService,
  type WatchDirectoriesRequestSchema,
  type WatchDirectoriesResponse,
} from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';

export type DirectoryWatcherModel = Pick<
  FileTreeModel,
  'batch' | 'getItem' | 'getSelectedPaths' | 'onExpansion' | 'resetPaths' | 'setSymlinks'
>;

export interface DirectoryWatcherSnapshot {
  readonly expanded: readonly string[];
  readonly selected: readonly string[];
}

interface PendingSnapshot extends DirectoryWatcherSnapshot {
  readonly settled: PromiseWithResolvers<void>;
}

type Watcher = BidiCall<MessageInitShape<typeof WatchDirectoriesRequestSchema>, WatchDirectoriesResponse>;

/**
 * Syncs the daemon's file watcher and file tree component, leaving out the entries a hidden pattern matches.
 *
 * Daemon reports the directories without trailing `/`s while file tree component requires them.
 */
export class DirectoryWatcher {
  readonly #root: string;
  readonly #model: DirectoryWatcherModel;
  readonly #fileSystem: Client<typeof FileSystemService>;
  readonly #watcher: Watcher;
  readonly #watched: Set<string>;
  readonly #hidden: (path: string) => boolean;
  readonly #listings = new Map<string, Set<string> | null>();
  readonly #symlinks = new Map<string, Map<string, string>>();
  #pending: PendingSnapshot | undefined;
  readonly #unsubscribe: () => void;
  #disposed = false;

  constructor(
    root: string,
    model: DirectoryWatcherModel,
    fileSystem: Client<typeof FileSystemService>,
    pending: DirectoryWatcherSnapshot,
    hidden: readonly string[],
  ) {
    this.#root = root;
    this.#model = model;
    this.#model.resetPaths([]);
    this.#fileSystem = fileSystem;
    this.#watcher = fileSystem.watchDirectories();
    this.#watched = new Set(['', ...pending.expanded]);
    this.#hidden = picomatch(
      hidden.flatMap((pattern) => {
        const glob = pattern.replace(/\/$/, '');
        const anchored = glob.includes('/') ? glob.replace(/^\//, '') : `**/${glob}`;
        return pattern.endsWith('/') ? [`${anchored}/`] : [anchored, `${anchored}/`];
      }),
      { dot: true, nonegate: true },
    );
    this.#pending = { ...pending, settled: Promise.withResolvers() };
    this.#unsubscribe = model.onExpansion((path, expanded) => {
      if (expanded === this.#watched.has(path)) {
        return;
      }

      if (expanded) {
        this.#watched.add(path);
      } else {
        this.#watched.delete(path);
      }
      void this.#watch();
    });

    void this.#watch();
    void this.#listen();
  }

  async #listen(): Promise<void> {
    try {
      for await (const response of this.#watcher.responses) {
        this.#apply(
          response.relativePath === '' ? '' : `${response.relativePath}/`,
          response.state.case === 'listing' ? response.state.value : null,
        );
      }
    } catch (error) {
      if (!this.#disposed) {
        toast.add({ type: 'error', title: 'Watching files failed', description: (error as Error).message });
      }
    } finally {
      this.#pending?.settled.resolve();
    }
  }

  /**
   * The open folders and the selected paths.
   */
  snapshot(): DirectoryWatcherSnapshot {
    return {
      expanded: [...this.#watched].filter((path) => path !== ''),
      selected: [...(this.#pending?.selected ?? this.#model.getSelectedPaths())],
    };
  }

  /**
   * Opens `path`'s folders at once, after the daemon has listed them. Returns whether `path` is in the file tree,
   * which is left as it was if not.
   */
  async reveal(path: string): Promise<boolean> {
    await this.#pending?.settled.promise;
    if (this.#pending !== undefined) {
      return false;
    }

    const names = path.replace(/\/$/, '').split('/').slice(0, -1);
    const folders = ['', ...names.map((_, index) => `${names.slice(0, index + 1).join('/')}/`)];
    const responses = await Promise.allSettled(
      folders.map((folder) => this.#fileSystem.getDirectory({ root: this.#root, relativePath: folder.slice(0, -1) })),
    );
    if (this.#disposed) {
      return false;
    }

    const listings: [folder: string, listing: DirectoryListing][] = [];
    for (const [index, folder] of folders.entries()) {
      const response = responses[index];
      if (response?.status !== 'fulfilled') {
        throw response?.reason;
      }

      const child = folders[index + 1] ?? path;
      const listing = response.value.listing;
      if (
        listing === undefined ||
        this.#hidden(child) ||
        !listing.entries.some(
          ({ name, type }) => `${folder}${name}${type === DirectoryListing_Entry_Type.DIRECTORY ? '/' : ''}` === child,
        )
      ) {
        return false;
      }
      listings.push([folder, listing]);
    }

    const closed = folders.filter((folder) => !this.#watched.has(folder));
    for (const folder of closed) {
      this.#watched.add(folder);
    }
    if (closed.length > 0) {
      void this.#watch();
    }

    for (const [folder, listing] of listings) {
      this.#apply(folder, listing);
    }

    for (const folder of folders) {
      const item = this.#model.getItem(folder);
      if (item !== null && 'expand' in item) {
        item.expand();
      }
    }
    return true;
  }

  // TODO: Show that a folder has more children once the tree can show `truncated` and `skipped`.
  #apply(directory: string, listing: DirectoryListing | null): void {
    if (!this.#watched.has(directory)) {
      return;
    }

    let children: Set<string> | null = null;
    const symlinks = new Map<string, string>();
    if (listing !== null) {
      children = new Set();
      for (const { name, type, targetAbsolutePath } of listing.entries) {
        const path = `${directory}${name}${type === DirectoryListing_Entry_Type.DIRECTORY ? '/' : ''}`;
        if (this.#hidden(path)) {
          continue;
        }

        children.add(path);
        if (targetAbsolutePath !== '') {
          symlinks.set(path, targetAbsolutePath);
        }
      }
    }

    if (this.#pending !== undefined) {
      this.#listings.set(directory, children);
      this.#symlinks.set(directory, symlinks);
      if (this.#listings.get('') !== null && [...this.#watched].every((watched) => this.#listings.has(watched))) {
        const pending = this.#pending;
        this.#pending = undefined;
        this.#restore(pending);
      }
      if (this.#listings.get('') === null) {
        this.#pending?.settled.resolve();
      }

      return;
    }

    if (children === null) {
      if (directory === '') {
        this.#model.resetPaths([]);
        this.#listings.clear();
        this.#symlinks.clear();
        this.#model.setSymlinks(new Map());
      }
      return;
    }

    const previous = this.#listings.get(directory) ?? new Set();
    this.#listings.set(directory, children);

    const previousSymlinks = this.#symlinks.get(directory) ?? new Map<string, string>();
    this.#symlinks.set(directory, symlinks);

    const added = [...children].filter((path) => !previous.has(path));
    const removed = [...previous].filter((path) => !children.has(path));
    let forgotten = false;
    for (const path of removed.filter((path) => path.endsWith('/'))) {
      for (const listed of this.#listings.keys()) {
        if (listed.startsWith(path)) {
          forgotten ||= (this.#symlinks.get(listed)?.size ?? 0) > 0;
          this.#listings.delete(listed);
          this.#symlinks.delete(listed);
        }
      }
    }

    if (
      forgotten ||
      symlinks.size !== previousSymlinks.size ||
      [...symlinks].some(([path, target]) => previousSymlinks.get(path) !== target)
    ) {
      this.#model.setSymlinks(this.#listedSymlinks());
    }

    // Changes originating from the file tree immediately updates the file tree's model. We filter those changes out to
    // avoid batch(...) throwing errors on those.
    const adds = added.filter((path) => this.#model.getItem(path) === null);
    const removes = removed.filter((path) => this.#model.getItem(path) !== null);

    if (adds.length > 0 || removes.length > 0) {
      this.#model.batch([
        ...adds.map((path) => ({ type: 'add' as const, path })),
        ...removes.map((path) => ({ type: 'remove' as const, path, recursive: true })),
      ]);
    }
  }

  #restore(pending: PendingSnapshot): void {
    const paths: string[] = [];
    const expanded = [''];
    for (const directory of expanded) {
      for (const path of this.#listings.get(directory) ?? []) {
        paths.push(path);
        if (this.#watched.has(path)) {
          expanded.push(path);
        }
      }
    }

    const gone = [...this.#watched].filter((directory) => {
      const parent = this.#listings.get(directory.slice(0, directory.slice(0, -1).lastIndexOf('/') + 1));
      return directory !== '' && parent !== null && !parent?.has(directory);
    });
    for (const directory of gone) {
      this.#watched.delete(directory);
      this.#listings.delete(directory);
      this.#symlinks.delete(directory);
    }
    if (gone.length > 0) {
      void this.#watch();
    }

    this.#model.setSymlinks(this.#listedSymlinks());
    this.#model.resetPaths(paths, { initialExpandedPaths: expanded.slice(1) });
    for (const path of pending.selected) {
      this.#model.getItem(path)?.select();
    }
    pending.settled.resolve();
  }

  async #watch(): Promise<void> {
    try {
      await this.#watcher.send({
        root: this.#root,
        relativePaths: [...this.#watched].map((path) => path.slice(0, -1)),
      });
    } catch {
      // The loop over the responses reports the stream's failure.
    }
  }

  #listedSymlinks(): Map<string, string> {
    return new Map([...this.#symlinks.values()].flatMap((symlinks) => [...symlinks]));
  }

  dispose(): void {
    this.#disposed = true;
    this.#unsubscribe();
    this.#watcher.cancel();
    this.#pending?.settled.resolve();
  }
}
