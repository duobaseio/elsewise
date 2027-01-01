import { APPLICATION_SCOPE } from '@elsewise/core';
import type { FrontendSettings } from '@elsewise/frontend-plugin';
import { ValueNotifier } from '@elsewise/otherwise';
import { type QueryClient, QueryObserver } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { AppearanceManager, systemBrightness } from '@/appearance/appearance-manager';
import { ApplicationManager } from '@/application-manager';
import { loadedKeymaps, resolveKeymap } from '@/command/keymap/keymap';
import { DaemonsManager } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import { DEFAULT_PANEL_COMPONENTS } from '@/dock/panel-component';
import { EditorManager } from '@/editor/editor-manager';
import { FileTreeManager } from '@/fs/file-tree-manager';
import { gitDiffSources } from '@/git/diff-sources';
import type { PluginStore } from '@/plugins/plugin-store';
import { ProjectManager } from '@/projects/project-manager';
import type { WorkspaceStateStore } from '@/projects/workspace-state-store';
import { DEFAULT_PANELS, DEFAULT_PROJECT_PANELS } from '@/settings/default-panels';
import { frontendSettingsQuery } from '@/settings/settings';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';

// TODO: Review this at the end.

/**
 * Returns the application with its managers, built-in panels and diff sources.
 */
export function createApplication(
  client: QueryClient,
  router: AnyRouter,
  plugins: PluginStore,
  workspaces: WorkspaceStateStore,
  frontend: FrontendSettings,
  userThemes: ConstructorParameters<typeof AppearanceManager>[3],
  userSystemIconThemes: ConstructorParameters<typeof AppearanceManager>[4],
  userFileIconThemes: ConstructorParameters<typeof AppearanceManager>[5],
  userKeymaps: Parameters<typeof loadedKeymaps>[0],
): ApplicationManager {
  // TODO: Pass the settings manager's frontend settings once it holds them as a value.
  const frontendSettings = new ValueNotifier(frontend);
  const daemons = new DaemonsManager(client);
  const projects = new ProjectManager(client, daemons, router, workspaces);
  const diffs = new DiffManager();
  const settings = new SettingsManager(
    daemons,
    [...Object.values(DEFAULT_PANELS), ...Object.values(DEFAULT_PROJECT_PANELS)],
    frontend,
  );
  const application = new ApplicationManager(
    new AppearanceManager(
      systemBrightness(),
      frontendSettings,
      plugins.plugins,
      userThemes,
      userSystemIconThemes,
      userFileIconThemes,
    ),
    router,
    settings,
    daemons,
    projects,
    diffs,
    new EditorManager(diffs),
    new TerminalManager(client, daemons),
    new FileTreeManager(router, projects.workspaces),
    resolveKeymap(loadedKeymaps(userKeymaps, plugins.plugins.peek()), frontend.keymap).keymap,
  );
  application.docks.addPanelComponents(DEFAULT_PANEL_COMPONENTS);
  application.diffs.addSources(APPLICATION_SCOPE, gitDiffSources(daemons));

  // TODO: Remove once the settings manager holds the frontend settings instead of the query.
  new QueryObserver(client, frontendSettingsQuery).subscribe(({ data }) => {
    if (data !== undefined) {
      frontendSettings.set(data);
      settings.frontend = data;
    }
  });

  return application;
}
