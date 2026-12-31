import { type Listenable, MapNotifier, type ValueListenable } from '@elsewise/otherwise';
import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from 'react';

/**
 * Returns the value, and renders the component again when it changes.
 */
export function useWatch<T>(value: ValueListenable<T>): T;
/**
 * Returns what `select` returns for the value, and renders the component again when that changes.
 *
 * `select` must return a primitive or an existing object, never a new one.
 */
export function useWatch<T, R>(value: ValueListenable<T>, select: (value: T) => R): R;
export function useWatch<T, R>(value: ValueListenable<T>, select?: (value: T) => R): T | R {
  const subscribe = useCallback((listener: () => void) => value.watchUnscoped(listener), [value]);

  const snapshot = () => {
    switch (true) {
      case select !== undefined:
        return select(value.peek());
      // A `MapNotifier`'s map is the same object after a change, which React takes as no change.
      case value instanceof MapNotifier:
        return value.monotonic;
      default:
        return value.peek();
    }
  };

  // Last parameter is used for SSR, which is used by node tests.
  useSyncExternalStore(subscribe, snapshot, snapshot);

  return select === undefined ? value.peek() : select(value.peek());
}

/**
 * Calls `listener` on each notify, until the component unmounts.
 */
export function useListen<T>(event: Listenable<T>, listener: (value: T) => void | Promise<void>): void {
  const call = useEffectEvent(listener);
  useEffect(() => event.listenUnscoped(call), [event]);
}

/**
 * Returns what `read` returns, and renders the component again when that differs after `event` notifies.
 *
 * `read` must return a primitive or an existing object, never a new one.
 */
export function useRefresh<T, R>(event: Listenable<T>, read: () => R): R {
  const subscribe = useCallback((listener: () => void) => event.listenUnscoped(listener), [event]);
  return useSyncExternalStore(subscribe, read, read);
}
