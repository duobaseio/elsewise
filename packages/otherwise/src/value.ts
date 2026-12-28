import { isEqual } from './equal';

/**
 * A value notifier's options.
 */
export interface ValueNotifierOptions<T> {
  /**
   * Returns whether two values are equal. Defaults to {@link isEqual}.
   */
  equals?: (a: T, b: T) => boolean;
}

/**
 * A value that can be read.
 */
export abstract class ValueListenable<T> {
  /**
   * Returns the current value.
   */
  abstract peek(): T;
}

/**
 * A value that can be read and set.
 */
export class ValueNotifier<T> extends ValueListenable<T> {
  readonly #equals: (a: T, b: T) => boolean;
  #value: T;

  constructor(initial: T, options?: ValueNotifierOptions<T>) {
    super();
    this.#value = initial;
    this.#equals = options?.equals ?? isEqual;
  }

  peek(): T {
    return this.#value;
  }

  /**
   * Sets the value. Does nothing if it is equal to the current value.
   */
  set(value: T): void {
    if (!this.#equals(this.#value, value)) {
      this.#value = value;
    }
  }
}
