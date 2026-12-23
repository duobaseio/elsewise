import { APPLICATION_SCOPE } from '@elsewise/core';
import { computed, DEFAULT_FRONTEND_SETTINGS, DEFAULT_ROUTES, effect } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { configure } from 'mobx';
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
import { WorkspaceStateStore } from '@/projects/workspace-state-store';
import { type FileRouteTypes, routeTree } from '@/routeTree.gen';
import { DEFAULT_PANELS, DEFAULT_PROJECT_PANELS } from '@/settings/default-panels';
import { ProjectSettingsStore, ProjectSettingsStoreContext } from '@/settings/project-settings-store';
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

// A plugin's own copy of MobX shares its state with ours unless isolated, and would react to our signals without a
// scope.
configure({ enforceActions: 'never', isolateGlobalState: true });

const queryClient = new QueryClient();
const plugins = new PluginStore();
const workspaces = new WorkspaceStateStore(window.bridge?.workspaces);
const projectSettings = new ProjectSettingsStore((id) => queryClient.query(daemonQuery(id)));

// TODO: Disable the plugins and save the workspaces on reloads from the menu or DevTools
import.meta.hot?.on('vite:beforeFullReload', () => Promise.all([plugins.dispose(), workspaces.flush()]));
window.bridge?.window?.onClose(async () => {
  await Promise.all([plugins.dispose(), workspaces.flush()]);
});

// Plugins, settings, the user's themes, keymaps and icon themes, and the project layout are awaited here so the first
// render has them and never shows a fallback.
const [frontend = DEFAULT_FRONTEND_SETTINGS, themes, userKeymaps] = await Promise.all([
  window.bridge?.settings?.frontend(),
  userThemes(),
  queryClient.query(userKeymapsQuery),
  queryClient.query(userSystemIconThemesQuery),
  queryClient.query(userFileIconThemesQuery),
  queryClient.query(projectLayoutQuery),
  plugins.loadAll(),
]);

const router = createRouter({ routeTree });

const daemons = new DaemonsManager(queryClient);
const projects = new ProjectManager(queryClient, daemons, router, workspaces);
const diffs = new DiffManager();
const settings = new SettingsManager(
  daemons,
  [...Object.values(DEFAULT_PANELS), ...Object.values(DEFAULT_PROJECT_PANELS)],
  frontend,
);
const appearance = new AppearanceManager(systemBrightness(), settings.frontend, plugins.plugins, themes);
const application = new ApplicationManager(
  appearance,
  router,
  settings,
  daemons,
  projects,
  diffs,
  new EditorManager(diffs),
  new TerminalManager(queryClient, daemons),
  new FileTreeManager(router, projects.workspaces),
  // TODO: Give CommandManager the user's keymaps and the plugins once it derives the selected keymap.
  resolveKeymap(loadedKeymaps(userKeymaps, plugins.plugins.get()), frontend.keymap).keymap,
);
application.docks.addPanelComponents(DEFAULT_PANEL_COMPONENTS);
application.diffs.addSources(APPLICATION_SCOPE, gitDiffSources(daemons));
const languageServers = new LanguageServers(application.editor);

window.bridge?.settings?.onChange((changed) => {
  switch (changed) {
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

// Uses the setting instead of the brightness to avoid a circular dependency.
const brightnessSetting = computed(() => settings.frontend.get().appearance.brightness);
effect(
  APPLICATION_SCOPE,
  () => {
    window.bridge?.window?.setBrightness(brightnessSetting.get());
  },
  { name: 'window brightness' },
);

// Created before the plugins are enabled, so that their effects find the page already in the new theme.
effect(
  APPLICATION_SCOPE,
  () => {
    const root = document.documentElement;
    root.dataset.brightness = appearance.brightness.get();
    for (const [name, color] of Object.entries(appearance.theme.get().interface)) {
      root.style.setProperty(`--${name}`, color);
    }
    window.bridge?.window?.setBackground(getComputedStyle(document.body).backgroundColor);
  },
  { name: 'page theme' },
);

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const root = document.getElementById('app');
if (root && !root.innerHTML) {
  createRoot(root).render(
    <QueryClientProvider client={queryClient}>
      <PluginStoreContext value={plugins}>
        <ProjectSettingsStoreContext value={projectSettings}>
          <ApplicationManagerContext value={application}>
            <LanguageServersContext value={languageServers}>
              <RouterProvider router={router} />
            </LanguageServersContext>
          </ApplicationManagerContext>
        </ProjectSettingsStoreContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
}
