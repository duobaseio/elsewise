# Otherwise

Elsewise's state management/signals package. Because it's trendy for every JS/TS project to create their own.

Why we decided to create our own package:
* Lack of error isolation. Faulty listeners should not prevent state from propagating to other listeners.
* Lack of value equality. Identity equality in a structurally typed language is an idiotic choice.
* Explicit over implicit subscriptions. We hate magic, it's very easy to accidentally subscribe to changes.
* Integration with our scope/lifecycle API.
