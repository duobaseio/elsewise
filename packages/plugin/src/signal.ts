/**
 * A value that changes over time.
 *
 * Calling `get` inside an effect or a computed signal makes it run again when the value changes.
 */
export interface Signal<T> {
  /**
   * The current value.
   */
  get(): T;
}
