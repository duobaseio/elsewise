import {
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type ProjectSettings,
  type UserProjectSettings,
} from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { routeTree } from '@/routeTree.gen';
import { ProjectSettingsStore, ProjectSettingsStoreContext } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';

export const PROJECT = '/settings/project/local/forui';
export const PAGES = {
  workspace: `${PROJECT}/workspace`,
  editor: `${PROJECT}/editor`,
  fileTree: `${PROJECT}/file-tree`,
  terminal: `${PROJECT}/terminal`,
};
export const HIDDEN = DEFAULT_FRONTEND_SETTINGS.fileTree.hidden;

// Renders the app at `entry` with the user project settings and each workspace's project settings. Returns the
// router, the bridge's save and the daemon's update. The workspaces are returned once `workspaces` resolves, and the
// scope select is not awaited.
export async function mount(
  entry: string,
  {
    user = {},
    main = {},
    feature = {},
    workspaces,
  }: {
    user?: UserProjectSettings;
    main?: ProjectSettings;
    feature?: ProjectSettings;
    workspaces?: Promise<void>;
  } = {},
) {
  onTestFinished(() => {
    window.bridge = undefined;
  });
  const save = vi.fn(async () => {});
  window.bridge = {
    settings: {
      frontend: async () => DEFAULT_FRONTEND_SETTINGS,
      setFrontend: async () => {},
      userProject: async () => user,
      setUserProject: save,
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

  const files: Record<string, Record<string, Record<string, unknown>>> = {
    main: structuredClone(main) as Record<string, Record<string, unknown>>,
    feature: structuredClone(feature) as Record<string, Record<string, unknown>>,
  };
  const changed: Record<string, () => void> = {};
  const update = vi.fn(
    async ({
      workspaceId,
      updates,
    }: {
      workspaceId: string;
      updates: { path: string[]; value: { case: 'json'; value: string } | { case: 'unset'; value: object } }[];
    }) => {
      for (const { path, value } of updates) {
        const [section = '', key = ''] = path;
        const file = files[workspaceId] ?? {};
        file[section] = { ...file[section], [key]: value.case === 'json' ? JSON.parse(value.value) : undefined };
        files[workspaceId] = file;
      }
      changed[workspaceId]?.();
      return {};
    },
  );
  const daemon = {
    settings: DEFAULT_DAEMON_SETTINGS,
    onSettingsChange: () => () => {},
    projects: {
      getProjects: async () => ({ projects: [{ id: 'forui', name: 'Forui', absolutePath: '/code/forui' }] }),
      getWorkspaces: async () => {
        await workspaces;
        return {
          workspaces: [
            { id: 'main', name: 'main', main: true },
            { id: 'feature', name: 'feature', main: false },
          ],
        };
      },
    },
    settingsService: {
      updateProjectSettings: update,
      async *watchProjectSettings({ workspaceId }: { workspaceId: string }, { signal }: { signal: AbortSignal }) {
        while (!signal.aborted) {
          yield { settings: JSON.stringify(files[workspaceId] ?? {}) };
          await new Promise<void>((resolve) => {
            changed[workspaceId] = resolve;
            signal.addEventListener('abort', () => resolve());
          });
        }
      },
    },
  } as unknown as DaemonManager;

  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, DEFAULT_FRONTEND_SETTINGS);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, daemon);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [entry] }) });
  await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <WorkspaceStateStoreContext value={new WorkspaceStateStore(undefined)}>
          <ProjectSettingsStoreContext value={new ProjectSettingsStore(async () => daemon)}>
            <RouterProvider router={router} />
          </ProjectSettingsStoreContext>
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  if (workspaces === undefined) {
    await expect.element(target()).toBeVisible();
  }
  return { router, save, update };
}

export function target() {
  return page.getByRole('combobox', { name: 'Scope' });
}

export async function choose(name: string) {
  await userEvent.click(target());
  await userEvent.click(page.getByRole('option', { name, exact: true }));
}

export function pattern(name: string) {
  return page.getByRole('option', { name, exact: true });
}

export async function add(text: string) {
  await userEvent.click(page.getByRole('textbox', { name: 'Add pattern' }));
  await userEvent.keyboard(`${text}{Enter}`);
}
