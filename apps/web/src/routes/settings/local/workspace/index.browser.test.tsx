import { DEFAULT_DAEMON_SETTINGS, DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { Workspace } from '@/routes/settings/local/workspace';
import { builtInApplication } from '../../../../../test/commands';

afterEach(() => {
  window.bridge = undefined;
});

const EXCLUSIONS = DEFAULT_DAEMON_SETTINGS.fileSystem.exclusions;

// Renders the page with `settings` and the local daemon excluding `exclusions`. Returns the bridge's save and the local
// daemon's settings update.
async function mount(
  settings: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  exclusions: readonly string[] = EXCLUSIONS,
) {
  const save = vi.fn(async () => {});
  const updateSettings = vi.fn(async () => ({}));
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
  client.setQueryData(
    daemonQuery(LOCAL_DAEMON_ID).queryKey,
    new DaemonManager(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      {
        watchSettings: async function* () {
          yield {
            settings: JSON.stringify({
              ...DEFAULT_DAEMON_SETTINGS,
              fileSystem: { ...DEFAULT_DAEMON_SETTINGS.fileSystem, exclusions },
            }),
          };
        },
        updateSettings,
      } as never,
      undefined as never,
    ),
  );
  await render(
    <QueryClientProvider client={client}>
      <ApplicationManagerContext value={builtInApplication({ frontend: settings })}>
        <PluginStoreContext value={new PluginStore()}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <Workspace />
          </WorkspaceStateStoreContext>
        </PluginStoreContext>
      </ApplicationManagerContext>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
  return { save, updateSettings };
}

describe('Workspace', () => {
  test('saves default branch prefix', async () => {
    const { save } = await mount();

    const field = page.getByRole('textbox', { name: 'Default branch prefix' });
    await userEvent.clear(field);
    await userEvent.type(field, 'me/');

    await expect.poll(() => save.mock.calls.length).toBe(4);
    expect(save).toHaveBeenLastCalledWith({
      ...DEFAULT_FRONTEND_SETTINGS,
      workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, defaultBranchPrefix: 'me/' },
    });
  });

  test('shows tab on the left by default', async () => {
    await mount();

    const value = page
      .getByRole('combobox', { name: 'Tab after close' })
      .element()
      .querySelector('[data-slot="select-value"]');
    expect(value?.textContent).toBe('Tab on the left');
  });

  test('saves close activation', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('combobox', { name: 'Tab after close' }));
    await userEvent.click(page.getByRole('option', { name: 'Most recent tab' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_FRONTEND_SETTINGS,
      workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, closeActivation: 'recent' },
    });
  });

  test('saves tab tooltips', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Tab tooltips' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_FRONTEND_SETTINGS,
      workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, tabTooltips: false },
    });
  });

  test('saves unique tab names', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Unique tab names' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_FRONTEND_SETTINGS,
      workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, uniqueTabNames: false },
    });
  });

  test('saves unsaved badges', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Unsaved badges' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_FRONTEND_SETTINGS,
      workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, unsavedBadges: true },
    });
  });

  test('lists excluded patterns of local daemon', async () => {
    await mount(DEFAULT_FRONTEND_SETTINGS, ['target/']);

    await expect.element(page.getByRole('option', { name: 'target/', exact: true })).toBeVisible();
  });

  test('saves excluded pattern to local daemon', async () => {
    const { updateSettings } = await mount();

    await userEvent.click(page.getByRole('textbox', { name: 'Add pattern' }));
    await userEvent.keyboard('dist/{Enter}');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [
        {
          path: ['fileSystem', 'exclusions'],
          value: { case: 'json', value: JSON.stringify([...EXCLUSIONS, 'dist/']) },
        },
      ],
    });
    await expect.element(page.getByRole('option', { name: 'dist/', exact: true })).toBeVisible();
  });

  test('restores excluded patterns after failed save', async () => {
    const { updateSettings } = await mount();
    updateSettings.mockRejectedValueOnce(new Error('offline'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await userEvent.click(page.getByRole('textbox', { name: 'Add pattern' }));
    await userEvent.keyboard('dist/{Enter}');

    await expect.poll(() => error.mock.calls.length).toBe(1);
    await expect.element(page.getByRole('option', { name: 'dist/', exact: true })).not.toBeInTheDocument();
    error.mockRestore();
  });

  test('resets excluded patterns to defaults', async () => {
    const { updateSettings } = await mount(DEFAULT_FRONTEND_SETTINGS, ['target/']);

    await userEvent.click(page.getByRole('button', { name: 'Reset Excluded files' }));

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['fileSystem', 'exclusions'], value: { case: 'json', value: JSON.stringify(EXCLUSIONS) } }],
    });
  });
});
