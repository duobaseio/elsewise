import { PLATFORM } from '@elsewise/components/lib/platform';
import {
  type DaemonSettings,
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
} from '@elsewise/frontend-plugin';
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

// Opens the Terminal page with the default settings and the local daemon's `daemonSettings`, whose default shell is
// `/bin/zsh -l`. Returns the bridge's save and the local daemon's settings update.
async function mount(daemonSettings = DEFAULT_DAEMON_SETTINGS) {
  const save = vi.fn(async () => {});
  const updateSettings = vi.fn(async () => ({}));
  window.bridge = {
    settings: {
      frontend: async () => DEFAULT_FRONTEND_SETTINGS,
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
      { getDefaultShell: async () => ({ command: '/bin/zsh -l' }) } as never,
    ),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/settings/local/terminal'] }),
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
  await expect.element(page.getByRole('heading', { name: 'Terminal' })).toBeVisible();
  await expect.element(page.getByRole('textbox', { name: 'Shell' })).not.toHaveValue('');
  return { save, updateSettings };
}

function withTerminal(changes: Partial<FrontendSettings['terminal']>): FrontendSettings {
  return {
    ...DEFAULT_FRONTEND_SETTINGS,
    terminal: { ...DEFAULT_FRONTEND_SETTINGS.terminal, ...changes },
  };
}

function withShell(shell: DaemonSettings['terminal']['shell']): DaemonSettings {
  return { ...DEFAULT_DAEMON_SETTINGS, terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, shell } };
}

describe('Terminal', () => {
  test('shows preview', async () => {
    await mount();

    await expect.poll(() => document.querySelector('.xterm')).not.toBeNull();
  });

  test('saves theme', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('combobox', { name: 'Theme' }));
    await userEvent.click(page.getByRole('option', { name: 'Dracula' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ theme: { source: 'elsewise', id: 'dracula' } }));
  });

  test('saves cursor style', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('combobox', { name: 'Cursor style' }));
    await userEvent.click(page.getByRole('option', { name: 'Underline' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ cursorStyle: 'underline' }));
  });

  test('saves cursor blinking', async () => {
    const { save } = await mount();
    const toggle = page.getByRole('switch', { name: 'Cursor blinking' });
    await expect.element(toggle).toBeChecked();

    await userEvent.click(toggle);

    await expect.element(toggle).not.toBeChecked();
    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ cursorBlink: false }));
  });

  test('saves ligatures', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Ligatures' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      withTerminal({ font: { ...DEFAULT_FRONTEND_SETTINGS.terminal.font, ligatures: false } }),
    );
  });

  test('saves line height within limits', async () => {
    const { save } = await mount();
    const input = page.getByRole('textbox', { name: 'Line height' });

    await userEvent.fill(input, '0.9');
    await expect.element(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.fill(input, '2.6');
    await expect.element(input).toHaveAttribute('aria-invalid', 'true');
    expect(save).not.toHaveBeenCalled();

    await userEvent.fill(input, '1.20');

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(
      withTerminal({ font: { ...DEFAULT_FRONTEND_SETTINGS.terminal.font, lineHeight: 1.2 } }),
    );
    await expect.element(input).toHaveValue('1.20');
  });

  test('keeps trailing zero of line height', async () => {
    const { save } = await mount();
    const input = page.getByRole('textbox', { name: 'Line height' });

    await userEvent.fill(input, '1.02');
    await expect.poll(() => save.mock.calls.length).toBe(1);
    await userEvent.keyboard('{Backspace}');

    await expect.poll(() => save.mock.calls.length).toBe(2);
    expect(save).toHaveBeenLastCalledWith(
      withTerminal({ font: { ...DEFAULT_FRONTEND_SETTINGS.terminal.font, lineHeight: 1 } }),
    );
    await expect.element(input).toHaveValue('1.0');
  });

  test('saves close confirmation', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Close confirmation' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ closeConfirmation: true }));
  });

  test('saves copy on select', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Copy on select' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ copyOnSelect: true }));
  });

  test.runIf(PLATFORM === 'mac')('saves option-click to select', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Option-click to select' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ macOptionClickForcesSelection: true }));
  });

  test.runIf(PLATFORM === 'mac')('saves option as meta', async () => {
    const { save } = await mount();

    await userEvent.click(page.getByRole('switch', { name: 'Option as Meta' }));

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(withTerminal({ macOptionIsMeta: true }));
  });

  test.skipIf(PLATFORM === 'mac')('hides macOS options', async () => {
    await mount();
    await expect.element(page.getByRole('switch', { name: 'Cursor blinking' })).toBeVisible();

    expect(document.querySelector('[aria-label="Option-click to select"]')).toBeNull();
    expect(document.querySelector('[aria-label="Option as Meta"]')).toBeNull();
  });

  test('shows default name of local daemon', async () => {
    await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, defaultName: 'Shell' },
    });

    await expect.element(page.getByRole('textbox', { name: 'Default name' })).toHaveValue('Shell');
  });

  test('saves trimmed default name to local daemon', async () => {
    const { save, updateSettings } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Default name' }), ' Shell ');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'defaultName'], value: { case: 'json', value: '"Shell"' } }],
    });
    expect(save).not.toHaveBeenCalled();
  });

  test('saves default for emptied default name', async () => {
    const { updateSettings } = await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, defaultName: 'Shell' },
    });
    const input = page.getByRole('textbox', { name: 'Default name' });

    await userEvent.clear(input);

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'defaultName'], value: { case: 'json', value: '"Terminal"' } }],
    });
    await expect.element(input).toHaveValue('');
  });

  test('resets default name to default', async () => {
    const { updateSettings } = await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, defaultName: 'Shell' },
    });

    await userEvent.click(page.getByRole('button', { name: 'Reset Default name' }));

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'defaultName'], value: { case: 'json', value: '"Terminal"' } }],
    });
  });

  test('shows default shell of local daemon', async () => {
    await mount();

    await expect.element(page.getByRole('textbox', { name: 'Shell' })).toHaveValue('/bin/zsh -l');
    await expect.element(page.getByRole('button', { name: 'Reset Shell' })).not.toBeInTheDocument();
  });

  test('shows shell of local daemon as written', async () => {
    await mount(withShell(`'/bin/zsh'  -c "tmux new -A"`));

    await expect.element(page.getByRole('textbox', { name: 'Shell' })).toHaveValue(`'/bin/zsh'  -c "tmux new -A"`);
  });

  test('saves shell on Enter', async () => {
    const { save, updateSettings } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Shell' }), '/bin/bash -l');
    expect(updateSettings).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'shell'], value: { case: 'json', value: '"/bin/bash -l"' } }],
    });
    expect(save).not.toHaveBeenCalled();
  });

  test('saves trimmed shell on blur, keeping quotes', async () => {
    const { updateSettings } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Shell' }), ` 'fish'  -l `);
    await userEvent.tab();

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'shell'], value: { case: 'json', value: JSON.stringify(`'fish'  -l`) } }],
    });
  });

  test('saves null for emptied shell', async () => {
    const { updateSettings } = await mount(withShell('fish'));

    await userEvent.clear(page.getByRole('textbox', { name: 'Shell' }));
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'shell'], value: { case: 'json', value: 'null' } }],
    });
  });

  test('saves null for default shell', async () => {
    const { updateSettings } = await mount(withShell('fish'));

    await userEvent.fill(page.getByRole('textbox', { name: 'Shell' }), '/bin/zsh -l');
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'shell'], value: { case: 'json', value: 'null' } }],
    });
  });

  test('restores default shell when emptied', async () => {
    const { updateSettings } = await mount();
    const input = page.getByRole('textbox', { name: 'Shell' });

    await userEvent.clear(input);
    await expect.element(input).toHaveAttribute('placeholder', '/bin/zsh -l');
    await userEvent.tab();

    await expect.element(input).toHaveValue('/bin/zsh -l');
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test('restores saved shell on Escape', async () => {
    const { updateSettings } = await mount(withShell('/bin/bash -l'));
    const input = page.getByRole('textbox', { name: 'Shell' });

    await userEvent.fill(input, 'fish');
    await userEvent.keyboard('{Escape}');

    await expect.element(input).toHaveValue('/bin/bash -l');
    await userEvent.tab();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test.each(['/bin/zsh -c "tmux new', '"" -l'])('rejects %s, keeping text', async (command) => {
    const { updateSettings } = await mount();
    const input = page.getByRole('textbox', { name: 'Shell' });

    await userEvent.fill(input, command);
    await userEvent.keyboard('{Enter}');
    await expect.element(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.tab();

    await expect.element(input).toHaveValue(command);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test('resets shell to default', async () => {
    const { updateSettings } = await mount(withShell('fish'));

    await userEvent.click(page.getByRole('button', { name: 'Reset Shell' }));

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'shell'], value: { case: 'json', value: 'null' } }],
    });
  });

  test('shows environment of local daemon', async () => {
    await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, environment: { EDITOR: 'vim' } },
    });

    await expect.element(page.getByRole('option', { name: 'EDITOR=vim' })).toBeVisible();
  });

  test('saves environment to local daemon', async () => {
    const { updateSettings } = await mount();

    await userEvent.click(page.getByRole('button', { name: 'Add variable' }));
    await userEvent.keyboard('EDITOR{Tab}vim{Enter}');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'environment'], value: { case: 'json', value: '{"EDITOR":"vim"}' } }],
    });
    await expect.element(page.getByRole('option', { name: 'EDITOR=vim' })).toBeVisible();
  });

  test('resets environment to empty', async () => {
    const { updateSettings } = await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, environment: { EDITOR: 'vim' } },
    });

    await userEvent.click(page.getByRole('button', { name: 'Reset Environment' }));

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'environment'], value: { case: 'json', value: '{}' } }],
    });
  });

  test('shows scrollback of local daemon', async () => {
    await mount({ ...DEFAULT_DAEMON_SETTINGS, terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 30000 } });

    await expect.element(page.getByRole('textbox', { name: 'Scrollback' })).toHaveValue('30000');
  });

  test('saves scrollback to local daemon', async () => {
    const { save, updateSettings } = await mount();

    await userEvent.fill(page.getByRole('textbox', { name: 'Scrollback' }), '20000');

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'scrollback'], value: { case: 'json', value: '20000' } }],
    });
    expect(save).not.toHaveBeenCalled();
  });

  test('resets scrollback to default', async () => {
    const { updateSettings } = await mount({
      ...DEFAULT_DAEMON_SETTINGS,
      terminal: { ...DEFAULT_DAEMON_SETTINGS.terminal, scrollback: 30000 },
    });

    await userEvent.click(page.getByRole('button', { name: 'Reset Scrollback' }));

    await expect.poll(() => updateSettings.mock.calls.length).toBe(1);
    expect(updateSettings).toHaveBeenCalledWith({
      updates: [{ path: ['terminal', 'scrollback'], value: { case: 'json', value: '10000' } }],
    });
  });
});
