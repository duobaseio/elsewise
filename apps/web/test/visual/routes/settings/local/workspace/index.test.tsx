import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { Workspace } from '@/routes/settings/local/workspace';
import { builtInApplication } from '../../../../../commands';

import { THEMES } from '../../../../../sheet';

test.each(THEMES)('workspace (%s)', async (theme) => {
  const client = new QueryClient();
  client.setQueryData(
    daemonQuery(LOCAL_DAEMON_ID).queryKey,
    new DaemonManager(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      {
        watchSettings: async function* () {
          yield { settings: JSON.stringify(DEFAULT_DAEMON_SETTINGS) };
        },
      } as never,
      undefined as never,
    ),
  );
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={builtInApplication()}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <div
              className="bg-background font-sans text-foreground"
              data-brightness={theme}
              data-testid="sheet"
              style={{ width: 800 }}
            >
              <Workspace />
            </div>
          </WorkspaceStateStoreContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
  await expect.element(page.getByRole('option', { name: 'node_modules/' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`workspace-${theme}`);
});
