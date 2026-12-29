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

const LIMIT = 100;

export interface ValueNode extends ReactiveNode {
  update(): boolean;
}

let queued: Effect[] = [];
let flushing = false;
let cycle = 0;
let tracking = 0;
let batching = 0;

export const { link, unlink, propagate, checkDirty, shallowPropagate } = createReactiveSystem({
  update: (node: ValueNode) => node.update(),
  notify(node: Effect) {
    // Not notified again until it has run.
    node.flags &= ~WATCHING;
    queued.push(node);
  },
  unwatched: unwatch,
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
 * Runs the queued effects, and those that they queue, unless an effect is running or a batch is open. An effect queued
 * more than `LIMIT` times is stopped.
 */
export function flush(): void {
  if (flushing || tracking > 0 || batching > 0) {
    return;
  }

  flushing = true;
  const runs = new Map<Effect, number>();
  try {
    while (queued.length > 0) {
      const effects = queued;
      queued = [];
      for (const effect of effects) {
        const count = (runs.get(effect) ?? 0) + 1;
        runs.set(effect, count);

        if (LIMIT < count) {
          effect.abort(new Error(`effect ran more than ${LIMIT} times in one flush`));
          continue;
        }

        effect.update();
      }
    }
  } finally {
    flushing = false;
  }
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
      refresh(value);

      // Make sure node did not dispose itself during this run.
      if (node.flags !== NONE) {
        link(value, node, version);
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
 * Brings `node` up to date, and marks what watches it as changed if it did. What watched it before ran with another
 * value.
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
 * Makes a computed that nothing watches stop watching, so that the values it watched do not hold it. It runs again on
 * its next read.
 */
export function unwatch(node: ValueNode): void {
  if (node.deps !== undefined) {
    untrack(node);
    node.flags = MUTABLE | DIRTY;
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
