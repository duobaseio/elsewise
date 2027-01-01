import { create } from '@bufbuild/protobuf';
import { APPLICATION_SCOPE } from '@elsewise/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { StrictMode } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { DEFAULT_PANEL_COMPONENTS } from '@/dock/panel-component';
import { WorkspaceSchema } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { ProjectManager } from '@/projects/project-manager';
import { workspacesQuery } from '@/projects/workspace-manager';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { SettingsManager } from '@/settings/settings-manager';
import { builtInApplication } from '../../../../../../test/commands';
import { WORKSPACE } from '../../../../../../test/dock';
import { Route } from './route';

import 'dockview-react/dist/styles/dockview.css';

// Strict mode reruns the route's effects while its dockview stays mounted, as a hot reload does.
test('reattaches dock when effects rerun', async () => {
  const client = new QueryClient();
  client.setQueryData(daemonQuery(WORKSPACE.daemon).queryKey, {
    fileSystem: {
      watchDirectories: () => ({ send: async () => {}, close() {}, cancel() {}, responses: (async function* () {})() }),
    },
    git: { watchStatus: async function* () {} },
  } as unknown as DaemonManager);
  client.setQueryData(workspacesQuery(WORKSPACE.daemon, WORKSPACE.project).queryKey, [
    create(WorkspaceSchema, { projectId: WORKSPACE.project, id: WORKSPACE.workspace, name: 'w' }),
  ]);
  const root = createRootRoute();
  const shell = createRoute({ getParentRoute: () => root, id: '_shell' });
  const workspace = createRoute({
    getParentRoute: () => shell,
    path: '$daemon/$project/$workspace',
    component: Route.options.component,
  });
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([workspace])]),
    history: createMemoryHistory({
      initialEntries: [`/${WORKSPACE.daemon}/${WORKSPACE.project}/${WORKSPACE.workspace}`],
    }),
  });
  const application = builtInApplication({
    router,
    projects: new ProjectManager(
      client,
      new DaemonsManager(client),
      router,
      new SettingsManager(APPLICATION_SCOPE, new DaemonsManager(client)),
    ),
    panelComponents: DEFAULT_PANEL_COMPONENTS,
  });

  await render(
    <StrictMode>
      <ApplicationManagerContext value={application}>
        <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
          <QueryClientProvider client={client}>
            <div style={{ width: 1100, height: 700 }}>
              <RouterProvider router={router} />
            </div>
          </QueryClientProvider>
        </WorkspaceStateStoreContext>
      </ApplicationManagerContext>
    </StrictMode>,
  );

  await vi.waitFor(() => expect(application.docks.active?.workspaceId).toEqual(WORKSPACE));
});
