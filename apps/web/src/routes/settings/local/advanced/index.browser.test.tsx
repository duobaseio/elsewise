import { DEFAULT_DAEMON_SETTINGS, DEFAULT_FRONTEND_SETTINGS } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { frontendSettingsQuery } from '@/settings/settings';

afterEach(() => {
  window.bridge = undefined;
});

// Opens the Advanced page with the local daemon's `daemonSettings`. Returns the router and the local daemon's settings
// update.
async function mount(daemonSettings = DEFAULT_DAEMON_SETTINGS) {
  const updateSettings = vi.fn(async () => ({}));
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, DEFAULT_FRONTEND_SETTINGS);
  client.setQueryData(
    daemonQuery(LOCAL_DAEMON_ID).queryKey,
    new DaemonManager(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      {
        watchSettings: async function* () {
          yield { settings: JSON.stringify(daemonSettings) };
        },
        updateSettings,
      } as never,
      undefined as never,
    ),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/settings/local/advanced'] }),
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
  await expect.element(page.getByRole('heading', { name: 'Advanced', level: 1 })).toBeVisible();
  return { router, updateSettings };
}

describe('Advanced', () => {
  test('shows values of local daemon', async () => {
    await mount({ ...DEFAULT_DAEMON_SETTINGS, git: { ...DEFAULT_DAEMON_SETTINGS.git, pollInterval: 7000 } });

    await expect.element(page.getByRole('textbox', { name: 'Git poll interval (ms)' })).toHaveValue('7000');
    await expect.element(page.getByRole('textbox', { name: 'File system poll interval (ms)' })).toHaveValue('5000');
  });

  test('saves value to local daemon', async () => {
    const { updateSettings } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Git poll interval (ms)' }), '8000');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['git', 'pollInterval'], value: { case: 'json', value: '8000' } }],
    });
  });

  test('resets value to default', async () => {
    const { updateSettings } = await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      git: { ...DEFAULT_DAEMON_SETTINGS.git, pollInterval: 7000 },
    });

    await userEvent.click(page.getByRole('button', { name: 'Reset Poll interval (ms)' }));

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['git', 'pollInterval'], value: { case: 'json', value: '5000' } }],
    });
  });

  test('applies and resets line number font delta', async () => {
    const { updateSettings } = await mount();
    const setFrontend = vi.fn(async () => {});
    window.bridge = { settings: { setFrontend } } as never;
    const size = () => document.documentElement.style.getPropertyValue('--text-code-gutter');
    expect(size()).toBe('12px');

    await userEvent.fill(page.getByRole('textbox', { name: 'Editor line number font delta (px)' }), '-3');

    await expect.poll(size).toBe('10px');
    expect(setFrontend).toHaveBeenLastCalledWith({
      ...DEFAULT_FRONTEND_SETTINGS,
      editor: { ...DEFAULT_FRONTEND_SETTINGS.editor, lineNumberFontDelta: -3 },
    });

    await userEvent.click(page.getByRole('button', { name: 'Reset Line number font delta (px)' }));

    await expect.poll(size).toBe('12px');
    expect(setFrontend).toHaveBeenLastCalledWith(DEFAULT_FRONTEND_SETTINGS);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test('shows and hides dev tools menu', async () => {
    const { updateSettings } = await mount();
    const setFrontend = vi.fn(async () => {});
    window.bridge = { settings: { setFrontend } } as never;
    const menu = page.getByRole('button', { name: 'Dev tools', exact: true }).and(page.getByLabelText('Dev tools'));
    await expect.element(menu).not.toBeInTheDocument();

    await userEvent.click(page.getByRole('switch', { name: 'Dev tools floating menu' }));

    await expect.element(menu).toBeVisible();
    expect(setFrontend).toHaveBeenLastCalledWith({ ...DEFAULT_FRONTEND_SETTINGS, devTools: { menu: true } });

    await userEvent.click(page.getByRole('button', { name: 'Reset Floating menu' }));

    await expect.element(menu).not.toBeInTheDocument();
    expect(setFrontend).toHaveBeenLastCalledWith(DEFAULT_FRONTEND_SETTINGS);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test('refuses value out of range', async () => {
    const { updateSettings } = await mount();
    const input = page.getByRole('textbox', { name: 'Daemon plugins crash limit' });

    await userEvent.fill(input, '0');

    await expect.element(input).toHaveAttribute('aria-invalid', 'true');
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test('filters rows by label', async () => {
    await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Search advanced settings' }), 'poll');

    await expect.element(page.getByRole('textbox', { name: 'Git poll interval (ms)' })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'File system poll interval (ms)' })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Git log limit' })).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { name: 'Daemon plugins' })).not.toBeInTheDocument();
  });

  test('keeps section matching search', async () => {
    await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Search advanced settings' }), 'daemon plugins');

    await expect.element(page.getByRole('textbox', { name: 'Daemon plugins restart delay (ms)' })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: 'Daemon plugins close timeout (ms)' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Git' })).not.toBeInTheDocument();
  });

  test('shows no results', async () => {
    await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Search advanced settings' }), 'zzz');

    await expect.element(page.getByText('No settings found')).toBeVisible();
  });

  test('opens section of highlighted setting', async () => {
    const { router } = await mount();
    await userEvent.click(page.getByRole('button', { name: 'Git' }));
    await expect.element(page.getByRole('textbox', { name: 'Git debounce (ms)' })).not.toBeInTheDocument();

    await router.navigate({ to: '/settings/local/advanced', search: { highlight: 'git.debounce' } });

    await expect.element(page.getByRole('textbox', { name: 'Git debounce (ms)' })).toBeVisible();
  });
});
