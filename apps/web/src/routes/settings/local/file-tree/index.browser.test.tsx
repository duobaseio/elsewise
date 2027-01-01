import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { FileTree } from '@/routes/settings/local/file-tree';
import { builtInApplication } from '../../../../../test/commands';

afterEach(() => {
  window.bridge = undefined;
});

// Renders the page with `settings`. Returns the bridge's save.
async function mount(settings: FrontendSettings = DEFAULT_FRONTEND_SETTINGS) {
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
  await render(
    <QueryClientProvider client={client}>
      <ApplicationManagerContext value={builtInApplication({ frontend: settings })}>
        <PluginStoreContext value={new PluginStore()}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <FileTree />
          </WorkspaceStateStoreContext>
        </PluginStoreContext>
      </ApplicationManagerContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'File tree' })).toBeVisible();
  return save;
}

function withFileTree(changes: Partial<FrontendSettings['fileTree']>): FrontendSettings {
  return { ...DEFAULT_FRONTEND_SETTINGS, fileTree: { ...DEFAULT_FRONTEND_SETTINGS.fileTree, ...changes } };
}

describe('FileTree', () => {
  test('saves only git status badges leaf', async () => {
    const save = await mount();
    const toggle = page.getByRole('switch', { name: 'Git status badges' });
    await expect.element(toggle).not.toBeChecked();

    await userEvent.click(toggle);

    await expect.element(toggle).toBeChecked();
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withFileTree({ gitStatusBadges: true }));
  });

  test('saves only indent guides leaf', async () => {
    const save = await mount();
    const toggle = page.getByRole('switch', { name: 'Indent guides' });
    await expect.element(toggle).toBeChecked();

    await userEvent.click(toggle);

    await expect.element(toggle).not.toBeChecked();
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withFileTree({ indentGuides: false }));
  });

  test.each([true, false])('help follows indent guides (%s)', async (indentGuides) => {
    await mount(withFileTree({ indentGuides }));

    await userEvent.hover(document.querySelector('#indentGuides [data-slot="row-help"]') as Element);

    await expect
      .poll(() => document.querySelector('[data-slot="tooltip-content"] [data-indent-guides]'), { timeout: 3000 })
      .not.toBeNull();
    const tree = document.querySelector('[data-slot="tooltip-content"] [data-indent-guides]');
    expect(tree?.getAttribute('data-indent-guides') !== 'false').toBe(indentGuides);
  });

  test('saves only path tooltips leaf', async () => {
    const save = await mount();
    const toggle = page.getByRole('switch', { name: 'Path tooltips' });
    await expect.element(toggle).not.toBeChecked();

    await userEvent.click(toggle);

    await expect.element(toggle).toBeChecked();
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withFileTree({ pathTooltips: true }));
  });

  test.each([true, false])('help follows path tooltips (%s)', async (pathTooltips) => {
    await mount(withFileTree({ pathTooltips }));

    await userEvent.hover(document.querySelector('#pathTooltips [data-slot="row-help"]') as Element);

    await expect
      .poll(() => document.querySelector('[data-slot="tooltip-content"] file-tree-container'), { timeout: 3000 })
      .not.toBeNull();
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent?.includes('/home/elsewise')).toBe(
      pathTooltips,
    );
  });

  test('resets hidden files to defaults', async () => {
    const save = await mount(withFileTree({ hidden: ['dist'] }));

    await userEvent.click(page.getByRole('button', { name: 'Reset Hidden files' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(DEFAULT_FRONTEND_SETTINGS);
  });

  test('offers Reset only when hidden files changed', async () => {
    await mount();

    await expect.element(page.getByRole('button', { name: 'Reset Hidden files' })).not.toBeInTheDocument();
  });
});
