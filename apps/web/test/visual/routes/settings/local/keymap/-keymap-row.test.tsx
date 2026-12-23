import { QueryClient } from '@tanstack/react-query';
import { Providers, testApplication } from '@test/application';
import { THEMES } from '@test/sheet';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { userKeymapsQuery } from '@/command/keymap/keymap';
import { KeymapRow } from '@/routes/settings/local/keymap/-keymap-row';

test.each(THEMES)('keymap row actions (%s)', async (theme) => {
  // The menu is portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.brightness = theme;
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  const client = new QueryClient();
  client.setQueryData(userKeymapsQuery.queryKey, []);
  await render(
    <Providers application={testApplication({ client })} client={client}>
      <div
        className="bg-background p-8 font-sans text-foreground"
        data-brightness={theme}
        data-testid="sheet"
        style={{ width: 800, height: 220 }}
      >
        <KeymapRow />
      </div>
    </Providers>,
  );

  await userEvent.click(page.getByRole('button', { name: 'Keymap actions' }));
  await expect.element(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`keymap-row-actions-${theme}`);
});
