import { create } from '@bufbuild/protobuf';
import { QueryClient } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { Providers, testApplication } from '@test/application';
import { WORKSPACE } from '@test/dock';
import { StrictMode } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery } from '@/daemon/daemons-manager';
import { DEFAULT_PANEL_COMPONENTS } from '@/dock/panel-component';
import { WorkspaceSchema } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { workspacesQuery } from '@/projects/workspace-manager';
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
    settingsService: { watchProjectSettings: async function* () {} },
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
  const application = testApplication({ client, router, panelComponents: DEFAULT_PANEL_COMPONENTS });

  await render(
    <StrictMode>
      <Providers application={application} client={client}>
        <div style={{ width: 1100, height: 700 }}>
          <RouterProvider router={router} />
        </div>
      </Providers>
    </StrictMode>,
  );

  await vi.waitFor(() => expect(application.docks.active?.workspaceId).toEqual(WORKSPACE));
});
