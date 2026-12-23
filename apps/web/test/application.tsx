import type { UserTheme } from '@elsewise/bridge';
import type { Platform } from '@elsewise/components/lib/platform';
import type {
  FrontendSettings,
  LocalSettingsPanel,
  ProjectSettingsPanel,
  RemoteSettingsPanel,
} from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { observable } from 'mobx';
import { type ReactNode, useState } from 'react';
import { AppearanceManager } from '@/appearance/appearance-manager';
import { ApplicationManagerContext } from '@/application-context';
import { ApplicationManager } from '@/application-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import type { PanelComponent } from '@/dock/panel-component';
import { EditorManager } from '@/editor/editor-manager';
import { LanguageServers, LanguageServersContext } from '@/editor/lsp/language-servers';
import { FileTreeManager } from '@/fs/file-tree-manager';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { ProjectManager } from '@/projects/project-manager';
import { ProjectSettingsStore } from '@/settings/project-settings-store';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';
import { EMPTY_KEYMAP } from './commands';
import { STUB_COMPONENTS } from './dock-stubs';

/**
 * Returns an application with the built-in commands and an empty keymap, from `parts` and fresh managers for the rest.
 *
 * Its system is light, its settings are `frontend` with the settings `panels`, and its docks have `panelComponents`, or
 * the stubs. A test that
 * seeds `client` or loads `plugins` gives the same ones to {@link Providers}.
 */
export function testApplication(
  parts: Partial<
    Pick<
      ApplicationManager,
      'daemons' | 'diffs' | 'editor' | 'fileTree' | 'projects' | 'router' | 'settings' | 'terminals'
    >
  > & {
    client?: QueryClient;
    plugins?: PluginStore;
    frontend?: FrontendSettings;
    themes?: readonly UserTheme[];
    panels?: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[];
    panelComponents?: readonly PanelComponent[];
  } = {},
  platform?: Platform,
): ApplicationManager {
  const client = parts.client ?? new QueryClient();
  const plugins = parts.plugins ?? new PluginStore();
  const router = parts.router ?? memoryRouter();
  const daemons = parts.daemons ?? new DaemonsManager(client);
  const settings =
    parts.settings ??
    new SettingsManager(
      daemons,
      new ProjectSettingsStore((id) => client.query(daemonQuery(id))),
      parts.panels,
      parts.frontend,
    );
  const projects = parts.projects ?? new ProjectManager(client, daemons, router);
  const diffs = parts.diffs ?? new DiffManager();
  const application = new ApplicationManager(
    router,
    daemons,
    settings,
    new AppearanceManager(
      observable.box<'light' | 'dark'>('light'),
      settings.frontend,
      plugins.plugins,
      observable.box(parts.themes ?? [], { deep: false }),
    ),
    projects,
    diffs,
    parts.editor ?? new EditorManager(diffs),
    parts.terminals ?? new TerminalManager(client, daemons),
    parts.fileTree ?? new FileTreeManager(router, projects.workspaces),
    EMPTY_KEYMAP,
    platform,
  );
  application.docks.addPanelComponents(parts.panelComponents ?? STUB_COMPONENTS);
  return application;
}

/**
 * Returns a router with no pages, on a history of its own.
 */
export function memoryRouter(): AnyRouter {
  return createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
}

/**
 * Gives `children` the `application`, the query `client` and the `plugins`, as the app does.
 */
export function Providers(props: {
  application: ApplicationManager;
  client?: QueryClient;
  plugins?: PluginStore;
  children: ReactNode;
}) {
  const [client] = useState(() => props.client ?? new QueryClient());
  const [plugins] = useState(() => props.plugins ?? new PluginStore());
  const [languageServers] = useState(() => new LanguageServers(props.application.editor));
  return (
    <QueryClientProvider client={client}>
      <PluginStoreContext value={plugins}>
        <ApplicationManagerContext value={props.application}>
          <LanguageServersContext value={languageServers}>{props.children}</LanguageServersContext>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>
  );
}
