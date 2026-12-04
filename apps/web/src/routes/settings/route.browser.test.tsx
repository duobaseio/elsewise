import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { DEFAULT_DAEMON_SETTINGS, DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { frontendSettingsQuery } from '@/settings/settings';
import { pluginStore } from '../../../test/plugins';

// A plugin that adds local panels, one of them throwing, a remote panel and a project panel.
const PANELS: InstalledFrontendPlugin = {
  manifest: {
    id: '@example/plugin',
    name: 'Example',
    version: '1.0.0',
    elsewise: '^1.0.0',
    frontend: { main: 'main.js' },
  },
  enabled: true,
  themes: [],
  keymaps: [],
  url: `data:text/javascript,${encodeURIComponent(`
    export default function () {
      return {
        onEnable(scope, app) {
          app.settings.add(scope, [
            {
              scope: 'local',
              id: '@example/words',
              label: 'Words',
              terms: { dictionary: { label: 'Dictionary', keywords: ['spelling'] } },
              component: () => 'Dictionary',
            },
            { scope: 'local', id: '@example/hooks', label: 'Hooks', terms: {}, component: () => 'Hooks' },
            {
              scope: 'local',
              id: '@example/words/spelling',
              label: 'Spelling',
              in: '@example/words',
              terms: { locale: { label: 'Locale', keywords: ['language', 'region'] } },
              component: () => 'Spelling',
            },
            { scope: 'local', id: '@example/broken', label: 'Broken', terms: {}, component: () => { throw new Error('boom'); } },
            {
              scope: 'remote',
              id: '@example/shell',
              label: 'Shell',
              terms: { program: { label: 'Program', keywords: ['shell'] } },
              component: ({ id }) => 'Shell on ' + id,
            },
            {
              scope: 'project',
              id: '@example/owners',
              label: 'Owners',
              terms: { reviewers: { label: 'Reviewers', keywords: ['owners'] } },
              component: ({ id }) => 'Owners of ' + id.project + ' on ' + id.daemon,
            },
          ]);
        },
      };
    }
  `)}`,
};

// Settings with overrides for a language listed under another, and one that is unknown.
const LANGUAGES: FrontendSettings = {
  ...DEFAULT_FRONTEND_SETTINGS,
  editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, languages: { Markdown: {}, JavaScript: {}, Elm: {} } },
};

// The projects on the local daemon.
const PROJECTS = [
  { id: 'elsewise', name: 'Elsewise', absolutePath: '/code/elsewise' },
  { id: 'forui', name: 'Forui', absolutePath: '/code/forui' },
];

afterEach(() => {
  window.bridge = undefined;
  vi.restoreAllMocks();
});

// The sidebar, whose links a page's own links must not be mistaken for.
function sidebar() {
  return page.getByRole('tree');
}

function chevron(name: string) {
  return page.elementLocator(sidebar().getByRole('treeitem', { name }).element().nextElementSibling as HTMLElement);
}

// Renders the app at the last of `entries`, with the others behind it in the history, and `plugins` installed.
async function mount(entries: string[], plugins: InstalledFrontendPlugin[] = [], settings = DEFAULT_FRONTEND_SETTINGS) {
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, settings);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    settings: DEFAULT_DAEMON_SETTINGS,
    onSettingsChange: () => () => {},
    projects: { getProjects: async () => ({ projects: PROJECTS }) },
  } as unknown as DaemonManager);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: entries }) });
  const store = await pluginStore(plugins);
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={store}>
        <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
          <RouterProvider router={router} />
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  return router;
}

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
    const router = await mount(['/settings/project/local/forui'], [PANELS]);
    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Owners of forui on local');

    await router.navigate({ to: '/settings' });

    expect(router.state.location.pathname).toBe('/settings/project/local/forui/%40example%2Fowners');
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

describe('ScopeSelect', () => {
  const LOCAL = { mac: 'This Mac', windows: 'This PC', linux: 'This machine' }[PLATFORM];

  function select() {
    return page.getByRole('combobox', { name: 'Settings for' });
  }

  test('names local scope', async () => {
    await mount(['/settings/local/terminal']);

    await expect.poll(() => select().element().textContent).toContain(LOCAL);
  });

  test('lists local, then projects', async () => {
    await mount(['/settings/local/terminal']);

    await select().click();

    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map((option) => option.textContent),
      )
      .toEqual([LOCAL, 'Elsewise', 'Forui']);
  });

  test('opens project, naming it and listing its panels', async () => {
    const router = await mount(['/settings/local/terminal'], [PANELS]);
    await select().click();

    await page.getByRole('option', { name: 'Forui' }).click();

    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Owners of forui on local');
    expect(router.state.location.pathname).toBe('/settings/project/local/forui/%40example%2Fowners');
    await expect.poll(() => select().element().textContent).toContain('Forui');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Owners' })).toHaveAttribute('data-active');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Appearance' })).not.toBeInTheDocument();
  });

  test('returns to local', async () => {
    const router = await mount(['/settings/project/local/forui'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Owners' })).toBeVisible();
    await select().click();

    await page.getByRole('option').first().click();

    await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/appearance');
  });

  test('finds project by name', async () => {
    await mount(['/settings/local/terminal']);
    await select().click();

    await page.getByRole('dialog').getByPlaceholder('Search').fill('for');

    await expect
      .poll(() =>
        page
          .getByRole('option')
          .elements()
          .map((option) => option.textContent),
      )
      .toEqual(['Forui']);
  });

  test('shows message for project without panels', async () => {
    await mount(['/settings/project/local/forui']);

    await expect.element(page.getByText('This project has no settings yet.')).toBeVisible();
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

describe('Item', () => {
  test('lists panels in panel under it, expanded on demand or when open', async () => {
    const router = await mount(['/settings'], [PANELS]);
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).not.toBeInTheDocument();

    await userEvent.click(chevron('Words'));
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toBeVisible();

    await userEvent.dblClick(sidebar().getByRole('treeitem', { name: 'Words' }));
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).not.toBeInTheDocument();

    await router.navigate({ to: '/settings/local/$id', params: { id: '@example/words/spelling' } });
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toHaveAttribute('data-active');
    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Spelling');
  });

  test('expands and enters panel by arrows, opening each', async () => {
    const router = await mount(['/settings'], [PANELS]);
    sidebar().getByRole('treeitem', { name: 'Words' }).element().focus();

    await userEvent.keyboard('{ArrowRight}');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toBeVisible();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Spelling' })).toHaveAttribute('data-active');
    expect(router.state.location.pathname).toBe('/settings/local/%40example%2Fwords%2Fspelling');
    await userEvent.keyboard('{ArrowLeft}');

    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toHaveFocus();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Words' })).toHaveAttribute('data-active');
  });

  test('keeps focus on row opening split page', async () => {
    const router = await mount(['/settings/local/workspace']);
    sidebar().getByRole('treeitem', { name: 'Workspace' }).element().focus();

    await userEvent.keyboard('{ArrowDown}');
    await expect.poll(() => router.state.location.pathname).toBe('/settings/local/editor');
    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();

    await expect.element(sidebar().getByRole('treeitem', { name: 'Editor' })).toHaveFocus();
  });

  test('moves past add language by arrows', async () => {
    await mount(['/settings/local/editor/Markdown'], [], LANGUAGES);
    sidebar().getByRole('treeitem', { name: 'Markdown' }).element().focus();

    await userEvent.keyboard('{ArrowDown}');
    await expect.element(sidebar().getByRole('combobox', { name: 'Add language' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');

    await expect.element(sidebar().getByRole('treeitem', { name: 'Markdown' })).toHaveFocus();
    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
  });

  test('shows open language page under editor', async () => {
    await mount(['/settings/local/editor/Markdown'], [], LANGUAGES);
    await expect.element(page.getByRole('heading', { name: 'Markdown' })).toBeVisible();
    await expect.element(sidebar().getByRole('treeitem', { name: 'Markdown' })).toHaveAttribute('data-active');
  });
});

describe('AddLanguage', () => {
  test('saves language without override, excluding listed and those listed under another, and opens it', async () => {
    const save = vi.fn(async () => {});
    window.bridge = {
      settings: {
        load: async () => LANGUAGES,
        save,
        loadUserProject: async () => ({}),
        saveUserProject: async () => {},
        deleteUserProject: async () => {},
        loadPlugin: async () => ({}),
        savePlugin: async () => {},
        loadUserThemes: async () => [],
        saveUserTheme: async () => {},
        deleteUserTheme: async () => {},
        loadUserKeymaps: async () => [],
        saveUserKeymap: async () => {},
        deleteUserKeymap: async () => {},
        onChange: () => {},
      },
    };
    const router = await mount(['/settings/local/editor'], [], LANGUAGES);
    await userEvent.click(sidebar().getByRole('combobox', { name: 'Add language' }));
    await userEvent.fill(page.getByPlaceholder('Search languages'), 'J');

    const options = page
      .getByRole('option')
      .elements()
      .map((option) => option.textContent);
    expect(options).toContain('Java');
    expect(options).not.toContain('JavaScript/JSX');
    expect(options).not.toContain('JSX');

    await userEvent.click(page.getByRole('option', { name: 'Java', exact: true }));

    await expect.element(page.getByRole('heading', { name: 'Java' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/editor/Java');
    await expect.element(sidebar().getByRole('treeitem', { name: 'Java' })).toHaveAttribute('data-active');
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({
      ...LANGUAGES,
      editor: { ...LANGUAGES.editor, languages: { ...LANGUAGES.editor.languages, Java: {} } },
    });
  });
});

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

    await expect.poll(() => page.getByRole('main').element().textContent).toContain('Owners of forui on local');
    expect(router.state.location.pathname).toBe('/settings/project/local/forui/%40example%2Fowners');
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
