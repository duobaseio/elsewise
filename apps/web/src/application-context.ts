import type { ReadonlySignal } from '@elsewise/frontend-plugin';
import { createContext, useContext } from 'react';
import type { ApplicationManager } from '@/application-manager';
import { useSignal } from '@/signals';

// Separate from the manager, whose commands import the modules that read this context.
export const ApplicationManagerContext = createContext<ApplicationManager | null>(null);

// TODO: folder this into useApp.
export function useApplicationManager(): ApplicationManager {
  const application = useContext(ApplicationManagerContext);
  if (application === null) {
    throw new Error('Missing ApplicationManagerContext');
  }

  return application;
}

export function useApp<T>(select: (application: ApplicationManager) => ReadonlySignal<T>): T {
  return useSignal(select(useApplicationManager()));
}
