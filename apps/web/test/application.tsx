import { APPLICATION_SCOPE } from '@elsewise/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AnyRouter, RouterProvider } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { userFileIconThemes, userSystemIconThemes, userThemes } from '@/appearance/appearance-manager';
import { createApplication } from '@/application';
import { ApplicationManagerContext } from '@/application-manager';
import { userKeymapsQuery } from '@/command/keymap/keymap';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { type ProjectSettingsStore, ProjectSettingsStoreContext } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';

// Returns `router`'s routes inside the application and the providers `main.tsx` gives them.
export async function app(
  client: QueryClient,
  router: AnyRouter,
  plugins = new PluginStore(),
  projectSettings: ProjectSettingsStore | null = null,
): Promise<ReactNode> {
  const workspaces = new WorkspaceStateStore(undefined);
  const themes = userThemes(APPLICATION_SCOPE);
  const systemIconThemes = userSystemIconThemes(APPLICATION_SCOPE);
  const fileIconThemes = userFileIconThemes(APPLICATION_SCOPE);
  const [frontend, keymaps] = await Promise.all([
    client.query(frontendSettingsQuery),
    client.query(userKeymapsQuery),
    themes.peekPromise(),
    systemIconThemes.peekPromise(),
    fileIconThemes.peekPromise(),
  ]);
  const application = createApplication(
    client,
    router,
    plugins,
    workspaces,
    frontend,
    themes,
    systemIconThemes,
    fileIconThemes,
    keymaps,
  );

  return (
    <QueryClientProvider client={client}>
      <PluginStoreContext value={plugins}>
        <WorkspaceStateStoreContext value={workspaces}>
          <ProjectSettingsStoreContext value={projectSettings}>
            <ApplicationManagerContext value={application}>
              <LanguageServersContext value={new LanguageServers(application.editor)}>
                <RouterProvider router={router} />
              </LanguageServersContext>
            </ApplicationManagerContext>
          </ProjectSettingsStoreContext>
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>
  );
}
