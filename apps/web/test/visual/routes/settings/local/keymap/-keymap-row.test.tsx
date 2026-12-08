import { DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-context';
import { userKeymapsQuery } from '@/command/keymap/keymap';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { KeymapRow } from '@/routes/settings/local/keymap/-keymap-row';
import { frontendSettingsQuery } from '@/settings/settings';
import { builtInApplication } from '../../../../../commands';
import { THEMES } from '../../../../../sheet';

test.each(THEMES)('keymap row actions (%s)', async (theme) => {
  // The menu is portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.brightness = theme;
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, DEFAULT_FRONTEND_SETTINGS);
  client.setQueryData(userKeymapsQuery.queryKey, []);
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={builtInApplication()}>
          <div
            className="bg-background p-8 font-sans text-foreground"
            data-brightness={theme}
            data-testid="sheet"
            style={{ width: 800, height: 220 }}
          >
            <KeymapRow />
          </div>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );

  await userEvent.click(page.getByRole('button', { name: 'Keymap actions' }));
  await expect.element(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`keymap-row-actions-${theme}`);
});
