import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { chevron, LANGUAGES, mount, PANELS, sidebar } from '../../../test/settings';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('/settings/', () => {
  test('opens appearance', async () => {
    const router = await mount(['/settings']);
    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });

  test('reopens last page', async () => {
    const router = await mount(['/settings/local/terminal']);
    await expect.element(page.getByRole('heading', { name: 'Terminal' })).toBeVisible();

    await router.navigate({ to: '/settings' });

    expect(router.state.location.pathname).toBe('/settings/local/terminal');
  });

  test('reopens last page after leaving', async () => {
    const router = await mount(['/elsewhere', '/settings/local/terminal']);
    await expect.element(page.getByRole('heading', { name: 'Terminal' })).toBeVisible();
    router.history.back();
    await expect.poll(() => router.state.location.pathname).toBe('/elsewhere');

    await router.navigate({ to: '/settings' });

    expect(router.state.location.pathname).toBe('/settings/local/terminal');
  });

  test('reopens last project page', async () => {
    const router = await mount(['/settings/local/terminal'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await router.navigate({
      to: '/settings/project/$daemon/$project/$id',
      params: { daemon: 'local', project: 'forui', id: '@example/owners' },
    });
    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Owners of forui on local');

    await router.navigate({ to: '/settings' });

    expect(router.state.location.pathname).toBe('/settings/project/local/forui/%40example%2Fowners');
  });

  test('reopens last project page for its workspace', async () => {
    const router = await mount(['/settings/project/local/forui?target=workspace&workspace=feature']);
    await expect.poll(() => page.getByRole('combobox', { name: 'Scope' }).element().textContent).toContain('feature');

    await router.navigate({ to: '/settings' });

    expect(router.state.location.search).toEqual({ target: 'workspace', workspace: 'feature' });
  });

  test('redirects last page gone to appearance', async () => {
    localStorage.setItem('elsewise.settings.page', '/settings/local/%40example%2Fmissing');
    const router = await mount(['/settings']);

    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });

  test('redirects last page outside scopes to appearance', async () => {
    localStorage.setItem('elsewise.settings.page', '/settings/appearance/terminal');
    const router = await mount(['/settings']);

    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });
});

describe('Settings', () => {
  test('saves page without highlight', async () => {
    await mount(['/settings/local/terminal?highlight=scrollback']);
    await expect.element(page.getByRole('heading', { name: 'Terminal' })).toBeVisible();

    expect(localStorage.getItem('elsewise.settings.page')).toBe('/settings/local/terminal');
  });

  test('shows page of each link, marking it active', async () => {
    await mount(['/settings']);
    for (const name of ['Editor', 'Terminal', 'Appearance']) {
      await userEvent.click(sidebar().getByRole('treeitem', { name }));
      await expect.element(page.getByRole('heading', { name })).toBeVisible();
      await expect.element(sidebar().getByRole('treeitem', { name })).toHaveAttribute('data-active');
    }
    await expect.element(sidebar().getByRole('treeitem', { name: 'Editor' })).not.toHaveAttribute('data-active');
  });

  test('lists plugins after built-in pages, in order added', async () => {
    await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Hooks' })).toBeVisible();

    const links = sidebar()
      .getByRole('treeitem')
      .elements()
      .map((link) => link.textContent);
    expect(links).toEqual([
      'Appearance',
      'Keymap',
      'Workspace',
      'Editor',
      'File tree',
      'Terminal',
      'Advanced',
      'Words',
      'Hooks',
      'Broken',
    ]);
  });

  test('lists languages under editor, sorted by label, expanded when open', async () => {
    const router = await mount(['/settings'], [], LANGUAGES);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Editor' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Markdown' })).not.toBeInTheDocument();

    await userEvent.click(chevron('Editor'));
    const links = sidebar()
      .getByRole('treeitem')
      .elements()
      .map((link) => link.textContent);
    expect(links).toEqual([
      'Appearance',
      'Keymap',
      'Workspace',
      'Editor',
      'Elm',
      'JavaScript/JSX',
      'Markdown',
      'File tree',
      'Terminal',
      'Advanced',
    ]);

    await userEvent.click(sidebar().getByRole('treeitem', { name: 'JavaScript/JSX' }));
    await expect.element(page.getByRole('heading', { name: 'JavaScript/JSX' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/editor/JavaScript');
    await expect.element(sidebar().getByRole('treeitem', { name: 'JavaScript/JSX' })).toHaveAttribute('data-active');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Editor' })).not.toHaveAttribute('data-active');
  });

  test('keeps highlight on modifier key', async () => {
    const router = await mount(['/settings/local/appearance?highlight=brightness']);
    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();

    for (const key of ['{Shift}', '{Meta}', '{Control}', '{Alt}']) {
      await userEvent.keyboard(key);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(router.state.location.search).toEqual({ highlight: 'brightness' });
  });

  test('clears highlight on pointer or other key', async () => {
    const router = await mount(['/settings/local/appearance?highlight=brightness']);
    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();

    await userEvent.keyboard('{Escape}');
    await expect.poll(() => router.state.location.search).toEqual({});

    await router.navigate({ to: '.', search: { highlight: 'font' } });
    await expect.poll(() => router.state.location.search).toEqual({ highlight: 'font' });
    await userEvent.click(page.getByRole('heading', { name: 'Appearance' }));
    await expect.poll(() => router.state.location.search).toEqual({});
  });

  test('returns to previous page', async () => {
    const router = await mount(['/settings/local/terminal', '/settings/local/appearance']);
    await userEvent.click(page.getByRole('button', { name: 'Back' }));
    await expect.element(page.getByRole('heading', { name: 'Terminal' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/terminal');
  });
});

describe('LocalPanel', () => {
  test('shows panel, marking it active', async () => {
    const router = await mount(['/settings'], [PANELS]);
    await userEvent.click(sidebar().getByRole('treeitem', { name: 'Words' }));
    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Dictionary');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toHaveAttribute('data-active');
    expect(router.state.location.pathname).toBe('/settings/local/%40example%2Fwords');
  });

  test('lists local panels only', async () => {
    await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Shell' })).not.toBeInTheDocument();
  });

  test('redirects unknown panel to appearance', async () => {
    const router = await mount(['/settings/local/%40example%2Fmissing']);
    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });

  test('redirects remote panel to appearance', async () => {
    const router = await mount(['/settings/local/terminal'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await router.navigate({ to: '/settings/local/$id', params: { id: '@example/shell' } });
    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });
});

describe('RemotePanel', () => {
  test('shows panel for remote, listing remote panels only', async () => {
    const router = await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await router.navigate({
      to: '/settings/remote/$daemon/$id',
      params: { daemon: 'dev-box', id: '@example/shell' },
    });
    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Shell on dev-box');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Shell' })).toHaveAttribute('data-active');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).not.toBeInTheDocument();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Appearance' })).not.toBeInTheDocument();
  });

  test('redirects local panel to appearance', async () => {
    const router = await mount(['/settings/local/terminal'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await router.navigate({
      to: '/settings/remote/$daemon/$id',
      params: { daemon: 'dev-box', id: '@example/words' },
    });
    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });
});

describe('ProjectPanel', () => {
  test('redirects unknown panel to first of project', async () => {
    const router = await mount(['/settings/project/local/forui/%40example%2Fwords'], [PANELS]);

    await expect.element(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/project/local/forui/workspace');
  });
});

describe('PanelError', () => {
  test('replaces throwing panel with why', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(['/settings'], [PANELS]);
    await userEvent.click(sidebar().getByRole('treeitem', { name: 'Broken' }));
    await expect.element(page.getByRole('heading', { name: 'Could not show these settings' })).toBeVisible();
    await expect.element(page.getByText('boom')).toBeVisible();
  });
});
