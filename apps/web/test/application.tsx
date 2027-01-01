import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AnyRouter, RouterProvider } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { userFileIconThemes, userSystemIconThemes, userThemes } from '@/appearance/appearance-manager';
import { createApplication } from '@/application';
import { type ApplicationManager, ApplicationManagerContext } from '@/application-manager';
import { userKeymapsQuery } from '@/command/keymap/keymap';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { type ProjectSettingsStore, ProjectSettingsStoreContext } from '@/settings/project-settings-store';

// Returns the application with the settings `frontend`, and `router`'s routes inside it and the providers `main.tsx`
// gives them.
export async function app(
  client: QueryClient,
  router: AnyRouter,
  frontend: FrontendSettings = DEFAULT_FRONTEND_SETTINGS,
  plugins = new PluginStore(),
  projectSettings: ProjectSettingsStore | null = null,
): Promise<{ application: ApplicationManager; routes: ReactNode }> {
  const workspaces = new WorkspaceStateStore(undefined);
  const themes = userThemes(APPLICATION_SCOPE);
  const systemIconThemes = userSystemIconThemes(APPLICATION_SCOPE);
  const fileIconThemes = userFileIconThemes(APPLICATION_SCOPE);
  const [keymaps] = await Promise.all([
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

  const routes = (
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
  return { application, routes };
}
