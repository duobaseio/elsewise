import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { Providers, testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { Workspace } from '@/routes/settings/local/workspace';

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
    <Providers application={testApplication({ client })} client={client}>
      <div
        className="bg-background font-sans text-foreground"
        data-brightness={theme}
        data-testid="sheet"
        style={{ width: 800 }}
      >
        <Workspace />
      </div>
    </Providers>,
  );
  await expect.element(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
  await expect.element(page.getByRole('option', { name: 'node_modules/' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`workspace-${theme}`);
});
