import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import { DEFAULT_DAEMON_SETTINGS, DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { frontendSettingsQuery } from '@/settings/settings';
import { pluginStore } from './plugins';

// A plugin that adds local panels, one of them throwing, a remote panel and a project panel.
export const PANELS: InstalledFrontendPlugin = {
  manifest: {
    id: '@example/plugin',
    name: 'Example',
    version: '1.0.0',
    elsewise: '^1.0.0',
    frontend: { main: 'main.js' },
  },
  enabled: true,
  themes: [],
  keymaps: [],
  systemIconThemes: [],
  fileIconThemes: [],
  fileIcons: { icons: {} },
  url: `data:text/javascript,${encodeURIComponent(`
    export default function () {
      return {
        onEnable(scope, app) {
          app.settings.add(scope, [
            {
              scope: 'local',
              id: '@example/words',
              label: 'Words',
              terms: { dictionary: { label: 'Dictionary', keywords: ['spelling'] } },
              component: () => 'Dictionary',
            },
            { scope: 'local', id: '@example/hooks', label: 'Hooks', terms: {}, component: () => 'Hooks' },
            {
              scope: 'local',
              id: '@example/words/spelling',
              label: 'Spelling',
              in: '@example/words',
              terms: { locale: { label: 'Locale', keywords: ['language', 'region'] } },
              component: () => 'Spelling',
            },
            { scope: 'local', id: '@example/broken', label: 'Broken', terms: {}, component: () => { throw new Error('boom'); } },
            {
              scope: 'remote',
              id: '@example/shell',
              label: 'Shell',
              terms: { program: { label: 'Program', keywords: ['shell'] } },
              component: ({ id }) => 'Shell on ' + id,
            },
            {
              scope: 'project',
              id: '@example/owners',
              label: 'Owners',
              terms: { reviewers: { label: 'Reviewers', keywords: ['owners'] } },
              component: ({ id }) => 'Owners of ' + id.project + ' on ' + id.daemon,
            },
          ]);
        },
      };
    }
  `)}`,
};

// Settings with overrides for a language listed under another, and one that is unknown.
export const LANGUAGES: FrontendSettings = {
  ...DEFAULT_FRONTEND_SETTINGS,
  editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, languages: { Markdown: {}, JavaScript: {}, Elm: {} } },
};

// The projects on the local daemon.
const PROJECTS = [
  { id: 'elsewise', name: 'Elsewise', absolutePath: '/code/elsewise' },
  { id: 'forui', name: 'Forui', absolutePath: '/code/forui' },
];

// The sidebar, whose links a page's own links must not be mistaken for.
export function sidebar() {
  return page.getByRole('tree');
}

export function chevron(name: string) {
  return page.elementLocator(sidebar().getByRole('treeitem', { name }).element().nextElementSibling as HTMLElement);
}

// Renders the app at the last of `entries`, with the others behind it in the history, and `plugins` installed.
export async function mount(
  entries: string[],
  plugins: InstalledFrontendPlugin[] = [],
  settings = DEFAULT_FRONTEND_SETTINGS,
) {
  onTestFinished(() => {
    window.bridge = undefined;
  });
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, settings);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    settings: DEFAULT_DAEMON_SETTINGS,
    onSettingsChange: () => () => {},
    projects: {
      getProjects: async () => ({ projects: PROJECTS }),
      getWorkspaces: async () => ({
        workspaces: [
          { id: 'main', name: 'main', main: true },
          { id: 'feature', name: 'feature', main: false },
        ],
      }),
    },
  } as unknown as DaemonManager);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: entries }) });
  const store = await pluginStore(plugins);
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={store}>
        <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
          <RouterProvider router={router} />
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  return router;
}
