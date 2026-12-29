import { createReactiveSystem, type Link, type ReactiveNode } from 'alien-signals/system';
import type { Effect, Watch } from './effect';
import { VALUE_NODE } from './value';

// TODO: Import `ReactiveFlags` once it is not a const enum, which cannot be imported with `verbatimModuleSyntax`.
export const NONE = 0;
export const MUTABLE = 1;
export const WATCHING = 2;
export const RECURSED_CHECK = 4;
export const DIRTY = 16;
export const PENDING = 32;

export const LIMIT = 100;
const DEFERRED_LIMIT = 10_000;

export interface ValueNode extends ReactiveNode {
  update(): boolean;

  unwatch(): void;
}

let queued: Effect[] = [];
let flushing = false;
let cycle = 0;
let tracking = 0;
let batching = 0;

let deferred: { cascade: { count: number }; run: () => void }[] = [];
let cascade: { count: number } | undefined;

export const { link, unlink, propagate, checkDirty, shallowPropagate } = createReactiveSystem({
  update: (node: ValueNode) => node.update(),
  notify(node: Effect) {
    // Not notified again until it has run.
    node.flags &= ~WATCHING;
    queued.push(node);
  },
  unwatched: (node: ValueNode) => node.unwatch(),
});

/**
 * Runs `run`, deferring all effects until the outermost batch ends.
 */
export function batch(run: () => void): void {
  batching++;
  try {
    run();
  } finally {
    batching--;
    flush();
  }
}

/**
 * Marks `node` as changed and runs the effects that depend on it, once the effect that is running has ended.
 */
export function trigger(node: ReactiveNode): void {
  if (node.subs === undefined) {
    return;
  }

  node.flags = MUTABLE | DIRTY;
  propagate(node.subs, tracking > 0);
  flush();
}

/**
 * Runs the queued effects, and those that they queue, unless an effect is running or a batch is open.
 *
 * Stops an effect that runs more than `LIMIT` times.
 *
 * Stops all queued effects if computeds keep setting values.
 */
export function flush(): void {
  if (flushing || tracking > 0 || batching > 0) {
    return;
  }

  flushing = true;
  const runs = new Map<Effect, number>();
  let idle = 0;
  try {
    while (queued.length > 0 || deferred.length > 0) {
      const next = queued.length === 0 ? deferred.shift() : undefined;
      if (next !== undefined) {
        // Effects that run for this are counted on their own.
        runs.clear();
        idle = 0;
        cascade = next.cascade;
        next.run();
        continue;
      }

      const effects = queued;
      queued = [];

      let ran = false;
      for (const effect of effects) {
        if (runEffect(effect, runs)) {
          ran = true;
        }
      }

      if (!ran && LIMIT < ++idle) {
        const stopped = queued;
        queued = [];
        for (const effect of stopped) {
          effect.abort(new Error(`no effect ran in more than ${LIMIT} passes of one flush`));
        }
      }
    }
  } finally {
    flushing = false;
    cascade = undefined;
  }
}

/**
 * Calls `run` once the queued effects have run.
 *
 * Throws if one `run`, and the effects and `run`s that follow from it, call this more than `DEFERRED_LIMIT` times.
 */
export function defer(run: () => void): void {
  const current = cascade;
  if (current !== undefined && DEFERRED_LIMIT < ++current.count) {
    deferred = deferred.filter((other) => other.cascade !== current);
    throw new Error(`notify caused more than ${DEFERRED_LIMIT} notifies`);
  }

  deferred.push({ cascade: current ?? { count: 0 }, run });
  flush();
}

function runEffect(effect: Effect, runs: Map<Effect, number>): boolean {
  const ran = effect.parent !== undefined && runEffect(effect.parent, runs);

  // Disposed, or a parent that has nothing to do.
  if (effect.flags === NONE || effect.flags === WATCHING) {
    return ran;
  }

  const count = runs.get(effect) ?? 0;
  if (effect.update(count === LIMIT)) {
    runs.set(effect, count + 1);
    return true;
  }

  return ran;
}

/**
 * Calls `run`, and makes `node` depend on each value that `run` passes to `watch` and on no other. `watch` throws once
 * `run` has returned.
 */
export function track<T>(node: ReactiveNode, flags: number, run: (watch: Watch) => T): T {
  node.depsTail = undefined;
  node.flags = flags | RECURSED_CHECK;
  const version = ++cycle;
  let active = true;

  tracking++;
  try {
    const watch: Watch = (source) => {
      if (!active) {
        throw new Error('watch was called after its run ended');
      }

      const value = source[VALUE_NODE];
      try {
        refresh(value);
      } finally {
        // Ensure node did not dispose itself during this run.
        if (node.flags !== NONE) {
          link(value, node, version);
        }
      }

      return source.peek();
    };

    return run(watch);
  } finally {
    tracking--;
    active = false;
    node.flags &= ~RECURSED_CHECK;
    prune(node);
  }
}

function prune(node: ReactiveNode) {
  let stale = node.depsTail !== undefined ? node.depsTail.nextDep : node.deps;
  while (stale !== undefined) {
    stale = unlink(stale, node);
  }
}

/**
 * Brings every value that `node` watches up to date.
 */
export function refreshDependencies(node: ReactiveNode): void {
  for (let dependency = node.deps; dependency !== undefined; dependency = dependency.nextDep) {
    if (isValue(dependency.dep)) {
      refresh(dependency.dep);
    }
  }
}

function isValue(node: ReactiveNode): node is ValueNode {
  return 'update' in node;
}

/**
 * Updates `node` if it is dirty or a dependency changed. Marks its subscribers as dirty if it changed.
 */
export function refresh(node: ValueNode): void {
  if (node.flags & DIRTY || (node.flags & PENDING && node.deps !== undefined && checkDirty(node.deps, node))) {
    if (node.update() && node.subs !== undefined) {
      shallowPropagate(node.subs);
    }
  } else {
    node.flags &= ~PENDING;
  }
}

/**
 * Removes everything `node` depends on.
 */
export function untrack(node: ReactiveNode): void {
  node.flags = NONE;

  let dependency: Link | undefined = node.depsTail;
  while (dependency !== undefined) {
    const previous = dependency.prevDep;
    unlink(dependency, node);
    dependency = previous;
  }
}
