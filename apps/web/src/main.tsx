import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_ROUTES } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';
import { userThemes } from '@/appearance/appearance-manager';
import { userFileIconThemesQuery } from '@/appearance/file-icons';
import { userSystemIconThemesQuery } from '@/appearance/system-icons';
import { createApplication } from '@/application';
import { ApplicationManagerContext } from '@/application-manager';
import { userKeymapsQuery } from '@/command/keymap/keymap';
import { daemonQuery } from '@/daemon/daemons-manager';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { projectLayoutQuery } from '@/projects/layout';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { type FileRouteTypes, routeTree } from '@/routeTree.gen';
import { ProjectSettingsStore, ProjectSettingsStoreContext } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';

// A route's params become `${string}`, so a path function's return type matches its route.
type Pattern<T extends string> = T extends `${infer Head}$${string}/${infer Tail}`
  ? `${Head}${string}/${Pattern<Tail>}`
  : T extends `${infer Head}$${string}`
    ? `${Head}${string}`
    : T;
type Routes = {
  readonly [key: string]: Routes | FileRouteTypes['to'] | ((...args: string[]) => Pattern<FileRouteTypes['to']>);
};
void (DEFAULT_ROUTES satisfies Routes);

const queryClient = new QueryClient();
const plugins = new PluginStore();
const workspaces = new WorkspaceStateStore(window.bridge?.workspaces);
const projectSettings = new ProjectSettingsStore((id) => queryClient.query(daemonQuery(id)));
const themes = userThemes(APPLICATION_SCOPE);

// TODO: Disable the plugins and save the workspaces on reloads from the menu or DevTools
import.meta.hot?.on('vite:beforeFullReload', () => Promise.all([plugins.dispose(), workspaces.flush()]));
window.bridge?.window?.onClose(async () => {
  await Promise.all([plugins.dispose(), workspaces.flush()]);
});

window.bridge?.settings?.onChange((changed) => {
  switch (changed) {
    case 'themes':
      themes.retry();
      break;
    case 'keymaps':
      void queryClient.refetchQueries(userKeymapsQuery);
      break;
    case 'system-icon-themes':
      void queryClient.refetchQueries(userSystemIconThemesQuery);
      break;
    case 'file-icon-themes':
      void queryClient.refetchQueries(userFileIconThemesQuery);
      break;
  }
});

// Plugins, settings, the user's themes, keymaps and icon themes, and the project layout are awaited here so the first
// render has them and never shows a fallback.
const [frontend, userKeymaps] = await Promise.all([
  queryClient.query(frontendSettingsQuery),
  queryClient.query(userKeymapsQuery),
  plugins.loadAll(),
  themes.peekPromise(),
  queryClient.query(userSystemIconThemesQuery),
  queryClient.query(userFileIconThemesQuery),
  queryClient.query(projectLayoutQuery),
]);

const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const application = createApplication(queryClient, router, plugins, workspaces, frontend, themes, userKeymaps);
const languageServers = new LanguageServers(application.editor);

const root = document.getElementById('app');
if (root && !root.innerHTML) {
  createRoot(root).render(
    <QueryClientProvider client={queryClient}>
      <PluginStoreContext value={plugins}>
        <WorkspaceStateStoreContext value={workspaces}>
          <ProjectSettingsStoreContext value={projectSettings}>
            <ApplicationManagerContext value={application}>
              <LanguageServersContext value={languageServers}>
                <RouterProvider router={router} />
              </LanguageServersContext>
            </ApplicationManagerContext>
          </ProjectSettingsStoreContext>
        </WorkspaceStateStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
}
