import type { Platform } from '@elsewise/components/lib/platform';
import type { Application, Keymap } from '@elsewise/frontend-plugin';
import type { AnyRouter } from '@tanstack/react-router';
import { createContext, useContext } from 'react';
import type { AppearanceManager } from '@/appearance/appearance-manager';
import { CommandManager } from '@/command/command-manager';
import type { DaemonsManager } from '@/daemon/daemons-manager';
import type { DiffManager } from '@/diff/diff-manager';
import { DocksManager } from '@/dock/docks-manager';
import type { EditorManager } from '@/editor/editor-manager';
import { FileHandleStore } from '@/fs/file-handle-store';
import type { FileTreeManager } from '@/fs/file-tree-manager';
import { GitStatusStore } from '@/git/git-status-store';
import { PlatformManager } from '@/platform-manager';
import type { ProjectManager } from '@/projects/project-manager';
import { SidebarStore } from '@/projects/sidebar-store';
import type { SettingsManager } from '@/settings/settings-manager';
import type { TerminalManager } from '@/terminal/terminal-manager';

/**
 * The application, which owns its parts and creates its commands.
 */
export class ApplicationManager implements Application {
  readonly platform = new PlatformManager();
  readonly commands: CommandManager;
  readonly sidebar = new SidebarStore();
  readonly files = new FileHandleStore();
  readonly git = new GitStatusStore();
  readonly docks: DocksManager;
  readonly appearance: AppearanceManager;
  readonly router: AnyRouter;
  readonly settings: SettingsManager;
  readonly daemons: DaemonsManager;
  readonly projects: ProjectManager;
  readonly diffs: DiffManager;
  readonly editor: EditorManager;
  readonly terminals: TerminalManager;
  readonly fileTree: FileTreeManager;

  constructor(
    appearance: AppearanceManager,
    router: AnyRouter,
    settings: SettingsManager,
    daemons: DaemonsManager,
    projects: ProjectManager,
    diffs: DiffManager,
    editor: EditorManager,
    terminals: TerminalManager,
    fileTree: FileTreeManager,
    selected: Keymap,
    platform?: Platform,
  ) {
    this.appearance = appearance;
    this.router = router;
    this.settings = settings;
    this.daemons = daemons;
    this.projects = projects;
    this.diffs = diffs;
    this.editor = editor;
    this.terminals = terminals;
    this.fileTree = fileTree;
    this.docks = new DocksManager(this);
    this.commands = new CommandManager(this, selected, platform);
  }
}

export const ApplicationManagerContext = createContext<ApplicationManager | null>(null);

export function useApplicationManager(): ApplicationManager {
  const application = useContext(ApplicationManagerContext);
  if (application === null) {
    throw new Error('Missing ApplicationManagerContext');
  }

  return application;
}
