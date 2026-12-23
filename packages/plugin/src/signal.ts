/**
 * A value that changes over time.
 *
 * Calling `get` inside an effect or a computed signal makes it run again when the value changes.
 */
export interface ReadonlySignal<T> {
  /**
   * The current value.
   */
  get(): T;
}

/**
 * A value that changes over time and can be replaced.
 */
export interface Signal<T> extends ReadonlySignal<T> {
  /**
   * Replaces the value with `value`.
   */
  set(value: T): void;
}
