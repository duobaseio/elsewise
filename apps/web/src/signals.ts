import type { ReadonlySignal } from '@elsewise/frontend-plugin';
import { reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';

/**
 * Returns `signal`'s value, or what `map` returns for it, and renders the component again when that changes.
 *
 * `map` must return a primitive or an existing object. One that builds an array or object on each call renders the
 * component forever.
 */
export function useSignal<T>(signal: ReadonlySignal<T>): T;
export function useSignal<T, R>(signal: ReadonlySignal<T>, map: (value: T) => R): R;
export function useSignal<T, R>(signal: ReadonlySignal<T>, map?: (value: T) => R): T | R;
export function useSignal<T, R>(signal: ReadonlySignal<T>, map?: (value: T) => R): T | R {
  const subscribe = useCallback(
    (listener: () => void) =>
      reaction(
        () => signal.get(),
        () => listener(),
      ),
    [signal],
  );
  const read = () => (map === undefined ? signal.get() : map(signal.get()));
  return useSyncExternalStore(subscribe, read, read);
}
