import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Search } from '@/routes/settings/-sidebar/search';
import { mount } from '../../../../settings-sidebar';
import { THEMES } from '../../../../sheet';

test.each(THEMES)('search results (%s)', async (theme) => {
  await mount(theme, <Search />, { height: 300 });
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'col');
  await expect.poll(() => page.getByRole('option').elements().length).toBe(5);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-results-${theme}`);
});

test.each(THEMES)('search result in panel (%s)', async (theme) => {
  await mount(theme, <Search />, { height: 120 });
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'region');
  await expect.element(page.getByRole('option', { name: /Locale/ })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-nested-${theme}`);
});

test.each(THEMES)('search result for language (%s)', async (theme) => {
  await mount(theme, <Search />, { height: 160, languages: { JavaScript: {}, Markdown: {}, Rust: {} } });
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'markdown tab');
  await expect.element(page.getByRole('option', { name: /Tab width/ })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-language-${theme}`);
});

test.each(THEMES)('search without results (%s)', async (theme) => {
  await mount(theme, <Search />, { height: 120 });
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'zzzz');
  await expect.element(page.getByText('No settings found')).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-empty-${theme}`);
});
