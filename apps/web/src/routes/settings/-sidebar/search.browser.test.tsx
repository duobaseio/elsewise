import { PLATFORM } from '@elsewise/components/lib/platform';
import { describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { LANGUAGES, mount, PANELS, sidebar } from '../../../../test/settings';

describe('Search', () => {
  test('opens setting it names, highlighted', async () => {
    const router = await mount(['/settings']);
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'crlf');

    const option = page.getByRole('option', { name: /Line endings/ });
    await expect.element(option).toBeVisible();
    await expect.element(option.getByText('Editor')).toBeVisible();

    await userEvent.click(option);

    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/editor');
    expect(router.state.location.search).toEqual({ highlight: 'lineSeparator' });
    await expect.element(page.getByRole('combobox', { name: 'Search' })).toHaveValue('');
  });

  test('opens language setting, highlighted', async () => {
    const router = await mount(['/settings'], [], LANGUAGES);
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'markdown tab');

    const option = page.getByRole('option', { name: /Tab width/ });
    await expect.element(option).toBeVisible();
    await expect.poll(() => option.element().textContent).toMatch(/Editor.*Markdown/);

    await userEvent.click(option);

    await expect.element(page.getByRole('heading', { name: 'Markdown' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/editor/Markdown');
    expect(router.state.location.search).toEqual({ highlight: 'tabSize' });
  });

  test('opens plugin panel', async () => {
    const router = await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Hooks' })).toBeVisible();
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'spell');

    const option = page.getByRole('option', { name: /Dictionary/ });
    await expect.element(option.getByText('Words')).toBeVisible();

    await userEvent.click(option);

    expect(router.state.location.pathname).toBe('/settings/local/%40example%2Fwords');
    expect(router.state.location.search).toEqual({ highlight: 'dictionary' });
  });

  test('finds panels of current scope only', async () => {
    const router = await mount(['/settings'], [PANELS]);
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'program');
    await expect.element(page.getByText('No settings found')).toBeVisible();

    await router.navigate({
      to: '/settings/remote/$daemon/$id',
      params: { daemon: 'dev-box', id: '@example/shell' },
    });
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'dictionary');
    await expect.element(page.getByText('No settings found')).toBeVisible();

    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'program');
    await userEvent.click(page.getByRole('option', { name: /Program/ }));

    expect(router.state.location.pathname).toBe('/settings/remote/dev-box/%40example%2Fshell');
    expect(router.state.location.search).toEqual({ highlight: 'program' });
  });

  test('shows nested panel under parent', async () => {
    await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'region');

    await expect
      .poll(() => page.getByRole('option', { name: /Locale/ }).element().textContent)
      .toMatch(/Words.*Spelling/);
  });

  test('shows no-match message', async () => {
    await mount(['/settings']);
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'zzzz');

    await expect.element(page.getByText('No settings found')).toBeVisible();
  });

  test('finds option as meta on mac only', async () => {
    await mount(['/settings']);
    await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'option as meta');

    await expect
      .element(
        PLATFORM === 'mac' ? page.getByRole('option', { name: /Option as Meta/ }) : page.getByText('No settings found'),
      )
      .toBeVisible();
  });

  test('focuses on find shortcut', async () => {
    await mount(['/settings']);
    await userEvent.keyboard(PLATFORM === 'mac' ? '{Meta>}f{/Meta}' : '{Control>}f{/Control}');

    await expect.element(page.getByPlaceholder('Search')).toHaveFocus();
  });

  test('leaves find shortcut to page search', async () => {
    await mount(['/settings/local/keymap']);
    await expect.element(page.getByRole('textbox', { name: 'Search commands' })).toBeVisible();

    await userEvent.keyboard(PLATFORM === 'mac' ? '{Meta>}f{/Meta}' : '{Control>}f{/Control}');

    await expect.element(page.getByRole('textbox', { name: 'Search commands' })).toHaveFocus();
    await expect.element(page.getByRole('combobox', { name: 'Search' })).not.toHaveFocus();
  });
});
