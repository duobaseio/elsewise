import {
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type UserProjectSettings,
} from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import type { FunctionComponent } from 'react';
import { render } from 'vitest-browser-react';
import { AppearanceManager } from '@/appearance/appearance-manager';
import { resolveActiveTheme } from '@/appearance/themes';
import { ApplicationManagerContext } from '@/application-context';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import { EditorManager } from '@/editor/editor-manager';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { Route as ProjectRoute } from '@/routes/settings/project/$daemon/$project/route';
import { userProjectSettingsQuery } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { builtInApplication } from './commands';

export const PROJECT = { daemon: LOCAL_DAEMON_ID, project: 'forui' };

// Renders `component` alone on a sheet in `theme`, as the route at `path` under the project's, opened at `entry`.
// The project has `user` as its user project settings, and the workspaces main and feature/project-settings.
export async function mount(
  theme: 'light' | 'dark',
  {
    path,
    entry,
    component,
    user = {},
    width,
    height,
  }: {
    path: string;
    entry: string;
    component: FunctionComponent;
    user?: UserProjectSettings;
    width: number;
    height?: number;
  },
) {
  // The preview takes the editor's colors for the brightness in the settings.
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, {
    ...DEFAULT_FRONTEND_SETTINGS,
    appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
  });
  client.setQueryData(userProjectSettingsQuery(PROJECT).queryKey, user);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    settings: DEFAULT_DAEMON_SETTINGS,
    onSettingsChange: () => () => {},
    projects: {
      getWorkspaces: async () => ({
        workspaces: [
          { id: 'main', name: 'main', main: true },
          { id: 'feature', name: 'feature/project-settings', main: false },
        ],
      }),
    },
  } as unknown as DaemonManager);
  const editor = new EditorManager(new DiffManager());
  const application = builtInApplication({
    appearance: new AppearanceManager(theme, resolveActiveTheme(undefined, theme)),
    editor,
  });

  const root = createRootRoute({
    component: () => (
      <div
        className="bg-background font-sans text-foreground"
        data-brightness={theme}
        data-testid="sheet"
        style={{ width, height }}
      >
        <Outlet />
      </div>
    ),
  });
  const project = createRoute({
    getParentRoute: () => root,
    path: '/settings/project/$daemon/$project',
    validateSearch: ProjectRoute.options.validateSearch,
    component: ProjectRoute.options.component,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      project.addChildren([createRoute({ getParentRoute: () => project, path, component })]),
    ]),
    history: createMemoryHistory({
      initialEntries: [`/settings/project/${PROJECT.daemon}/${PROJECT.project}/${entry}`],
    }),
  });
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={application}>
          <LanguageServersContext value={new LanguageServers(editor)}>
            <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
              <RouterProvider router={router} />
            </WorkspaceStateStoreContext>
          </LanguageServersContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
}
