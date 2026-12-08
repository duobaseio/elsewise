import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { FontSelect } from '@/routes/settings/local/-font-rows';
import { DEFAULT_FONTS, fontStack } from '@/settings/fonts';
import { THEMES } from '../../../../sheet';

test.each(THEMES)('font select groups (%s)', async (theme) => {
  // The popup is portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.brightness = theme;
  window.queryLocalFonts = async () => [{ family: 'Helvetica' }, { family: 'Menlo' }];
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
    delete window.queryLocalFonts;
  });
  await render(
    <div
      className="bg-background p-2 font-sans text-foreground"
      data-brightness={theme}
      data-testid="sheet"
      style={{ width: 256, height: 320 }}
    >
      <FontSelect family={null} defaults={DEFAULT_FONTS} stack={fontStack} label="Font" onChange={() => {}} />
    </div>,
  );

  await userEvent.click(page.getByRole('combobox', { name: 'Font' }));
  await expect.element(page.getByRole('option', { name: 'Menlo' })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`font-select-groups-${theme}`);
});
