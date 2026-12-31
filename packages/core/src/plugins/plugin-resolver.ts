import { type Disposable, type ErrorHandler, type Scope, TreeScope } from '@elsewise/otherwise';
import type { Manifest, PluginInfo } from '@elsewise/plugin';
import { satisfies } from 'semver';
import { dependencyGraph, type Entry, type Part, resolve, type Unsatisfied } from './graph';
import type { InstalledPlugin, InvalidPlugin } from './plugin';

/**
 * A plugin's lifecycle listeners.
 */
export interface Lifecycle<Host> {
  onEnable?(scope: Scope, host: Host): void | Promise<void>;

  onDisable?(host: Host): void | Promise<void>;
}

/**
 * A plugin and its status.
 */
export type PluginSnapshot<Enabled = EnabledSnapshot> =
  | { readonly id: string; readonly status: 'invalid'; readonly error: string }
  | { readonly id: string; readonly status: 'disabled' | 'failed'; readonly manifest: Manifest }
  | {
      readonly id: string;
      readonly status: 'incompatible';
      readonly manifest: Manifest;
      readonly unsatisfied: Unsatisfied;
    }
  | Enabled;

/**
 * An enabled plugin.
 */
export interface EnabledSnapshot {
  readonly id: string;
  readonly status: 'enabled';
  readonly manifest: Manifest;
}

interface Running {
  readonly scope: TreeScope;
  readonly listeners: TreeScope;
  readonly onDisable: () => void | Promise<void>;
}

/**
 * Loads, enables and disables the installed plugins.
 *
 * A plugin is enabled after its dependencies and disabled before them. It can't be enabled if a dependency can't be,
 * or if it's in a dependency cycle.
 *
 * Loading a plugin doesn't restart its code.
 */
export abstract class PluginResolver<Installed extends InstalledPlugin, Host, Plugin extends Lifecycle<Host>, Enabled> {
  static #imports = 0;

  readonly #entries = new Map<string, Entry<Installed, Running>>();
  readonly #listeners = new Set<() => void>();
  #snapshot: readonly PluginSnapshot<Enabled>[] = [];
  #disposed = false;

  /**
   * The plugin part the host runs.
   */
  protected abstract readonly part: Part;

  /**
   * The host's version. If undefined, every plugin is compatible.
   */
  protected abstract readonly version: string | undefined;

  /**
   * The platform the daemon runs on (e.g. `linux-x64-musl`). If undefined, the resolver does not validate the target.
   */
  protected readonly target: string | undefined = undefined;

  get plugins(): readonly PluginSnapshot<Enabled>[] {
    return this.#snapshot;
  }

  async loadAll(): Promise<void> {
    const plugins = new Map(
      (await this.installed()).map((plugin) => ['error' in plugin ? plugin.id : plugin.manifest.id, plugin]),
    );

    for (const id of new Set([...this.#entries.keys(), ...plugins.keys()])) {
      await this.#sync(id, plugins.get(id));
    }
    await this.#settle();
  }

  async load(id: string): Promise<void> {
    await this.#sync(id, await this.installed(id));
    await this.#settle();
  }

  /**
   * Returns the installed plugins, including invalid ones.
   */
  protected abstract installed(): Promise<(Installed | InvalidPlugin)[]>;

  /**
   * Returns the installed plugin with `id`.
   */
  protected abstract installed(id: string): Promise<Installed | InvalidPlugin | undefined>;

  async #settle(): Promise<void> {
    for (const [id, unsatisfied] of resolve(this.#entries, {
      part: this.part,
      version: this.version,
      target: this.target,
    }).unsatisfied) {
      const state = this.#entries.get(id)?.state;
      if (state?.status === 'enabled' && state.running !== undefined) {
        await this.disable(id, unsatisfied);
      }
    }
    this.#notify();
  }

  async #sync(id: string, plugin: Installed | InvalidPlugin | undefined): Promise<void> {
    if (plugin === undefined) {
      // Disables before deleting the entry so that no enable is queued after the disable.
      const disabled = this.disable(id);
      this.#entries.delete(id);
      await disabled;
      return;
    }

    if ('error' in plugin) {
      await this.disable(id);
    } else if (plugin.enabled) {
      this.onLoad(id, plugin);
    }

    const entry = this.#entries.get(id);
    if (entry === undefined) {
      this.#entries.set(id, {
        plugin,
        state: { status: !('error' in plugin) && plugin.enabled ? 'enabled' : 'disabled' },
        pending: Promise.resolve(),
      });
    } else {
      entry.plugin = plugin;
    }
  }

  /**
   * Called when an enabled plugin is loaded.
   */
  protected onLoad(_id: string, _plugin: Installed): void {}

  /**
   * Enables every plugin flagged as enabled.
   */
  async enableAll(host: Host): Promise<void> {
    const { graph, modified } = resolve(this.#entries, { part: this.part, version: this.version, target: this.target });
    if (modified) {
      this.#notify();
    }

    for (const [id, { plugin, state }] of this.#entries) {
      if (!plugin.enabled) {
        continue;
      }

      if ('error' in plugin) {
        console.error(`Plugin ${id} failed to load: ${plugin.error}`);
      } else if (state.status === 'incompatible') {
        console.error(`Plugin ${id} cannot be enabled: ${this.#reason(plugin.manifest, state.unsatisfied)}`);
      }
    }

    for (const id of graph.overallOrder()) {
      if (this.#entries.get(id)?.plugin.enabled) {
        await this.#start(id, host);
      }
    }
  }

  /**
   * Enables a plugin and its dependencies.
   *
   * Plugins flagged as enabled that depend on it are enabled after it.
   */
  async enable(id: string, host: Host): Promise<void> {
    const entry = this.#entries.get(id);
    if (entry === undefined || 'error' in entry.plugin) {
      return;
    }

    const { graph, unsatisfied, modified } = resolve(this.#entries, {
      part: this.part,
      version: this.version,
      target: this.target,
    });
    if (modified) {
      this.#notify();
    }

    const reason = unsatisfied.get(id);
    if (reason !== undefined) {
      console.error(`Plugin ${id} cannot be enabled: ${this.#reason(entry.plugin.manifest, reason)}`);
      return;
    }

    const waiting = graph
      .dependantsOf(id)
      .filter((other) => this.#entries.get(other)?.plugin.enabled)
      .toReversed();

    for (const other of [...graph.dependenciesOf(id), id, ...waiting]) {
      await this.#start(other, host);
    }
  }

  async #start(id: string, host: Host): Promise<void> {
    const entry = this.#entries.get(id);
    if (entry === undefined) {
      return;
    }

    entry.pending = entry.pending
      .then(async () => {
        const { plugin } = entry;
        if (
          this.#disposed ||
          'error' in plugin ||
          entry.state.status === 'incompatible' ||
          (entry.state.status === 'enabled' && entry.state.running !== undefined)
        ) {
          return;
        }

        for (const dependency of Object.keys(plugin.manifest[this.part]?.dependencies ?? {})) {
          await this.#entries.get(dependency)?.pending;
          // Looked up again as dependency may have been uninstalled.
          const other = this.#entries.get(dependency);

          if (other === undefined || 'error' in other.plugin || other.state.status !== 'enabled') {
            const unsatisfied = { dependency, cause: other === undefined ? 'missing' : 'incompatible' } as const;
            entry.state = { status: 'incompatible', unsatisfied };
            console.error(`Plugin ${id} cannot be enabled: ${this.#reason(plugin.manifest, unsatisfied)}`);
            this.#notify();
            return;
          }
        }

        if (entry.state.status !== 'enabled') {
          entry.state = { status: 'enabled' };
          this.#notify();
        }

        if (plugin.url === undefined) {
          return;
        }

        try {
          // As modules are cached by URLs, using a counter makes a reload import the plugin's current code.
          // Unlike a query, a fragment never reaches the server.
          //
          // This technically leaks memory but there isn't a way to manually free stale modules. Vite dev server does
          // the same thing so it should be fine.
          const module: { default?: (info: PluginInfo) => Plugin } = await import(
            /* @vite-ignore */ `${plugin.url}#${++PluginResolver.#imports}`
          );
          if (typeof module.default !== 'function') {
            console.error(`Plugin ${id} failed to load: ${plugin.url} has no default function`);
            entry.state = { status: 'failed' };
            this.#notify();
            return;
          }

          const created = module.default({ id });
          const onError: ErrorHandler = (error) => console.error(`Plugin ${id} failed`, error);
          const scope = new TreeScope(id, { onError });
          const listeners = new TreeScope(id, { onError });
          try {
            await created.onEnable?.(scope, host);
            this.onEnable(scope, listeners, id, created, host);
            entry.state = {
              status: 'enabled',
              running: { scope, listeners, onDisable: () => created.onDisable?.(host) },
            };
          } catch (error) {
            listeners.dispose();
            scope.dispose();
            throw error;
          }
        } catch (error) {
          console.error(`Plugin ${id} failed to enable`, error);
          entry.state = { status: 'failed' };
          this.#notify();
        }
      })
      .catch((error: unknown) => console.error(`Plugin ${id} failed`, error));
    await entry.pending;
  }

  /**
   * Called when a plugin is enabled. When it is disabled, `listeners` is disposed before its `onDisable` is called and
   * `scope` is disposed, so that no listener is called while it is being disabled.
   */
  protected abstract onEnable(scope: Scope, listeners: Scope, id: string, plugin: Plugin, host: Host): void;

  /**
   * Calls `listener`.
   */
  protected call(id: string, name: string, listener: () => unknown): void {
    try {
      const result = listener();
      if (result instanceof Promise) {
        result.catch((error: unknown) => console.error(`Plugin ${id} failed to handle ${name}`, error));
      }
    } catch (error) {
      console.error(`Plugin ${id} failed to handle ${name}`, error);
    }
  }

  #reason(manifest: Manifest, unsatisfied: Unsatisfied): string {
    if ('elsewise' in unsatisfied) {
      return `needs Elsewise ${unsatisfied.elsewise}`;
    }

    if ('target' in unsatisfied) {
      return `does not run on ${unsatisfied.target}`;
    }

    if ('cycle' in unsatisfied) {
      const others = unsatisfied.cycle.filter((id) => id !== manifest.id);
      return others.length === 0 ? 'depends on itself' : `is in a dependency cycle with ${others.join(', ')}`;
    }

    const { dependency, cause } = unsatisfied;
    if (cause === 'missing') {
      return `depends on ${dependency}, which is not installed`;
    }

    const other = this.#entries.get(dependency);
    const range = manifest[this.part]?.dependencies?.[dependency] ?? '*';
    if (other === undefined) {
      return `depends on ${dependency}, which is missing`;
    }
    if ('error' in other.plugin) {
      return `depends on ${dependency}, which is invalid`;
    }
    const what = satisfies(other.plugin.manifest.version, range) ? other.state.status : `not within ${range}`;
    return `depends on ${dependency}, which is ${what}`;
  }

  /**
   * Disables every plugin.
   *
   * An enable called right after waits for the plugin to be disabled.
   */
  async disableAll(): Promise<void> {
    const graph = dependencyGraph(this.#entries, this.part);
    const order = graph.overallOrder().toReversed();
    const rest = [...this.#entries.keys()].filter((id) => !graph.hasNode(id)).toSorted((a, b) => b.localeCompare(a));
    let after = Promise.resolve();
    for (const id of [...order, ...rest]) {
      after = this.#stop(id, undefined, after);
    }
    await after;
  }

  /**
   * Disables a plugin and the plugins that depend on it.
   *
   * The plugin is marked incompatible if `unsatisfied` is given.
   */
  async disable(id: string, unsatisfied?: Unsatisfied): Promise<void> {
    if (!this.#entries.has(id)) {
      return;
    }

    let after = Promise.resolve();
    const graph = dependencyGraph(this.#entries, this.part);
    if (graph.hasNode(id)) {
      const dependants = new Set(graph.dependantsOf(id));
      for (const other of graph.overallOrder().toReversed()) {
        if (!dependants.has(other)) {
          continue;
        }

        const entry = this.#entries.get(other);
        if (entry?.plugin.enabled && !('error' in entry.plugin)) {
          const dependency = Object.keys(entry.plugin.manifest[this.part]?.dependencies ?? {}).find(
            (candidate) => candidate === id || dependants.has(candidate),
          );
          after = this.#stop(other, { dependency: dependency ?? id, cause: 'incompatible' }, after);
        } else {
          after = this.#stop(other, undefined, after);
        }
      }
    }
    await this.#stop(id, unsatisfied, after);
  }

  #stop(id: string, unsatisfied?: Unsatisfied, after: Promise<void> = Promise.resolve()): Promise<void> {
    const entry = this.#entries.get(id);
    if (entry === undefined) {
      return after;
    }

    entry.pending = Promise.all([entry.pending, after])
      .then(async () => {
        const { state } = entry;
        if (state.status === 'enabled' && state.running !== undefined) {
          const { running } = state;
          entry.state = { status: 'enabled' };
          running.listeners.dispose();
          try {
            await running.onDisable();
          } catch (error) {
            console.error(`Plugin ${id} failed to disable`, error);
          }
          running.scope.dispose();
        }

        if ('error' in entry.plugin) {
          return;
        }
        if (unsatisfied !== undefined) {
          entry.state = { status: 'incompatible', unsatisfied };
          this.#notify();
        } else if (entry.state.status !== 'disabled' && entry.state.status !== 'incompatible') {
          entry.state = { status: 'disabled' };
          this.#notify();
        }
      })
      .catch((error: unknown) => console.error(`Plugin ${id} failed`, error));
    return entry.pending;
  }

  #notify() {
    this.#snapshot = [...this.#entries]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([id, { plugin, state }]): PluginSnapshot<Enabled> => {
        if ('error' in plugin) {
          return { id, status: 'invalid', error: plugin.error };
        }

        switch (state.status) {
          case 'incompatible':
            return { id, status: state.status, manifest: plugin.manifest, unsatisfied: state.unsatisfied };
          case 'enabled':
            return this.describe(plugin, { id, status: state.status, manifest: plugin.manifest });
          default:
            return { id, status: state.status, manifest: plugin.manifest };
        }
      });

    for (const listener of this.#listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Plugins listener failed', error);
      }
    }
  }

  async dispose(): Promise<void> {
    this.#disposed = true;
    await this.disableAll();
  }

  /**
   * Returns an enabled plugin's snapshot, with anything the host loaded for it.
   */
  protected abstract describe(plugin: Installed, snapshot: EnabledSnapshot): Enabled;

  onChange(listener: () => void): Disposable {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
}
