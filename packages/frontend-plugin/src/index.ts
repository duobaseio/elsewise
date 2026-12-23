export {
  type CustomScope,
  DaemonManifestPart,
  DaemonSettings,
  DaemonTarget,
  DEFAULT_DAEMON_SETTINGS,
  type Disposable,
  type FileContent,
  FrontendManifestPart,
  type Json,
  type JsonSerializable,
  Manifest,
  PluginId,
  type PluginInfo,
  ProjectSettings,
  type ReadonlySignal,
  type Scope,
  type SettingUpdate,
  Shell,
  type Signal,
} from '@elsewise/plugin';
export type {
  ActiveKeymap,
  ApplicationCommand,
  BaseCommand,
  Command,
  CommandGroup,
  Commands,
  EditorCommand,
  FileTreeCommand,
  PanelCommand,
  ProjectCommand,
  TerminalCommand,
  WorkspaceCommand,
} from './command';
export { DEFAULT_COMMAND_GROUPS, DEFAULT_COMMANDS, DEFAULT_KEYS } from './command';
export {
  type ContextMenuGroup,
  type ContextMenuItem,
  type ContextMenuSubmenuItem,
  DEFAULT_DOCK_CONTEXT_MENU,
  DEFAULT_EDITOR_CONTEXT_MENU,
  DEFAULT_FILE_TREE_CONTEXT_MENU,
  DEFAULT_PROJECT_CONTEXT_MENU,
  DEFAULT_TERMINAL_CONTEXT_MENU,
  DEFAULT_WORKSPACE_CONTEXT_MENU,
} from './context-menu';
export type { Daemon, DaemonStream, Daemons } from './daemon';
export {
  DEFAULT_DIFF_SOURCES,
  type DiffContent,
  type DiffSource,
  type Diffs,
} from './diff';
export {
  type CustomPanelHandle,
  type CustomPanelProps,
  type CustomPanelSource,
  DEFAULT_PANEL_SOURCES,
  type Dock,
  type Docks,
} from './dock/docks';
export type { Group, Layout, Split } from './dock/layout';
export {
  DEFAULT_PANEL_MENU,
  type PanelMenuGroup,
  type PanelMenuItem,
  type PanelMenuSubmenuItem,
} from './dock/panel-menu';
export type {
  BasePanel,
  CustomPanel,
  FilePanel,
  FileTreePanel,
  Panel,
  TerminalPanel,
} from './dock/panels';
export type { GroupPlacement, Placement, TabPlacement } from './dock/placement';
export {
  DEFAULT_EDITOR_DIFF_MENU,
  DEFAULT_PROJECT_SOURCE_MENU,
  type DropdownMenuGroup,
  type DropdownMenuItem,
  type DropdownMenuSubmenuItem,
} from './dropdown-menu';
export {
  DEFAULT_ACTION_SOURCES,
  DEFAULT_FORMATTERS,
  DEFAULT_HOVER_SECTIONS,
  DEFAULT_NAVIGATION_SOURCES,
  EDITOR_DOCUMENT,
  type Editor,
  type EditorAction,
  type EditorActionSource,
  type EditorCompletion,
  type EditorCompletionIcon,
  type EditorDiagnostic,
  type EditorDiagnosticAction,
  type EditorDocument,
  type EditorDocumentLayout,
  type EditorExtension,
  type EditorFormatter,
  type EditorHoverSource,
  type EditorNavigation,
  type EditorNavigationSource,
} from './editor/editor';
export {
  type EditorLanguages,
  type LanguageServer,
  type LanguageServerTransport,
  workspaceConfiguration,
} from './editor/language';
export {
  DEFAULT_EDITOR_TOOLBAR,
  type EditorToolbarCommandItem,
  type EditorToolbarComponentItem,
  type EditorToolbarItem,
  type EditorToolbarProps,
} from './editor/toolbar';
export type { FileTree, FileTreeEntry, FileTreeSelection } from './file-tree';
export {
  Brightness,
  BundledFileIconTheme,
  BundledKeymap,
  BundledSystemIconTheme,
  BundledTheme,
  CloseActivation,
  CursorStyle,
  DEFAULT_FRONTEND_SETTINGS,
  DEFAULT_LANGUAGES,
  Density,
  DiffLayout,
  EDITOR_FONT_SIZES,
  EditorLanguageSettings,
  FileIconThemeId,
  Font,
  FontSize,
  FrontendSettings,
  INTERFACE_FONT_SIZES,
  KeymapId,
  LineHeight,
  LineSeparator,
  SystemIconThemeId,
  TERMINAL_FONT_SIZES,
  ThemeId,
} from './frontend-settings';
export { FileIcon, FileIcons, FileIconTheme, IconPath, SystemIconTheme } from './icon';
export { Key, Keymap, Keys, PlatformKey } from './keymap';
export type { FileFilter, PickPathsOptions, Platform } from './platform';
export {
  type ActiveTheme,
  type Appearance,
  type Application,
  DEFAULT_ROUTES,
  type Plugin,
} from './plugin';
export type {
  CloneProgress,
  ExistingProject,
  NewProject,
  Project,
  ProjectClone,
  ProjectId,
  Projects,
} from './projects/projects';
export type { RepositoryGroup, RepositoryItem, RepositorySource } from './projects/repositories';
export type {
  ProjectIcon,
  ProjectIconProps,
  ProjectSidebarItem,
  ProjectSidebarItemProps,
  WorkspaceSidebarItem,
  WorkspaceSidebarItemProps,
} from './projects/sidebar';
export { DEFAULT_PROJECT_SOURCES, type ProjectSource } from './projects/sources';
export type {
  ExistingWorkspace,
  NewWorkspace,
  Workspace,
  WorkspaceAggregateStatus,
  WorkspaceId,
  WorkspaceStatus,
  WorkspaceStatusHandle,
  Workspaces,
} from './projects/workspaces';
export type {
  LocalSettingsPanel,
  PluginSettings,
  ProjectSettingsPanel,
  RemoteSettingsPanel,
  Settings,
  SettingsLanguagePreview,
  SettingsPanel,
  SettingsSearchTerm,
} from './settings';
export { computed, type EffectOptions, effect } from './signal';
export type {
  ProgramStatus,
  TerminalExit,
  TerminalOptions,
  TerminalSession,
  TerminalSessionId,
  Terminals,
  TerminalView,
} from './terminal';
export { Color, TextStyle, Theme, ThemeVariant } from './theme';
export { UserProjectSettings } from './user-project-settings';
