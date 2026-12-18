import { type DeepReadonly, defined, PluginId } from '@elsewise/plugin';
import * as z from 'zod';

export type FrontendSettings = DeepReadonly<z.infer<typeof FrontendSettings>>;
export type Brightness = z.infer<typeof Brightness>;
export type Density = z.infer<typeof Density>;
export type ThemeId = DeepReadonly<z.infer<typeof ThemeId>>;
export type BundledTheme = z.infer<typeof BundledTheme>;
export type SystemIconThemeId = DeepReadonly<z.infer<typeof SystemIconThemeId>>;
export type BundledSystemIconTheme = z.infer<typeof BundledSystemIconTheme>;
export type FileIconThemeId = DeepReadonly<z.infer<typeof FileIconThemeId>>;
export type BundledFileIconTheme = z.infer<typeof BundledFileIconTheme>;
export type Font = DeepReadonly<z.infer<typeof Font>>;
export type FontSize = z.infer<typeof FontSize>;
export type LineHeight = z.infer<typeof LineHeight>;
export type EditorLanguageSettings = DeepReadonly<z.infer<typeof EditorLanguageSettings>>;
export type LineSeparator = z.infer<typeof LineSeparator>;
export type CloseActivation = z.infer<typeof CloseActivation>;
export type DiffLayout = z.infer<typeof DiffLayout>;
export type CursorStyle = z.infer<typeof CursorStyle>;
export type KeymapId = DeepReadonly<z.infer<typeof KeymapId>>;
export type BundledKeymap = z.infer<typeof BundledKeymap>;

/**
 * The allowed baseline font sizes for the interface.
 */
export const INTERFACE_FONT_SIZES = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] as const;

/**
 * The allowed baseline font sizes for the editor.
 */
export const EDITOR_FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] as const;

/**
 * The allowed baseline font sizes for the terminal.
 */
export const TERMINAL_FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] as const;

/**
 * The CodeMirror names of the default languages.
 */
export const DEFAULT_LANGUAGES = [
  'C',
  'C#',
  'C++',
  'CSS',
  'Dart',
  'Go',
  'HTML',
  'Java',
  'JavaScript',
  'JSON',
  'Kotlin',
  'Markdown',
  'Objective-C',
  'PHP',
  'ProtoBuf',
  'Python',
  'Ruby',
  'Rust',
  'SQL',
  'Swift',
  'TOML',
  'TypeScript',
  'XML',
  'YAML',
] as const;

/**
 * The frontend's settings.
 *
 * A missing or invalid value is replaced with its default while unknown keys are dropped.
 */
export const FrontendSettings = z.lazy(() =>
  z.object({
    appearance: z.preprocess(
      (section) => section ?? {},
      z.object({
        brightness: Brightness.catch('system'),
        /**
         * The interface's theme.
         */
        theme: ThemeId.catch({ source: 'elsewise', id: 'elsewise' }),
        /**
         * The system icons' theme.
         */
        systemIconTheme: SystemIconThemeId.catch({ source: 'elsewise', id: 'elsewise' }),
        /**
         * The file icons' theme.
         */
        fileIconTheme: FileIconThemeId.catch({ source: 'elsewise', id: 'elsewise' }),
        /**
         * The amount of space UI elements occupy.
         */
        density: Density.catch('comfortable'),
        font: font(13, 1.54, INTERFACE_FONT_SIZES),
        /**
         * The display font's family, or `null` for the default.
         */
        displayFont: Font.shape.family.catch(null),
        /**
         * The milliseconds to wait before a label tooltip appears.
         */
        labelTooltipDelay: z.int().min(1).max(10000).catch(300),
        /**
         * The milliseconds to wait before a description tooltip appears.
         */
        descriptionTooltipDelay: z.int().min(1).max(10000).catch(1000),
      }),
    ),
    /**
     * The current keymap.
     */
    keymap: KeymapId.catch({ source: 'elsewise', id: 'elsewise' }),
    workspace: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * The default branch prefix for new workspaces.
         */
        defaultBranchPrefix: z.string().catch('elsewise/'),
        /**
         * The tab shown after closing the current tab.
         */
        closeActivation: CloseActivation.catch('left'),
        /**
         * Whether a tab shows a tooltip when hovered.
         */
        tabTooltips: z.boolean().catch(true),
        /**
         * Whether to prefix file tabs that share a name with their folders.
         */
        uniqueTabNames: z.boolean().catch(true),
        /**
         * Whether a file tab with unsaved changes has a badge.
         */
        unsavedBadges: z.boolean().catch(false),
      }),
    ),
    editor: z.preprocess(
      (section) => section ?? {},
      z.object({
        tabSize: EditorLanguageSettings.shape.tabSize.catch(4),
        indentUnit: EditorLanguageSettings.shape.indentUnit.catch('  '),
        lineSeparator: EditorLanguageSettings.shape.lineSeparator.catch(null),
        visualGuides: EditorLanguageSettings.shape.visualGuides.catch([120]),
        /**
         * The editor's theme, or `null` to follow the interface's.
         */
        theme: ThemeId.nullable().catch(null),
        font: font(13, 1.54, EDITOR_FONT_SIZES),
        lineNumbers: z.boolean().catch(true),
        /**
         * The pixels added to the font size for the line numbers in the code gutter.
         */
        lineNumberFontDelta: z.int().min(-4).max(4).catch(-1),
        lineWrapping: z.boolean().catch(false),
        /**
         * Whether completions show the selected item's documentation beside the list.
         */
        completionDocumentation: z.boolean().catch(true),
        /**
         * Whether the hover prefers to appear above the code instead of below it.
         */
        hoverAbove: z.boolean().catch(false),
        /**
         * The milliseconds to wait before the hover appears.
         */
        hoverDelay: z.int().min(1).max(10000).catch(300),
        /**
         * Whether resting the caret on a symbol highlights its usages in the file.
         */
        highlightUsages: z.boolean().catch(true),
        /**
         * Whether to show markers over the scrollbar.
         */
        scrollbarMarkers: z.boolean().catch(true),
        /**
         * The default layout when viewing a diff.
         */
        diffLayout: DiffLayout.catch('split'),
        /**
         * Overrides by language, keyed by CodeMirror's name for it, e.g. `TypeScript`.
         *
         * An override keeps the leaves it got right and drops the rest, rather than falling back to a default.
         */
        languages: z
          .record(
            z.string(),
            z
              .object({
                tabSize: EditorLanguageSettings.shape.tabSize.optional().catch(undefined),
                indentUnit: EditorLanguageSettings.shape.indentUnit.optional().catch(undefined),
                lineSeparator: EditorLanguageSettings.shape.lineSeparator.optional().catch(undefined),
                visualGuides: EditorLanguageSettings.shape.visualGuides.optional().catch(undefined),
              })
              .transform(defined)
              .catch({}),
          )
          .catch(Object.fromEntries(DEFAULT_LANGUAGES.map((language) => [language, {}]))),
      }),
    ),
    fileTree: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * Whether the file tree shows a git status's letter, e.g. `M`.
         */
        gitStatusBadges: z.boolean().catch(false),
        /**
         * Whether the file tree draws a vertical line for each folder level.
         */
        indentGuides: z.boolean().catch(true),
        /**
         * Whether to show the path of a file or folder when hovered.
         */
        pathTooltips: z.boolean().catch(false),
        /**
         * The globs of the entries the file tree hides, matched against their paths relative to the workspace:
         * * A glob without a leading or inner `/`, e.g. `*.pyc` or `out/`, matches at any depth.
         * * A glob with a leading or inner `/`, e.g. `/README.md` or `src/gen`, matches from the workspace.
         * * A glob ending in `/` matches folders only.
         * * A leading `!` is part of the name.
         */
        hidden: z
          .array(z.string().min(1))
          .transform((globs) => [...new Set(globs)])
          .catch(['.git', '.svn', '.hg', '.DS_Store', 'Thumbs.db']),
      }),
    ),
    terminal: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * The terminal's theme, or `null` to follow the interface's.
         */
        theme: ThemeId.nullable().catch(null),
        font: font(12, 1.0625, TERMINAL_FONT_SIZES),
        cursorStyle: CursorStyle.catch('block'),
        cursorBlink: z.boolean().catch(true),
        /**
         * Whether to display a confirmation dialog before closing the terminal. Defaults to false.
         */
        closeConfirmation: z.boolean().catch(false),
        copyOnSelect: z.boolean().catch(false),
        /**
         * Whether Option-click selects text on macOS while a program tracks the mouse, e.g. tmux, instead of sending
         * the click to it.
         */
        macOptionClickForcesSelection: z.boolean().catch(false),
        /**
         * Whether Option represents Meta on macOS instead of typing special characters.
         */
        macOptionIsMeta: z.boolean().catch(false),
      }),
    ),
    devTools: z.preprocess(
      (section) => section ?? {},
      z.object({
        /**
         * Whether to show the floating dev tools menu.
         */
        menu: z.boolean().catch(false),
      }),
    ),
  }),
);

/**
 * A theme and where it comes from:
 *
 * - `elsewise`: bundled with Elsewise.
 * - `user`: created by the user, e.g. by changing a bundled or plugin theme.
 * - `plugin`: provided by the plugin whose id is `plugin`.
 */
export const ThemeId = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('elsewise'), id: z.lazy(() => BundledTheme) }),
  z.strictObject({ source: z.literal('user'), id: z.string().min(1) }),
  z.strictObject({ source: z.literal('plugin'), plugin: PluginId, id: z.string().min(1) }),
]);

/**
 * Elsewise's bundled themes.
 */
export const BundledTheme = z.enum([
  'catppuccin-frappe',
  'catppuccin-latte',
  'catppuccin-macchiato',
  'catppuccin-mocha',
  'dracula',
  'elsewise',
  'solarized',
  'tokyo-night',
]);

/**
 * A system icon theme and where it comes from:
 *
 * - `elsewise`: bundled with Elsewise.
 * - `user`: created by the user.
 * - `plugin`: provided by the plugin whose id is `plugin`.
 */
export const SystemIconThemeId = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('elsewise'), id: z.lazy(() => BundledSystemIconTheme) }),
  z.strictObject({ source: z.literal('user'), id: z.string().min(1) }),
  z.strictObject({ source: z.literal('plugin'), plugin: PluginId, id: z.string().min(1) }),
]);

/**
 * Elsewise's bundled system icon themes.
 */
export const BundledSystemIconTheme = z.enum(['elsewise']);

/**
 * A file icon theme and where it comes from:
 *
 * - `elsewise`: bundled with Elsewise.
 * - `user`: created by the user.
 * - `plugin`: provided by the plugin whose id is `plugin`.
 */
export const FileIconThemeId = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('elsewise'), id: z.lazy(() => BundledFileIconTheme) }),
  z.strictObject({ source: z.literal('user'), id: z.string().min(1) }),
  z.strictObject({ source: z.literal('plugin'), plugin: PluginId, id: z.string().min(1) }),
]);

/**
 * Elsewise's bundled file icon themes.
 */
export const BundledFileIconTheme = z.enum(['elsewise']);

export const Brightness = z.enum(['light', 'dark', 'system']);

export const Density = z.enum(['comfortable', 'compact']);

export const FontSize = z.literal([...INTERFACE_FONT_SIZES, ...EDITOR_FONT_SIZES, ...TERMINAL_FONT_SIZES]);

/**
 * A multiple of the font size in the interface and editor, and of the font height in the terminal.
 */
export const LineHeight = z.number().min(1).max(2.5);

export const Font = z.object({
  /**
   * A font family, or `null` for the default.
   */
  family: z.string().min(1).nullable(),
  size: FontSize,
  lineHeight: LineHeight,
  ligatures: z.boolean(),
});

function font(size: FontSize, lineHeight: LineHeight, sizes: readonly FontSize[]) {
  const font = z.object({
    family: Font.shape.family.catch(null),
    size: FontSize.refine((value) => sizes.includes(value)).catch(size),
    lineHeight: LineHeight.catch(lineHeight),
    ligatures: Font.shape.ligatures.catch(true),
  });
  return font.catch(() => font.parse({}));
}

export const LineSeparator = z.enum(['\n', '\r\n']);

export const EditorLanguageSettings = z.object({
  tabSize: z.int().min(1),
  /**
   * The whitespace inserted per indent level, e.g. two spaces or `\t`.
   */
  indentUnit: z.string().regex(/^(?: +|\t)$/),
  /**
   * The line separator for saved files, or `null` to keep each file's own.
   */
  lineSeparator: LineSeparator.nullable(),
  /**
   * The columns to draw a vertical guide at, e.g. `[80, 120]`.
   */
  visualGuides: z.array(z.int().min(1).max(500)),
});

/**
 * The tab shown after closing the current tab:
 *
 * - `left`: the tab on its left, or on its right if it is the first.
 * - `right`: the tab on its right, or on its left if it is the last.
 * - `recent`: the tab that was shown before it.
 */
export const CloseActivation = z.enum(['left', 'right', 'recent']);

export const DiffLayout = z.enum(['unified', 'split']);

export const CursorStyle = z.enum(['block', 'underline', 'bar']);

/**
 * A keymap and where it comes from:
 *
 * - `elsewise`: bundled with Elsewise.
 * - `user`: created by the user, e.g. by changing a bundled or plugin keymap.
 * - `plugin`: provided by the plugin whose id is `plugin`.
 */
export const KeymapId = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('elsewise'), id: z.lazy(() => BundledKeymap) }),
  z.strictObject({ source: z.literal('user'), id: z.string().min(1) }),
  z.strictObject({ source: z.literal('plugin'), plugin: PluginId, id: z.string().min(1) }),
]);

/**
 * Elsewise's bundled keymaps.
 */
export const BundledKeymap = z.enum(['elsewise']);

/**
 * The settings a missing or invalid value is replaced with.
 */
export const DEFAULT_FRONTEND_SETTINGS: FrontendSettings = FrontendSettings.parse({});
