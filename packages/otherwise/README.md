# Otherwise

Elsewise's state management/signals package. Because it's fashionable for every JS/TS project to [reinvent the wheel](https://en.wikipedia.org/wiki/Not_invented_here).

Why we decided to create our own package:
* Lack of error isolation. Faulty listeners should not prevent state from propagating to other listeners.
* Lack of value equality. Identity equality in a structurally typed language is an idiotic choice.
* Explicit over implicit subscriptions. We hate magic, it's very easy to accidentally subscribe to changes.
* Integration with our scope/lifecycle API.
