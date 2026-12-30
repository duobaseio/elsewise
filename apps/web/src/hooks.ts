import { effect, type Listenable, TreeScope, type ValueListenable } from '@elsewise/otherwise';
import { useCallback, useEffect, useEffectEvent, useReducer, useSyncExternalStore } from 'react';

/**
 * Returns the value, and renders the component again when it changes.
 */
export function useWatch<T>(value: ValueListenable<T>): T {
  const [, render] = useReducer((count: number) => count + 1, 0);
  const subscribe = useCallback(
    (listener: () => void) => {
      const scope = new TreeScope('@elsewise/web');
      let first = true;
      let previous: T;
      effect(scope, ({ watch }) => {
        const current = watch(value);
        switch (true) {
          case first:
            first = false;
            break;
          // React skips the render when the value is the same object, e.g. a `MapNotifier`'s map changed in place.
          case Object.is(current, previous):
            render();
            break;
          default:
            listener();
        }
        previous = current;
      });
      return () => scope.dispose();
    },
    [value],
  );
  return useSyncExternalStore(subscribe, () => value.peek());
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
