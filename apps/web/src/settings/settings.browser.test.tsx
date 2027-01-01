import { create } from '@bufbuild/protobuf';
import { DEFAULT_FRONTEND_SETTINGS, type UserProjectSettings, type WorkspaceId } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { WatchProjectSettingsResponseSchema } from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';
import {
  ProjectSettingsStore,
  ProjectSettingsStoreContext,
  userProjectSettingsQuery,
} from '@/settings/project-settings-store';
import { OPEN_SETTINGS, useEditorSettings, useFrontendSettings } from '@/settings/settings';
import { builtInApplication } from '../../test/commands';

const SINGAPORE = { daemon: 'local', project: 'elsewise', workspace: 'singapore' };

// Returns a store whose daemon sends the settings given to `send` to a watch.
function projectSettings() {
  const queue: object[] = [];
  let wake: (() => void) | undefined;
  const store = new ProjectSettingsStore(async () => ({
    settingsService: {
      watchProjectSettings: (_request, options) =>
        (async function* () {
          while (options?.signal?.aborted !== true) {
            for (let settings = queue.shift(); settings !== undefined; settings = queue.shift()) {
              yield create(WatchProjectSettingsResponseSchema, { settings: JSON.stringify(settings) });
            }
            await new Promise<void>((resolve) => {
              wake = resolve;
              options?.signal?.addEventListener('abort', () => resolve());
            });
          }
        })(),
    },
  }));
  return {
    store,
    send: (settings: object) => {
      queue.push(settings);
      wake?.();
    },
  };
}

describe('useFrontendSettings', () => {
  // Renders the hidden globs and default branch prefix of `workspace` into the page.
  async function mount(
    workspace: WorkspaceId | undefined,
    store: ProjectSettingsStore,
    user: UserProjectSettings = {},
  ) {
    const client = new QueryClient();
    client.setQueryData(userProjectSettingsQuery(SINGAPORE).queryKey, user);
    const application = builtInApplication({
      frontend: {
        ...DEFAULT_FRONTEND_SETTINGS,
        fileTree: { ...DEFAULT_FRONTEND_SETTINGS.fileTree, hidden: ['.git/'] },
        workspace: { ...DEFAULT_FRONTEND_SETTINGS.workspace, defaultBranchPrefix: 'me/' },
      },
    });
    await render(
      <QueryClientProvider client={client}>
        <ApplicationManagerContext value={application}>
          <ProjectSettingsStoreContext value={store}>
            <Resolved workspace={workspace} />
          </ProjectSettingsStoreContext>
        </ApplicationManagerContext>
      </QueryClientProvider>,
    );
    return page.getByRole('status');
  }

  test('returns frontend settings without workspace', async () => {
    const { store, send } = projectSettings();
    send({ fileTree: { hidden: ['dist/'] } });

    await expect
      .element(await mount(undefined, store, { workspace: { defaultBranchPrefix: 'mine/' } }))
      .toHaveTextContent('.git/ me/');
  });

  test('takes project settings of workspace', async () => {
    const { store, send } = projectSettings();
    send({ fileTree: { hidden: ['dist/'] } });

    await expect.element(await mount(SINGAPORE, store)).toHaveTextContent('dist/ me/');
  });

  test('takes user settings over project', async () => {
    const { store, send } = projectSettings();
    send({ fileTree: { hidden: ['dist/'] }, workspace: { defaultBranchPrefix: 'feature/' } });

    await expect
      .element(await mount(SINGAPORE, store, { workspace: { defaultBranchPrefix: 'mine/' } }))
      .toHaveTextContent('dist/ mine/');
  });

  test('follows project settings as they change', async () => {
    const { store, send } = projectSettings();
    send({ fileTree: { hidden: ['dist/'] } });
    const status = await mount(SINGAPORE, store);
    await expect.element(status).toHaveTextContent('dist/ me/');

    send({});

    await expect.element(status).toHaveTextContent('.git/ me/');
  });
});

describe('useEditorSettings', () => {
  // Renders the setting `key` of `language` into the page.
  async function mount(language: string, key: 'tabSize') {
    const application = builtInApplication({
      frontend: {
        ...DEFAULT_FRONTEND_SETTINGS,
        editor: {
          ...DEFAULT_FRONTEND_SETTINGS.editor,
          tabSize: 4,
          languages: { JavaScript: { tabSize: 2 } },
        },
      },
    });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <ApplicationManagerContext value={application}>
          <Setting language={language} settingKey={key} />
        </ApplicationManagerContext>
      </QueryClientProvider>,
    );
    return page.getByRole('status');
  }

  test('reads entry of language listed as', async () => {
    await expect.element(await mount('JSX', 'tabSize')).toHaveTextContent('2');
  });

  test('falls back to editor without entry', async () => {
    await expect.element(await mount('TSX', 'tabSize')).toHaveTextContent('4');
  });
});

describe('OPEN_SETTINGS', () => {
  async function open(pathname: string): Promise<string> {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: [pathname] }),
    });
    const application = builtInApplication();

    OPEN_SETTINGS.run({ ...application, router });

    await new Promise((resolve) => setTimeout(resolve));
    return router.history.location.pathname;
  }

  test('opens settings', async () => {
    await expect(open('/Elsewise/Singapore')).resolves.toBe('/settings');
  });

  test('keeps open settings page', async () => {
    await expect(open('/settings/local/terminal')).resolves.toBe('/settings/local/terminal');
  });
});

function Resolved({ workspace }: { workspace: WorkspaceId | undefined }) {
  const hidden = useFrontendSettings(workspace, (settings) => settings.fileTree.hidden);
  const prefix = useFrontendSettings(workspace, (settings) => settings.workspace.defaultBranchPrefix);
  return (
    <output>
      {hidden.join(',')} {prefix}
    </output>
  );
}

function Setting({ language, settingKey }: { language: string; settingKey: 'tabSize' }) {
  return <output>{useEditorSettings(undefined, language, settingKey)}</output>;
}
