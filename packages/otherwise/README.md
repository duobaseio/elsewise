# Otherwise

Elsewise's state management/signals package. Because it's fashionable for every JS/TS project to [reinvent the wheel](https://en.wikipedia.org/wiki/Not_invented_here).

Why we decided to create our own package:
* Lack of error isolation. Faulty listeners should not prevent state from propagating to other listeners.
* Lack of value equality. Identity equality in a structurally typed language is an idiotic choice.
* Explicit over implicit subscriptions. We hate magic, it's very easy to accidentally subscribe to changes.
* Integration with our scope/lifecycle API.

## Overview

A `Scope` is a lifetime. Disposing it stops everything in it, including its children. Errors are passed to `onError`.

```ts
const scope = new TreeScope('example', { onError: (error) => console.error(error) });
const child = scope.child();

child.add(() => console.log('disposed'));
child.dispose(); // logs disposed
```

### State

A `ValueNotifier` holds a value. `peek()` returns it without subscribing to it.

```ts
const count = new ValueNotifier(1);

count.set(2);
count.peek(); // 2
```

`computed` derives a value from other values. `watch` returns a value and subscribes to it.

```ts
const doubled = computed(({ watch }) => watch(count) * 2);

doubled.peek(); // 4
```

`effect` runs immediately, then again when a value it watches changes, until `scope` is disposed.

```ts
effect(scope, ({ watch }) => console.log(watch(doubled))); // logs 4

count.set(3); // logs 6
count.set(3); // equal, logs nothing
```

`batch` groups several changes so that effects run once.

```ts
batch(() => {
  count.set(4);
  count.set(5);
}); // logs 10
```

A `MapNotifier` holds a map that is changed in-place.

```ts
const statuses = new MapNotifier<string, string>();

statuses.set('a.ts', 'modified');
statuses.peek().get('a.ts'); // modified
```

`awaited` loads a value asynchronously, then again when a value it watches changes.

```ts
const id = new ValueNotifier(1);
const user = awaited(scope, ({ watch, scope }) => fetchUser(watch(id), scope.toAbortSignal()));

user.peek(); // { status: 'loading' }
await user.peekPromise();
user.peek(); // { status: 'data', value: 'Ada' }
```

`streamed` holds the latest value from a stream.

```ts
const branch = streamed(scope, 'main', async ({ set, scope }) => {
  for await (const name of watchBranch(scope.toAbortSignal())) {
    set(name);
  }
});
```

### Events

A `Notifier` is an event. It has no current value. It is always called **immediately** regardless of the previous value.

```ts
const opened = new Notifier<string>();

opened.listen(scope, (path) => console.log(path));
opened.notify('a.ts'); // logs a.ts
```

### Unscoped

`watchUnscoped` and `listenUnscoped` take no scope. Only the function they return stops them, so prefer an `effect` or
`listen`. They exist for bindings that have a lifetime of their own, e.g. a React hook.

```ts
const stop = count.watchUnscoped(() => console.log(count.peek())); // not called at once
count.set(3); // logs 3
stop();

opened.listenUnscoped((path) => console.log(path));
```

## Implementation

Built on [alien-signals](https://github.com/stackblitz/alien-signals)'s graph engine which uses a push-pull based algorithm.

Changes are propagated using graph coloring in two phases:
1. Mark. `set` marks the value `DIRTY` and everything that depends on it `PENDING`. It then queues the dependent effects (`trigger`).
2. Check and run. Each queued effect re-runs if a dependency changed (`flush`, `Effect.update`).

Events (`Notifier`) are not part of the graph. `notify` calls the listeners at once.
