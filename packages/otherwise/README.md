# Otherwise

Elsewise's state management/signals package. Because it's fashionable for every JS/TS project to [reinvent the wheel](https://en.wikipedia.org/wiki/Not_invented_here).

Why we decided to create our own package:
* Lack of error isolation. Faulty listeners should not prevent state from propagating to other listeners.
* Lack of value equality. Identity equality in a structurally typed language is an idiotic choice.
* Explicit over implicit subscriptions. We hate magic, it's very easy to accidentally subscribe to changes.
* Integration with our scope/lifecycle API.

## Implementation

Built on [alien-signals](https://github.com/stackblitz/alien-signals)'s graph engine which uses a push-pull based algorithm.

Changes are propagated using graph coloring in two phases:
1. Mark. `set` marks the value `DIRTY` and everything that depends on it `PENDING`. It then queues the dependent effects (`trigger`).
2. Check and run. Each queued effect re-runs if a dependency changed (`flush`, `Effect.update`).

Events (`Notifier`) are not part of the graph. `notify` calls the listeners at once.
