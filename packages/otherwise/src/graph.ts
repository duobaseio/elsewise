import { createReactiveSystem, type Link, type ReactiveNode } from 'alien-signals/system';
import type { Watch } from './effect';
import { VALUE_NODE } from './value';

// TODO: Import `ReactiveFlags` once it is not a const enum, which cannot be imported with `verbatimModuleSyntax`.
export const NONE = 0;
export const MUTABLE = 1;
export const WATCHING = 2;
export const RECURSED_CHECK = 4;
export const DIRTY = 16;
export const PENDING = 32;

export const LIMIT = 100;

export interface ValueNode extends ReactiveNode {
  update(): boolean;

  unwatch(): void;
}

/**
 * A node that runs when what it watches changes.
 */
export interface WatchNode extends ReactiveNode {
  readonly parent?: WatchNode;

  update(limited?: boolean): boolean;

  abort(error: unknown): void;
}

let queuedEffects: WatchNode[] = [];
let flushing = false;
let cycle = 0;
let tracking = 0;
let batching = 0;

export const { link, unlink, propagate, checkDirty, shallowPropagate } = createReactiveSystem({
  update: (node: ValueNode) => node.update(),
  notify(node: WatchNode) {
    // Not notified again until it has run.
    node.flags &= ~WATCHING;
    queuedEffects.push(node);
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

  const runs = new Map<WatchNode, number>();
  flushing = true;
  let effects: WatchNode[] = [];
  let index = 0;
  let idle = 0;
  try {
    while (queuedEffects.length > 0) {
      effects = queuedEffects;
      queuedEffects = [];

      let ran = false;
      for (index = 0; index < effects.length; index++) {
        if (runEffect(effects[index], runs)) {
          ran = true;
        }
      }

      if (!ran && LIMIT < ++idle) {
        const stopped = queuedEffects;
        queuedEffects = [];
        for (const effect of stopped) {
          effect.abort(new Error(`no effect ran in more than ${LIMIT} passes of one flush`));
        }
      }
    }
  } finally {
    flushing = false;
    // Prevent unhandled errors, e.g. stack overflow errors, from causing subsequent effects to be skipped.
    if (index < effects.length) {
      queuedEffects = [...effects.slice(index + 1), ...queuedEffects, effects[index]];
    }
  }
}

function runEffect(effect: WatchNode, runs: Map<WatchNode, number>): boolean {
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

/**
 * Makes `node` depend on `value`, which is brought up to date first.
 */
export function linkValue(value: ValueNode, node: ReactiveNode): void {
  refresh(value);
  link(value, node, ++cycle);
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
