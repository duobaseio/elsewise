import {
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type UserProjectSettings,
} from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { userProjectSettingsQuery } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { THEMES } from '../../../../sheet';

async function mount(theme: 'light' | 'dark', user: UserProjectSettings = {}) {
  onTestFinished(() => {
    delete document.documentElement.dataset.brightness;
  });
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, {
    ...DEFAULT_FRONTEND_SETTINGS,
    appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: theme },
  });
  client.setQueryData(userProjectSettingsQuery({ daemon: LOCAL_DAEMON_ID, project: 'forui' }).queryKey, user);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    settings: DEFAULT_DAEMON_SETTINGS,
    onSettingsChange: () => () => {},
    projects: {
      getProjects: async () => ({ projects: [{ id: 'forui', name: 'Forui', absolutePath: '/code/forui' }] }),
      getWorkspaces: async () => ({
        workspaces: [
          { id: 'main', name: 'main', main: true },
          { id: 'feature', name: 'feature/project-settings', main: false },
        ],
      }),
    },
  } as unknown as DaemonManager);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/settings/project/local/forui'] }),
  });
  await render(
    <div className="font-sans" data-brightness={theme} data-testid="sheet" style={{ width: 1200, height: 560 }}>
      <QueryClientProvider client={client}>
        <PluginStoreContext value={new PluginStore()}>
          <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
            <RouterProvider router={router} />
          </WorkspaceStateStoreContext>
        </PluginStoreContext>
      </QueryClientProvider>
    </div>,
  );
  await expect.element(page.getByRole('combobox', { name: 'Scope' })).toBeVisible();
  await expect.element(page.getByRole('textbox', { name: 'Add pattern' })).toBeInTheDocument();
  await userEvent.hover(page.getByRole('heading', { name: 'Workspace' }));
  return router;
}

test.each(THEMES)('project workspace for user (%s)', async (theme) => {
  await mount(theme);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`workspace-user-${theme}`);
});

test.each(THEMES)('project target select (%s)', async (theme) => {
  await mount(theme);
  await userEvent.click(page.getByRole('combobox', { name: 'Scope' }));
  await expect.poll(() => document.querySelectorAll('[data-slot="combobox-content"] [role="option"]').length).toBe(3);

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`target-select-${theme}`);
});

test.each(THEMES)('project page workspace cannot hold (%s)', async (theme) => {
  await mount(theme);
  await userEvent.click(page.getByRole('treeitem', { name: 'Editor' }));
  await userEvent.click(page.getByRole('combobox', { name: 'Scope' }));
  await userEvent.click(page.getByRole('option', { name: 'main', exact: true }));
  await expect.poll(() => document.querySelector('[data-slot="page-rows"]')?.hasAttribute('inert')).toBe(true);
  await userEvent.hover(page.getByRole('main'));

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`editor-workspace-${theme}`);
});

test.each(THEMES)('project language (%s)', async (theme) => {
  const router = await mount(theme, { editor: { languages: { Go: {} } } });
  await router.navigate({
    to: '/settings/project/$daemon/$project/editor/$language',
    params: { daemon: 'local', project: 'forui', language: 'Go' },
  });
  await expect.element(page.getByRole('heading', { name: 'Go' })).toBeVisible();
  await expect.poll(() => document.querySelector('[data-slot="split-page"] .cm-content')).not.toBeNull();
  await userEvent.hover(page.getByRole('heading', { name: 'Go' }));

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`language-${theme}`);
});
