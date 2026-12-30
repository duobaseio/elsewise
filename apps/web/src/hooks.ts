import { effect, type Listenable, MapNotifier, TreeScope, type ValueListenable } from '@elsewise/otherwise';
import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from 'react';

/**
 * Returns the value, and renders the component again when it changes.
 */
export function useWatch<T>(value: ValueListenable<T>): T {
  const subscribe = useCallback(
    (listener: () => void) => {
      const scope = new TreeScope('@elsewise/web');
      let first = true;
      effect(scope, ({ watch }) => {
        watch(value);
        if (first) {
          first = false;
        } else {
          listener();
        }
      });
      return () => scope.dispose();
    },
    [value],
  );
  // A `MapNotifier`'s map is the same object after a change, which React takes as no change.
  useSyncExternalStore(subscribe, () => (value instanceof MapNotifier ? value.monotonic : value.peek()));
  return value.peek();
}

/**
 * Calls `listener` on each notify, until the component unmounts.
 */
export function useListen<T>(event: Listenable<T>, listener: (value: T) => void | Promise<void>): void {
  const call = useEffectEvent(listener);
  useEffect(() => {
    const scope = new TreeScope('@elsewise/web');
    event.listen(scope, call);
    return () => scope.dispose();
  }, [event]);
}
