import { Sidebar, SidebarProvider } from '@elsewise/components/components/sidebar';
import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings, type LocalSettingsPanel } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { onTestFinished } from 'vitest';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { DEFAULT_PANELS } from '@/settings/default-panels';
import { SettingsManager } from '@/settings/settings-manager';
import { builtInApplication } from './commands';

// A panel with another inside it.
export const WORDS: readonly LocalSettingsPanel[] = [
  { scope: 'local', id: '@example/words', label: 'Words', terms: {}, component: () => null },
  {
    scope: 'local',
    id: '@example/words/spelling',
    label: 'Spelling',
    in: '@example/words',
    terms: { locale: { label: 'Locale', keywords: ['language', 'region'] } },
    component: () => null,
  },
];

// Renders `children` alone in the settings sidebar, on a sheet in `theme` that is `height` tall. The local settings
// have `languages`, the panels are the built-in local ones and `WORDS`, and the local daemon has two projects.
export async function mount(
  theme: 'light' | 'dark',
  children: ReactNode,
  {
    height,
    languages = DEFAULT_FRONTEND_SETTINGS.editor.languages,
  }: { height: number; languages?: FrontendSettings['editor']['languages'] },
) {
  // The popups are portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.brightness = theme;
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  const client = new QueryClient();
  const frontend: FrontendSettings = {
    ...DEFAULT_FRONTEND_SETTINGS,
    editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, languages },
  };
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    projects: {
      getProjects: async () => ({
        projects: [
          { id: 'elsewise', name: 'Elsewise', absolutePath: '/code/elsewise' },
          { id: 'forui', name: 'Forui', absolutePath: '/code/forui' },
        ],
      }),
    },
  } as unknown as DaemonManager);
  const application = builtInApplication({
    settings: new SettingsManager(
      APPLICATION_SCOPE,
      new DaemonsManager(client),
      [...Object.values(DEFAULT_PANELS), ...WORDS],
      frontend,
    ),
  });
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <div className="font-sans" data-brightness={theme} data-testid="sheet" style={{ width: 256, height }}>
          <SidebarProvider className="h-full">
            <Sidebar collapsible="none">{children}</Sidebar>
          </SidebarProvider>
        </div>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={application}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <RouterProvider router={router} />
          </WorkspaceStateStoreContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
}
