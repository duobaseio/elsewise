import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { frontendSettingsQuery } from '@/settings/settings';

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

afterEach(() => {
  window.bridge = undefined;
});

// Opens the Editor page with `settings`. Returns the bridge's save and the router.
async function mount(settings = SETTINGS) {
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
    history: createMemoryHistory({ initialEntries: ['/settings/local/editor'] }),
  });
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
          <RouterProvider router={router} />
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'Editor' })).toBeVisible();
  return { save, router };
}

function withEditor(changes: Partial<FrontendSettings['editor']>): FrontendSettings {
  return { ...SETTINGS, editor: { ...SETTINGS.editor, ...changes } };
}

describe('Editor', () => {
  test('saves theme', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('combobox', { name: 'Theme' }));
    await userEvent.click(page.getByRole('option', { name: 'Dracula' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withEditor({ theme: { source: 'elsewise', id: 'dracula' } }));
  });

  test.each([
    ['Line numbers', 'lineNumbers'],
    ['Line wrapping', 'lineWrapping'],
    ['Completion documentation', 'completionDocumentation'],
    ['Hover above', 'hoverAbove'],
    ['Highlight usages', 'highlightUsages'],
    ['Scrollbar markers', 'scrollbarMarkers'],
  ] as const)('toggles %s', async (label, key) => {
    const { save } = await mount();
    await userEvent.click(page.getByRole('switch', { name: label }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withEditor({ [key]: !SETTINGS.editor[key] }));
  });

  test.each([true, false])('help follows completion documentation (%s)', async (completionDocumentation) => {
    await mount(withEditor({ completionDocumentation }));

    await userEvent.hover(document.querySelector('#completionDocumentation [data-slot="row-help"]') as Element);

    await expect
      .poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent, { timeout: 3000 })
      .toContain('Documentation may require a language server.');
    const documentation = expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent);
    if (completionDocumentation) {
      documentation.toContain('Returns an iterator over the slice.');
    } else {
      documentation.not.toContain('Returns an iterator over the slice.');
    }
  });

  test('saves hover delay', async () => {
    const { save } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Hover delay (ms)' }), '500');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withEditor({ hoverDelay: 500 }));
  });

  test('saves diff layout', async () => {
    const { save } = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Default diff layout' }));
    await userEvent.click(page.getByRole('option', { name: 'Unified' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withEditor({ diffLayout: 'unified' }));
  });

  test('saves font size', async () => {
    const { save } = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Font size' }));
    await userEvent.click(page.getByRole('option', { name: '14' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withEditor({ font: { ...SETTINGS.editor.font, size: 14 } }));
  });

  test('saves line height', async () => {
    const { save } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Line height' }), '1.8');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withEditor({ font: { ...SETTINGS.editor.font, lineHeight: 1.8 } }));
  });

  test('saves tab width', async () => {
    const { save } = await mount();
    await userEvent.fill(page.getByRole('textbox', { name: 'Tab width' }), '8');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenLastCalledWith(withEditor({ tabSize: 8 }));
  });
});
