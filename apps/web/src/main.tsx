import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_ROUTES } from '@elsewise/frontend-plugin';
import { ValueNotifier } from '@elsewise/otherwise';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';
import { AppearanceManager, systemBrightness, userThemes } from '@/appearance/appearance-manager';
import { userFileIconThemesQuery } from '@/appearance/file-icons';
import { userSystemIconThemesQuery } from '@/appearance/system-icons';
import { ApplicationManagerContext } from '@/application-context';
import { ApplicationManager } from '@/application-manager';
import { loadedKeymaps, resolveKeymap, userKeymapsQuery } from '@/command/keymap/keymap';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import { DEFAULT_PANEL_COMPONENTS } from '@/dock/panel-component';
import { EditorManager } from '@/editor/editor-manager';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { FileTreeManager } from '@/fs/file-tree-manager';
import { gitDiffSources } from '@/git/diff-sources';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { projectLayoutQuery } from '@/projects/layout';
import { ProjectManager } from '@/projects/project-manager';
import { WorkspaceStateStore, WorkspaceStateStoreContext } from '@/projects/workspace-state-store';
import { type FileRouteTypes, routeTree } from '@/routeTree.gen';
import { DEFAULT_PANELS, DEFAULT_PROJECT_PANELS } from '@/settings/default-panels';
import { ProjectSettingsStore, ProjectSettingsStoreContext } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';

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

// TODO: Pass the settings manager's frontend settings once it holds them as a value.
const frontendSettings = new ValueNotifier(frontend);
const daemons = new DaemonsManager(queryClient);
const projects = new ProjectManager(queryClient, daemons, router, workspaces);
const diffs = new DiffManager();
const settings = new SettingsManager(
  daemons,
  [...Object.values(DEFAULT_PANELS), ...Object.values(DEFAULT_PROJECT_PANELS)],
  frontend,
);
const application = new ApplicationManager(
  new AppearanceManager(systemBrightness(), frontendSettings, plugins.plugins, themes),
  router,
  settings,
  daemons,
  projects,
  diffs,
  new EditorManager(diffs),
  new TerminalManager(queryClient, daemons),
  new FileTreeManager(router, projects.workspaces),
  resolveKeymap(loadedKeymaps(userKeymaps, plugins.plugins.peek()), frontend.keymap).keymap,
);
application.docks.addPanelComponents(DEFAULT_PANEL_COMPONENTS);
application.diffs.addSources(APPLICATION_SCOPE, gitDiffSources(daemons));
const languageServers = new LanguageServers(application.editor);

// TODO: Remove once the settings manager holds the frontend settings instead of the query.
new QueryObserver(queryClient, frontendSettingsQuery).subscribe(({ data }) => {
  if (data !== undefined) {
    frontendSettings.set(data);
    settings.frontend = data;
  }
});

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
