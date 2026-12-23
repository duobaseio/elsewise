import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { Providers, testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { Advanced } from '@/routes/settings/local/advanced';

test.each(THEMES)('advanced (%s)', async (theme) => {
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
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <main
          className="overflow-y-auto bg-background font-sans text-foreground [container-type:size]"
          data-brightness={theme}
          data-testid="sheet"
          style={{ width: 800, height: 600 }}
        >
          <Advanced />
        </main>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await render(
    <Providers application={testApplication({ client })} client={client}>
      <RouterProvider router={router} />
    </Providers>,
  );
  await expect.element(page.getByRole('heading', { name: 'Advanced' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`advanced-${theme}`);
});
