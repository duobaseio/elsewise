import type { Scope } from '@elsewise/otherwise';
import type { DaemonSettings, Json } from '@elsewise/plugin';
import type { AnyRouter } from '@tanstack/react-router';
import type { ActiveKeymap, Commands } from './command';
import type { Daemons } from './daemon';
import type { Diffs } from './diff';
import type { Dock, Docks } from './dock/docks';
import type { Panel } from './dock/panels';
import type { Editor } from './editor/editor';
import type { FileTree } from './file-tree';
import type { FrontendSettings } from './frontend-settings';
import type { Platform } from './platform';
import type { Projects } from './projects/projects';
import type { Workspace } from './projects/workspaces';
import type { Settings } from './settings';
import type { Terminals, TerminalView } from './terminal';
import type { ThemeVariant } from './theme';

/**
 * The Elsewise pages' paths.
 *
 * See {@link Application.router}.
 */
export const DEFAULT_ROUTES = {
  /**
   * The page shown without a workspace.
   */
  home: '/',
  /**
   * Returns the path of the workspace with `workspaceId`, in the project with `projectId` on the daemon with
   * `daemonId`.
   */
  workspace: (daemonId: string, projectId: string, workspaceId: string) =>
    `/${encodeURIComponent(daemonId)}/${encodeURIComponent(projectId)}/${encodeURIComponent(workspaceId)}` as const,
  settings: {
    /**
     * The settings page last open, or Appearance otherwise.
     */
    last: '/settings',
    appearance: '/settings/local/appearance',
    keymap: '/settings/local/keymap',
    editor: '/settings/local/editor',
    fileTree: '/settings/local/file-tree',
    terminal: '/settings/local/terminal',
  },
} as const;

/**
 * An Elsewise plugin's frontend half, which modifies the desktop app's interface.
 *
 * ## Creating a frontend plugin
 *
 * To create a frontend plugin, export the following default function from your project's main module:
 * ```ts
 * export default function ({ id }: PluginInfo): Plugin {
 *   let index: Index;
 *   return {
 *     async onEnable(scope, app) {
 *       index = await buildIndex();
 *       app.commands.addGroups(scope, [...]);
 *       app.commands.add(scope, [...]);
 *       app.editor.addContextMenu(scope, [...]);
 *     },
 *     onDisable: () => index.close(),
 *   };
 * }
 * ```
 *
 * ## Event listeners
 *
 * `Plugin` contains event listeners which are called only after {@link onEnable} completes. Events that occur before
 * or during {@link onEnable} are not replayed.
 */
export interface Plugin {
  /**
   * Called when the plugin is enabled. No other listener is called until this method completes.
   *
   * `scope` is disposed when the plugin is disabled. It is recommended to avoid computationally expensive and high
   * latency operations in this function since it may affect start-up time.
   *
   * Throwing an error causes the plugin to be disabled and `scope` to be disposed.
   */
  onEnable?(scope: Scope, app: Application): void | Promise<void>;

  /**
   * Called when the plugin is disabled, before `scope` is disposed. No other listener is called once this method is
   * called.
   *
   * The plugin is not enabled again until this method completes. It is not called if {@link onEnable} threw an error.
   */
  onDisable?(app: Application): void | Promise<void>;

  /**
   * Called with the new brightness when it changes.
   */
  onBrightnessChange?(app: Application, brightness: 'light' | 'dark'): void;

  /**
   * Called with the new theme when it changes.
   */
  onThemeChange?(app: Application, theme: ActiveTheme): void;

  /**
   * Called with the new keymap when it changes.
   */
  onKeymapChange?(app: Application, keymap: ActiveKeymap): void;

  /**
   * Called with the frontend's new settings when they change.
   */
  onFrontendSettingsChange?(app: Application, settings: FrontendSettings): void;

  /**
   * Called with a daemon's id and its new settings when they change.
   */
  onDaemonSettingsChange?(app: Application, id: string, settings: DaemonSettings): void;

  /**
   * Called with the plugin's new frontend settings when they change.
   */
  onPluginFrontendSettingsChange?(app: Application, settings: Json): void;

  // TODO: We lack Daemon streaming RPC support for finding out about workspace opens/closes.

  /**
   * Called with the workspace shown when another is shown, or it changes.
   */
  onWorkspaceChange?(app: Application, workspace: Workspace | null): void;

  /**
   * Called with a terminal when it opens.
   *
   * `scope` is disposed when the terminal closes.
   */
  onTerminalOpen?(scope: Scope, app: Application, view: TerminalView): void;

  /**
   * Called with a terminal when it closes.
   */
  onTerminalClose?(app: Application, view: TerminalView): void;

  /**
   * Called with a terminal when its session changes, e.g. when it is renamed or its shell exits.
   */
  onTerminalChange?(app: Application, view: TerminalView): void;

  /**
   * Called with a dock panel when it opens.
   *
   * It is not called when another workspace is shown.
   */
  onPanelOpen?(app: Application, dock: Dock, panel: Panel): void;

  /**
   * Called with a dock panel when it closes.
   *
   * It is not called when another workspace is shown.
   */
  onPanelClose?(app: Application, dock: Dock, panel: Panel): void;

  /**
   * Called with the dock of the workspace shown when another workspace is shown, or it changes, e.g. when a panel
   * opens, closes or moves, or another becomes active.
   *
   * It is called after `onPanelOpen` and `onPanelClose`.
   */
  onDockChange?(app: Application, dock: Dock | null): void;
}

/**
 * The application.
 */
export interface Application {
  /**
   * The underlying platform that hosts the frontend.
   */
  readonly platform: Platform;

  /**
   * The interface's appearance.
   */
  readonly appearance: Appearance;

  /**
   * The commands.
   */
  readonly commands: Commands;

  /**
   * The router, for opening a page.
   *
   * See {@link DEFAULT_ROUTES}.
   */
  readonly router: AnyRouter;

  /**
   * The settings.
   */
  readonly settings: Settings;

  /**
   * The daemons.
   */
  readonly daemons: Daemons;

  /**
   * The projects.
   */
  readonly projects: Projects;

  /**
   * The sources that files can be diffed against.
   */
  readonly diffs: Diffs;

  /**
   * The code editor.
   */
  readonly editor: Editor;

  /**
   * The terminals.
   */
  readonly terminals: Terminals;

  /**
   * The file tree.
   */
  readonly fileTree: FileTree;

  /**
   * The docks.
   */
  readonly docks: Docks;
}

/**
 * The interface's appearance.
 */
export interface Appearance {
  /**
   * The application's brightness.
   */
  readonly brightness: 'light' | 'dark';

  /**
   * The colors of the interface, editor and terminal.
   */
  readonly theme: ActiveTheme;
}

/**
 * The colors of the interface, editor and terminal, each under its selected theme and the brightness.
 */
export interface ActiveTheme {
  /**
   * The interface's colors.
   */
  readonly interface: Readonly<Required<ThemeVariant['interface']>>;

  /**
   * The editor's colors and syntax highlighting.
   */
  readonly editor: Readonly<Required<ThemeVariant['editor']>>;

  /**
   * The terminal's colors.
   */
  readonly terminal: Readonly<Required<ThemeVariant['terminal']>>;
}
