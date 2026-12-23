import type { ReadonlySignal } from '@elsewise/frontend-plugin';
import { reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';

export function useSignal<T>(signal: ReadonlySignal<T>): T {
  const subscribe = useCallback(
    (listener: () => void) =>
      reaction(
        () => signal.get(),
        () => listener(),
      ),
    [signal],
  );
  return useSyncExternalStore(subscribe, () => signal.get());
}
