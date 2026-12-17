import type { InstalledFrontendPlugin } from '@elsewise/bridge';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { frontendSettingsQuery } from '@/settings/settings';
import { pluginStore } from '../../../../../test/plugins';

const SETTINGS: FrontendSettings = {
  ...DEFAULT_FRONTEND_SETTINGS,
  editor: {
    ...DEFAULT_FRONTEND_SETTINGS.editor,
    tabSize: 4,
    indentUnit: '  ',
    lineSeparator: null,
    visualGuides: [120],
    languages: { Markdown: { lineSeparator: '\n' }, Elm: {} },
  },
};

// A plugin that previews a language of its own and replaces Rust's preview.
const PREVIEWS: InstalledFrontendPlugin = {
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
  systemIconThemes: [],
  fileIconThemes: [],
  fileIcons: { icons: {} },
  url: `data:text/javascript,${encodeURIComponent(`
    export default function () {
      return {
        onEnable(scope, app) {
          app.settings.addLanguagePreviews(scope, [
            { language: 'Toy', path: 'sample.toy', code: 'toy sample\\n' },
            { language: 'Rust', path: 'sample.rs', code: 'fn plugin() {}\\n' },
            { language: 'JSX', path: 'sample.jsx', code: 'const jsx = <p />;\\n' },
          ]);
        },
      };
    }
  `)}`,
};

afterEach(() => {
  window.bridge = undefined;
});

// Opens the page of `language` with `settings` and `plugins`, waiting for its heading `label`. Returns the bridge's
// save and the router.
async function mount(language: string, settings = SETTINGS, label = language, plugins: InstalledFrontendPlugin[] = []) {
  const save = vi.fn(async () => {});
  window.bridge = {
    settings: {
      frontend: async () => settings,
      setFrontend: save,
      userProject: async () => ({}),
      setUserProject: async () => {},
      deleteUserProject: async () => {},
      pluginFrontend: async () => ({}),
      setPluginFrontend: async () => {},
      pluginUserProject: async () => ({}),
      setPluginUserProject: async () => {},
      userThemes: async () => [],
      setUserTheme: async () => {},
      deleteUserTheme: async () => {},
      userKeymaps: async () => [],
      setUserKeymap: async () => {},
      deleteUserKeymap: async () => {},
      userSystemIconThemes: async () => [],
      userFileIconThemes: async () => [],
      onChange: () => {},
    },
  };
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, settings);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/settings/local/editor/${language}`] }),
  });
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
  await expect.element(page.getByRole('heading', { name: label })).toBeVisible();
  return { save, router };
}

function withLanguages(languages: FrontendSettings['editor']['languages']): FrontendSettings {
  return { ...SETTINGS, editor: { ...SETTINGS.editor, languages } };
}

describe('Language', () => {
  test('offers Reset on overridden row only', async () => {
    await mount('Markdown');

    await expect.element(page.getByRole('button', { name: 'Reset Line endings' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Reset Tab width' })).not.toBeInTheDocument();
    await expect.element(page.getByRole('textbox', { name: 'Tab width' })).toHaveValue('4');
  });

  test('writes changed inherited value under language only', async () => {
    const { save } = await mount('Markdown');

    await userEvent.fill(page.getByRole('textbox', { name: 'Tab width' }), '2');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenLastCalledWith(withLanguages({ Markdown: { lineSeparator: '\n', tabSize: 2 }, Elm: {} }));
    await expect.element(page.getByRole('button', { name: 'Reset Tab width' })).toBeVisible();
  });

  test('reset drops key, keeping entry', async () => {
    const { save } = await mount('Markdown');

    await userEvent.click(page.getByRole('button', { name: 'Reset Line endings' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenLastCalledWith(withLanguages({ Markdown: {}, Elm: {} }));
    await expect.element(page.getByRole('button', { name: 'Reset Line endings' })).not.toBeInTheDocument();
  });

  test('reset empties entry, keeping it', async () => {
    const { save } = await mount('Markdown');

    await userEvent.click(page.getByRole('button', { name: 'Reset', exact: true }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenLastCalledWith(withLanguages({ Markdown: {}, Elm: {} }));
    await expect.element(page.getByRole('button', { name: 'Reset', exact: true })).toBeDisabled();
    await expect.element(page.getByRole('button', { name: 'Remove language' })).toBeEnabled();
  });

  test('removes language, returning to Editor', async () => {
    const { save, router } = await mount('Elm');
    await userEvent.click(page.getByRole('button', { name: 'Remove language' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenLastCalledWith(withLanguages({ Markdown: { lineSeparator: '\n' } }));
    await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/local/editor');
  });

  test('redirects to language listed as', async () => {
    const { router } = await mount('JSX', withLanguages({ JavaScript: {} }), 'JavaScript/JSX');
    expect(router.state.location.pathname).toBe('/settings/local/editor/JavaScript');
  });

  test('redirects to Editor for language not added', async () => {
    const { router } = await mount('Go', SETTINGS, 'Editor');
    expect(router.state.location.pathname).toBe('/settings/local/editor');
  });

  test('previews plugin language, and built-in language with plugin snippet', async () => {
    await mount('Toy', withLanguages({ Toy: {}, Rust: {} }), 'Toy', [PREVIEWS]);
    await expect.element(page.getByText('toy sample')).toBeVisible();

    await mount('Rust', withLanguages({ Toy: {}, Rust: {} }), 'Rust', [PREVIEWS]);
    await expect.element(page.getByText('fn plugin() {}')).toBeVisible();
  });

  test('previews language with plugin snippet keyed by name it is listed as', async () => {
    await mount('JavaScript', withLanguages({ JavaScript: {} }), 'JavaScript/JSX', [PREVIEWS]);
    await expect.element(page.getByText('const jsx = <p />;')).toBeVisible();
  });

  test('disables reset without overrides', async () => {
    await mount('Elm');
    await expect.element(page.getByRole('button', { name: 'Reset', exact: true })).toBeDisabled();
  });

  test('previews language, or shows there is none', async () => {
    await mount('Markdown');
    await expect.element(page.getByText('No preview for this language.')).not.toBeInTheDocument();
    await expect.poll(() => document.querySelector('.cm-editor')).not.toBeNull();

    await mount('Elm');
    await expect.element(page.getByText('No preview for this language.')).toBeVisible();
  });
});
