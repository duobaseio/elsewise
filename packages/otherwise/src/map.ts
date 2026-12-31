import { type Equatable, isEqual } from './equal';
import { trigger } from './graph';
import type { Disposable } from './scope';
import { VALUE_NODE, type ValueListenable, ValueNotifierNode } from './value';
import { watchUnscoped } from './watcher';

/**
 * A map notifier's options.
 */
export interface MapNotifierOptions<V> {
  /**
   * Returns whether two values of a key are equal. Defaults to {@link isEqual}.
   */
  equals?: (a: V, b: V) => boolean;
}

/**
 * A {@link ValueListenable} which contains a map that can be mutated in-place.
 *
 * `peek()` always returns the same map. Do not return it from a computed, as the result never changes.
 * ```ts
 * // Never runs its watchers again.
 * computed(({ watch }) => watch(statuses));
 *
 * // Runs its watchers again when the status of `a.ts` changes.
 * computed(({ watch }) => watch(statuses).get('a.ts'));
 * ```
 */
export class MapNotifier<K, V> implements ValueListenable<ReadonlyMap<K, V>> {
  readonly [VALUE_NODE] = new ValueNotifierNode();
  readonly #equals: (a: V, b: V) => boolean;
  readonly #current: Map<K, V>;
  #monotonic = 0;

  /**
   * Creates a {@link MapNotifier} that holds `map`. Keys are found as `map` finds them.
   *
   * Changing `map` directly afterward is undefined behavior.
   */
  constructor(map: Map<K, V> = new Map(), options?: MapNotifierOptions<V>) {
    this.#equals = options?.equals ?? isEqual;
    this.#current = map;
  }

  peek(): ReadonlyMap<K, V> {
    return this.#current;
  }

  watchUnscoped(listener: (value: ReadonlyMap<K, V>) => void): Disposable {
    return watchUnscoped(this, listener);
  }

  /**
   * The number of times the map has changed.
   */
  get monotonic(): number {
    return this.#monotonic;
  }

  /**
   * Sets the key's value. Does nothing if the key has an equal value.
   */
  set(key: K, value: V): void {
    // `has` tells a missing key from an `undefined` value, so the value it has is a `V`.
    if (this.#current.has(key) && this.#equals(this.#current.get(key) as V, value)) {
      return;
    }

    this.#current.set(key, value);
    this.#monotonic++;
    trigger(this[VALUE_NODE]);
  }

  /**
   * Deletes the key. Does nothing if the map does not have it.
   */
  delete(key: K): void {
    if (this.#current.delete(key)) {
      this.#monotonic++;
      trigger(this[VALUE_NODE]);
    }
  }

  /**
   * Deletes all keys. Does nothing if the map is empty.
   */
  clear(): void {
    if (this.#current.size > 0) {
      this.#current.clear();
      this.#monotonic++;
      trigger(this[VALUE_NODE]);
    }
  }
}

/**
 * A map whose keys are equal when `keyOf` returns equal values for them.
 *
 * The list returned by `keyOf` must be serializable to JSON.
 */
export class KeyedMap<K, V> implements Map<K, V>, Equatable {
  readonly [Symbol.toStringTag] = 'KeyedMap';
  readonly #map = new Map<string, [K, V]>();
  readonly #keyOf: (key: K) => readonly unknown[];

  constructor(keyOf: (key: K) => readonly unknown[], entries: Iterable<readonly [K, V]> = []) {
    this.#keyOf = keyOf;
    for (const [key, value] of entries) {
      this.set(key, value);
    }
  }

  get size(): number {
    return this.#map.size;
  }

  get(key: K): V | undefined {
    return this.#map.get(this.#stringify(key))?.[1];
  }

  has(key: K): boolean {
    return this.#map.has(this.#stringify(key));
  }

  set(key: K, value: V): this {
    this.#map.set(this.#stringify(key), [key, value]);
    return this;
  }

  delete(key: K): boolean {
    return this.#map.delete(this.#stringify(key));
  }

  clear(): void {
    this.#map.clear();
  }

  forEach(callback: (value: V, key: K, map: Map<K, V>) => void, thisArg?: unknown): void {
    for (const [key, value] of this.#map.values()) {
      callback.call(thisArg, value, key, this);
    }
  }

  *entries(): MapIterator<[K, V]> {
    for (const [key, value] of this.#map.values()) {
      yield [key, value];
    }
  }

  *keys(): MapIterator<K> {
    for (const [key] of this.#map.values()) {
      yield key;
    }
  }

  *values(): MapIterator<V> {
    for (const [, value] of this.#map.values()) {
      yield value;
    }
  }

  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }

  #stringify(key: K): string {
    return JSON.stringify(this.#keyOf(key));
  }

  equals(other: KeyedMap<K, V>): boolean {
    return (
      this.size === other.size && [...this].every(([key, value]) => other.has(key) && isEqual(value, other.get(key)))
    );
  }
}
