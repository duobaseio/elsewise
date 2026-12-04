import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { frontendSettingsQuery } from '@/settings/settings';
import { pluginStore } from '../../../plugins';
import { THEMES } from '../../../sheet';

// A plugin with a panel inside another, for a result's path. The tests open the outer one, which is blank, so that only
// the sidebar and search show.
const WORDS: InstalledFrontendPlugin = {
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
            { scope: 'local', id: '@example/words', label: 'Words', terms: {}, component: () => null },
            {
              scope: 'local',
              id: '@example/words/spelling',
              label: 'Spelling',
              in: '@example/words',
              terms: { locale: { label: 'Locale', keywords: ['language', 'region'] } },
              component: () => 'Spelling',
            },
          ]);
        },
      };
    }
  `)}`,
};

// A few languages under the editor, for the sidebar to fit.
const LANGUAGES: FrontendSettings['editor']['languages'] = { JavaScript: {}, Markdown: {}, Rust: {} };

async function mount(theme: 'light' | 'dark', languages = DEFAULT_FRONTEND_SETTINGS.editor.languages) {
  // The app sets the page's brightness from the settings, which the search results, portalled to the body, take.
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, {
    ...DEFAULT_FRONTEND_SETTINGS,
    appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
    editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, languages },
  });
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    projects: {
      getProjects: async () => ({
        projects: [
          { id: 'elsewise', name: 'Elsewise', absolutePath: '/code/elsewise' },
          { id: 'forui', name: 'Forui', absolutePath: '/code/forui' },
        ],
      }),
    },
  } as unknown as DaemonManager);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/settings'] }) });
  const store = await pluginStore([WORDS]);
  await render(
    <div className="font-sans" data-brightness={theme} data-testid="sheet" style={{ width: 900, height: 480 }}>
      <QueryClientProvider client={client}>
        <PluginStoreContext value={store}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <RouterProvider router={router} />
          </WorkspaceStateStoreContext>
        </PluginStoreContext>
      </QueryClientProvider>
    </div>,
  );

  await expect.element(page.getByRole('treeitem', { name: 'Words' })).toBeVisible();
  await router.navigate({ to: '/settings/local/$id', params: { id: '@example/words' } });
  await expect.element(page.getByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument();
  await userEvent.hover(page.getByRole('main'));
}

test.each(THEMES)('settings panel in panel (%s)', async (theme) => {
  await mount(theme);
  await userEvent.click(
    page.elementLocator(page.getByRole('treeitem', { name: 'Words' }).element().nextElementSibling as HTMLElement),
  );
  await expect.element(page.getByRole('treeitem', { name: 'Spelling' })).toBeVisible();
  await userEvent.hover(page.getByRole('main'));

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`sidebar-nested-${theme}`);
});

test.each(THEMES)('settings languages under editor (%s)', async (theme) => {
  await mount(theme, LANGUAGES);
  await userEvent.click(
    page.elementLocator(page.getByRole('treeitem', { name: 'Editor' }).element().nextElementSibling as HTMLElement),
  );
  await expect.element(page.getByRole('treeitem', { name: 'Rust' })).toBeVisible();
  await expect.element(page.getByRole('combobox', { name: 'Add language' })).toBeVisible();
  await userEvent.hover(page.getByRole('main'));

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`sidebar-languages-${theme}`);
});

test.each(THEMES)('settings search results (%s)', async (theme) => {
  await mount(theme);
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'col');
  await expect.poll(() => page.getByRole('option').elements().length).toBe(5);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-results-${theme}`);
});

test.each(THEMES)('settings search result in panel (%s)', async (theme) => {
  await mount(theme);
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'region');
  await expect.element(page.getByRole('option', { name: /Locale/ })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-nested-${theme}`);
});

test.each(THEMES)('settings search result for language (%s)', async (theme) => {
  await mount(theme, LANGUAGES);
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'markdown tab');
  await expect.element(page.getByRole('option', { name: /Tab width/ })).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-language-${theme}`);
});

test.each(THEMES)('settings search without results (%s)', async (theme) => {
  await mount(theme);
  await userEvent.fill(page.getByRole('combobox', { name: 'Search' }), 'zzzz');
  await expect.element(page.getByText('No settings found')).toBeVisible();

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`search-empty-${theme}`);
});

test.each(THEMES)('settings scope select (%s)', async (theme) => {
  await mount(theme);
  await userEvent.click(page.getByRole('combobox', { name: 'Settings for' }));
  await expect.poll(() => page.getByRole('option').elements().length).toBe(3);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`scope-select-${theme}`);
});
