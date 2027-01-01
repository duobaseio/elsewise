import type { Extension } from '@codemirror/state';
import type { Platform } from '@elsewise/components/lib/platform';
import { APPLICATION_SCOPE } from '@elsewise/core';
import type { FrontendSettings, Keymap } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { AppearanceManager } from '@/appearance/appearance-manager';
import { ApplicationManager } from '@/application-manager';
import type { CommandManager } from '@/command/command-manager';
import { editorKeymap } from '@/command/keymap/keymap';
import { DaemonsManager } from '@/daemon/daemons-manager';
import { DiffManager } from '@/diff/diff-manager';
import type { PanelComponent } from '@/dock/panel-component';
import { COMMANDS, EditorManager } from '@/editor/editor-manager';
import { FileTreeManager } from '@/fs/file-tree-manager';
import { ProjectManager } from '@/projects/project-manager';
import { SettingsManager } from '@/settings/settings-manager';
import { TerminalManager } from '@/terminal/terminal-manager';
import { appearanceManager } from './appearance';
import { STUB_COMPONENTS } from './dock-stubs';

// A keymap without entries, so every command keeps its default keys.
export const EMPTY_KEYMAP: Keymap = { name: 'Empty', keys: {} };

// An application with the built-in commands and an empty keymap, from `parts` and fresh managers for the rest. Its
// settings are `frontend`, its appearance follows them unless it is a manager, and its docks have `panelComponents`, or
// the stubs.
export function builtInApplication(
  parts: Partial<
    Pick<
      ApplicationManager,
      'daemons' | 'diffs' | 'editor' | 'fileTree' | 'projects' | 'router' | 'settings' | 'terminals'
    >
  > & {
    appearance?: AppearanceManager | Omit<Parameters<typeof appearanceManager>[0], 'frontend'>;
    frontend?: FrontendSettings;
    panelComponents?: readonly PanelComponent[];
  } = {},
  platform?: Platform,
): ApplicationManager {
  const router = parts.router ?? memoryRouter();
  const client = new QueryClient();
  const daemons = parts.daemons ?? new DaemonsManager(client);
  const settings = parts.settings ?? new SettingsManager(APPLICATION_SCOPE, daemons, [], parts.frontend);
  const projects = parts.projects ?? new ProjectManager(client, daemons, router, settings);
  const terminals = parts.terminals ?? new TerminalManager(client, daemons, settings);
  const diffs = parts.diffs ?? new DiffManager();
  const application = new ApplicationManager(
    parts.appearance instanceof AppearanceManager
      ? parts.appearance
      : appearanceManager({ ...parts.appearance, frontend: settings.frontend }),
    router,
    settings,
    daemons,
    projects,
    diffs,
    parts.editor ?? new EditorManager(diffs),
    terminals,
    parts.fileTree ?? new FileTreeManager(router, projects.workspaces),
    EMPTY_KEYMAP,
    platform,
  );
  application.docks.addPanelComponents(parts.panelComponents ?? STUB_COMPONENTS);
  return application;
}

export function builtInCommands(parts: Parameters<typeof builtInApplication>[0] = {}): CommandManager {
  return builtInApplication(parts).commands;
}

// A router with no pages, on a history of its own.
export function memoryRouter(): AnyRouter {
  return createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
}

export function commandsExtension(commands = builtInCommands()): Extension {
  return [editorKeymap(commands, commands.keymap.keys.editor), COMMANDS.of(commands)];
}
