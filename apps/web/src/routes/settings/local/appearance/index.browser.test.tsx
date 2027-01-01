import { HighlightProvider } from '@elsewise/components/components/settings';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { Appearance } from '@/routes/settings/local/appearance';
import { frontendSettingsQuery } from '@/settings/settings';
import { appearanceManager } from '../../../../../test/appearance';
import { builtInApplication } from '../../../../../test/commands';

afterEach(() => {
  window.bridge = undefined;
});

// Renders the page with `settings`, highlighting the row `highlight`. Returns the bridge's save.
async function mount(settings: FrontendSettings = DEFAULT_FRONTEND_SETTINGS, highlight?: string) {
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
  // The page links to its siblings, so it needs a router around it.
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <HighlightProvider id={highlight}>
          <Appearance />
        </HighlightProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
          <ApplicationManagerContext
            value={builtInApplication({
              appearance: appearanceManager({
                client,
                systemIconThemes: [{ id: 'outline', theme: { name: 'Outline', icons: {} } }],
                fileIconThemes: [{ id: 'flat', theme: { name: 'Flat', file: 'data:image/svg+xml,flat' } }],
              }),
            })}
          >
            <RouterProvider router={router} />
          </ApplicationManagerContext>
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  return save;
}

function withAppearance(changes: Partial<FrontendSettings['appearance']>): FrontendSettings {
  return { ...DEFAULT_FRONTEND_SETTINGS, appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, ...changes } };
}

describe('Appearance', () => {
  test('saves brightness', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Brightness' }));
    await userEvent.click(page.getByRole('option', { name: 'Dark' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ brightness: 'dark' }));
  });

  test('saves theme', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Theme' }));
    await userEvent.click(page.getByRole('option', { name: 'Dracula' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ theme: { source: 'elsewise', id: 'dracula' } }));
  });

  test('saves system icon theme', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'System icon theme' }));
    await userEvent.click(page.getByRole('option', { name: 'Outline' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ systemIconTheme: { source: 'user', id: 'outline' } }));
  });

  test('saves file icon theme', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'File icon theme' }));
    await userEvent.click(page.getByRole('option', { name: 'Flat' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ fileIconTheme: { source: 'user', id: 'flat' } }));
  });

  test('saves density', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Density' }));
    await userEvent.click(page.getByRole('option', { name: 'Compact' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ density: 'compact' }));
  });

  test.each([true, false])('reflects ligatures (%s)', async (ligatures) => {
    await mount(withAppearance({ font: { ...DEFAULT_FRONTEND_SETTINGS.appearance.font, ligatures } }));
    const toggle = page.getByRole('switch', { name: 'Ligatures' });
    await (ligatures ? expect.element(toggle).toBeChecked() : expect.element(toggle).not.toBeChecked());
  });

  test('saves only ligatures leaf', async () => {
    const save = await mount();
    const toggle = page.getByRole('switch', { name: 'Ligatures' });
    await expect.element(toggle).toBeChecked();

    await userEvent.click(toggle);

    await expect.element(toggle).not.toBeChecked();
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      withAppearance({ font: { ...DEFAULT_FRONTEND_SETTINGS.appearance.font, ligatures: false } }),
    );
  });

  test('saves font size', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Font size' }));
    await userEvent.click(page.getByRole('option', { name: '16' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      withAppearance({ font: { ...DEFAULT_FRONTEND_SETTINGS.appearance.font, size: 16 } }),
    );
  });

  test('saves line height', async () => {
    const save = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Line height' }), '1.8');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      withAppearance({ font: { ...DEFAULT_FRONTEND_SETTINGS.appearance.font, lineHeight: 1.8 } }),
    );
  });

  test('saves display font', async () => {
    const save = await mount();
    await userEvent.click(page.getByRole('combobox', { name: 'Display font' }));
    await userEvent.click(page.getByRole('option', { name: 'Inter' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ displayFont: 'InterVariable' }));
  });

  test.each([
    ['Label tooltip delay (ms)', 'labelTooltipDelay'],
    ['Description tooltip delay (ms)', 'descriptionTooltipDelay'],
  ] as const)('saves %s', async (label, key) => {
    const save = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: label }), '500');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withAppearance({ [key]: 500 }));
  });

  test('washes highlighted row only', async () => {
    await mount(DEFAULT_FRONTEND_SETTINGS, 'ligatures');

    expect(document.querySelectorAll('[data-highlighted]')).toHaveLength(1);
    expect(document.querySelector('#ligatures')).toHaveAttribute('data-highlighted');
  });
});
