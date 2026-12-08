import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ScopeSelect } from '@/routes/settings/-sidebar/scope-select';
import { mount } from '../../../../settings-sidebar';
import { THEMES } from '../../../../sheet';

test.each(THEMES)('scope select (%s)', async (theme) => {
  await mount(theme, <ScopeSelect />, { height: 220 });
  await userEvent.click(page.getByRole('combobox', { name: 'Settings for' }));
  await expect.poll(() => page.getByRole('option').elements().length).toBe(3);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`scope-select-${theme}`);
});
