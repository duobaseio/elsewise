import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { CommandRow } from '@/routes/settings/local/keymap/-command-row';
import { DENSITIES, THEMES } from '../../../../../sheet';

// Renders a command's row on a sheet in `density` and `theme`, `height` tall.
async function mount(density: (typeof DENSITIES)[number], theme: (typeof THEMES)[number], height: number) {
  // Popups are portalled to the body, outside the sheet's brightness, so the page takes it as the app does.
  document.documentElement.dataset.density = density;
  document.documentElement.dataset.brightness = theme;
  onTestFinished(() => {
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.brightness;
  });
  await render(
    <div
      className="bg-background p-8 font-sans text-foreground"
      data-brightness={theme}
      data-testid="sheet"
      style={{ width: 800, height }}
    >
      <CommandRow id="settings" label="Open settings" keys={['Mod-,']} onUpdate={() => {}} />
    </div>,
  );
}

for (const density of DENSITIES) {
  test.each(THEMES)(`command row context menu ${density} (%s)`, async (theme) => {
    await mount(density, theme, 260);

    await userEvent.click(page.elementLocator(document.getElementById('settings') as HTMLElement), { button: 'right' });
    await expect.element(page.getByRole('menuitem', { name: /^Redo/ })).toBeVisible();

    await expect(page.getByTestId('sheet')).toMatchScreenshot(`command-row-context-menu-${density}-${theme}`);
  });

  test.each(THEMES)(`command row add shortcut ${density} (%s)`, async (theme) => {
    await mount(density, theme, 200);

    await userEvent.click(page.elementLocator(document.getElementById('settings') as HTMLElement), { button: 'right' });
    await userEvent.click(page.getByRole('menuitem', { name: /^Add shortcut…/ }));
    await expect.element(page.getByRole('textbox', { name: 'Key' })).toHaveFocus();
    await userEvent.hover(page.getByTestId('sheet'), { position: { x: 400, y: 190 } });

    await expect(page.getByTestId('sheet')).toMatchScreenshot(`command-row-add-shortcut-${density}-${theme}`);
  });
}
