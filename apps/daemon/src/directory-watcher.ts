import fs from 'node:fs/promises';
import watcher from '@parcel/watcher';
import { relativeTo } from './fs/path';

export interface DirectoryWatcherOptions {
  /**
   * The gitignore-style patterns of the files and folders whose changes are not notified, until `exclude` replaces
   * them.
   *
   * A pattern without a suffixing `/` matches an entry at all depths.
   */
  excluded: readonly string[];

  /**
   * Returns the globs over the paths relative to a root, or patterns matched against the native paths, whose changes
   * are not notified. A root reads them when it starts being watched.
   *
   * For example: `node_modules/**`.
   */
  ignore: () => (string | RegExp)[];
}

/**
 * Receives the `/`-separated relative paths of the entries that have changed.
 */
export type ChangeListener = (relativeProtocolPaths: string[]) => void;

/**
 * How a root is being watched.
 */
export interface RootState {
  /**
   * The root's absolute path.
   */
  root: string;

  /**
   * Whether changes are notified by the operating system or polled.
   */
  mode: 'notify' | 'poll';

  /**
   * Why is it in the polled mode.
   */
  reason?: 'watch-limit' | 'other';
}

/**
 * Manages the watching of root directories.
 *
 * Repeated subscriptions to the same directory will share the same OS notifiers.
 */
export class DirectoryWatcher {
  #excluded: readonly string[];
  readonly #ignore: () => (string | RegExp)[];
  readonly #roots = new Map<string, Root>();
  readonly #observers = new Set<() => void>();

  constructor(options: DirectoryWatcherOptions) {
    this.#excluded = this.#globs(options.excluded);
    this.#ignore = options.ignore;
  }

  /**
   * Watches a root until the returned object is closed.
   */
  watch(root: string, listener: ChangeListener): { ready: Promise<void>; close(): void } {
    const entry = this.#roots.get(root) ?? this.#open(root);
    const remove = entry.add(listener);

    return {
      ready: entry.ready,
      close: () => {
        if (remove()) {
          this.#roots.delete(root);
          entry.close();
          if (entry.state) {
            this.#announce();
          }
        }
      },
    };
  }

  /**
   * Replaces the excluded patterns, watching every root again if they differ.
   */
  exclude(patterns: readonly string[]): void {
    const excluded = this.#globs(patterns);
    if (excluded.length === this.#excluded.length && excluded.every((glob, i) => glob === this.#excluded[i])) {
      return;
    }

    this.#excluded = excluded;
    for (const entry of this.#roots.values()) {
      entry.rewatch([...excluded, ...this.#ignore()]);
    }
  }

  /**
   * Returns every root being watched.
   */
  roots(): RootState[] {
    return [...this.#roots.values()].flatMap(({ state }) => (state ? [state] : []));
  }

  /**
   * Calls the observer whenever `roots()` changes until the returned object is closed.
   */
  observeRoots(observer: () => void): { close(): void } {
    this.#observers.add(observer);
    return {
      close: () => {
        this.#observers.delete(observer);
      },
    };
  }

  #open(root: string): Root {
    const entry = new Root(root, [...this.#excluded, ...this.#ignore()], () => this.#announce());
    this.#roots.set(root, entry);
    return entry;
  }

  #globs(patterns: readonly string[]): string[] {
    return patterns.map((pattern) => {
      const glob = pattern.replace(/\/$/, '');
      const anchored = glob.includes('/') ? glob.replace(/^\//, '') : `**/${glob}`;
      return pattern.endsWith('/') ? `${anchored}/**/*` : `${anchored}/**`;
    });
  }

  #announce(): void {
    for (const observer of this.#observers) {
      observer();
    }
  }
}

/**
 * A watched root.
 */
class Root {
  readonly #root: string;
  #ignore: (string | RegExp)[];
  readonly #onStateChange: () => void;
  readonly #listeners = new Set<ChangeListener>();
  #ready: Promise<void>; // Settles once the root's mode is known.
  #state?: RootState;
  #subscription?: watcher.AsyncSubscription;
  #closed = false;

  /**
   * Starts watching the root, calling `onChange` whenever `state` changes before `close()`.
   */
  constructor(root: string, ignore: (string | RegExp)[], onStateChange: () => void) {
    this.#root = root;
    this.#ignore = ignore;
    this.#onStateChange = onStateChange;
    this.#ready = this.#subscribe();
  }

  /**
   * The state of this root.
   */
  get state(): RootState | undefined {
    return this.#state;
  }

  /**
   * Settles once the root is watched or polled.
   */
  get ready(): Promise<void> {
    return this.#ready;
  }

  /**
   * Adds a listener. Returns a function that removes the listener and returns whether it was the last.
   */
  add(listener: ChangeListener): () => boolean {
    // Prevents the set from deduplicating.
    const registered: ChangeListener = (relativeProtocolPaths) => listener(relativeProtocolPaths);
    this.#listeners.add(registered);
    return () => this.#listeners.delete(registered) && this.#listeners.size === 0;
  }

  /**
   * Stop watching the root.
   */
  close(): void {
    this.#closed = true;
    this.#ready
      .then(() => this.#subscription?.unsubscribe())
      .catch((error) => console.error(`Cannot stop watching ${this.#root}.`, error));
  }

  /**
   * Watches the root again with `ignore`, dropping the previous subscription once the next is in place.
   */
  rewatch(ignore: (string | RegExp)[]): void {
    this.#ignore = ignore;
    this.#ready = this.#ready.then(async () => {
      if (this.#closed) {
        return;
      }
      const previous = this.#subscription;
      this.#subscription = undefined;
      await this.#subscribe();
      await previous?.unsubscribe().catch((error) => console.error(`Cannot stop watching ${this.#root}.`, error));
    });
  }

  async #subscribe(): Promise<void> {
    try {
      const resolved = await fs.realpath(this.#root); // Resolve symbolic links.
      const subscription = await watcher.subscribe(
        resolved,
        (error, events) => {
          if (error) {
            // Deferred until subscribing has settled, so the subscription is in place for `#degrade` to drop. An error
            // from a subscription that has since been replaced is dropped.
            this.#ready.then(() => {
              if (this.#subscription === subscription) {
                this.#degrade(error);
              }
            });
            return;
          }
          const relativeProtocolPaths = events.flatMap((event) => relativeTo(resolved, event.path));
          for (const listener of this.#listeners) {
            listener(relativeProtocolPaths);
          }
        },
        { ignore: this.#ignore },
      );
      this.#subscription = subscription;
      this.#update({ root: this.#root, mode: 'notify' });
    } catch (error) {
      this.#degrade(error);
    }
  }

  /**
   * Marks the root as polled after its subscription failed, dropping the subscription if it was established.
   */
  #degrade(error: unknown): void {
    if (this.#closed) {
      return;
    }
    const subscription = this.#subscription;
    this.#subscription = undefined;
    console.error(`Cannot watch ${this.#root} for changes, so it is polled.`, error);
    subscription?.unsubscribe().catch((error) => console.error(`Cannot stop watching ${this.#root}.`, error));
    this.#update({ root: this.#root, mode: 'poll', reason: isWatchLimit(error) ? 'watch-limit' : 'other' });
  }

  #update(state: RootState): void {
    this.#state = state;
    if (!this.#closed) {
      this.#onStateChange();
    }
  }
}

/**
 * Returns whether subscribing failed for running out of notifiers on the OS.
 */
function isWatchLimit(error: unknown): boolean {
  return (
    error instanceof Error &&
    ((error as NodeJS.ErrnoException).code === 'ENOSPC' || error.message.includes('No space left on device'))
  );
}
