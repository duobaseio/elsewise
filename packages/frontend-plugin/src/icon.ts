import * as z from 'zod';

export type SystemIconTheme = z.infer<typeof SystemIconTheme>;
export type FileIconTheme = z.infer<typeof FileIconTheme>;
export type FileIcons = z.infer<typeof FileIcons>;
export type FileIcon = z.infer<typeof FileIcon>;
export type IconPath = z.infer<typeof IconPath>;

/**
 * An SVG file's path, relative to the folder of the JSON file which declares it.
 *
 * The file must be inside the JSON file's folder.
 */
export const IconPath = z
  .string()
  .regex(/\.svg$/i, { error: 'An icon must be an SVG file' })
  .refine((path) => !/^\/|[:\\]|%(?:2e|2f|5c|25)/i.test(path) && !path.split('/').includes('..'), {
    error: "An icon must be a relative path inside its JSON file's folder",
  });

/**
 * A file icon.
 */
export const FileIcon = z.union([IconPath, z.strictObject({ light: IconPath, dark: IconPath })]);

/**
 * A theme for the interface's icons, e.g. the back button's icon.
 */
export const SystemIconTheme = z.object({
  /**
   * The theme's display name. Cannot be blank.
   */
  name: z.string().regex(/\S/),
  /**
   * The monochrome icons. Defaults to Elsewise.
   */
  icons: z
    .object({
      // Controls
      check: IconPath,
      indeterminate: IconPath,
      close: IconPath,
      add: IconPath,
      submenu: IconPath,
      expand: IconPath,
      'scroll-up': IconPath,
      'scroll-down': IconPath,
      previous: IconPath,
      next: IconPath,
      back: IconPath,
      search: IconPath,
      'search-by-shortcut': IconPath,

      // Status
      success: IconPath,
      info: IconPath,
      warning: IconPath,
      error: IconPath,
      loading: IconPath,
      missing: IconPath,
      broken: IconPath,

      // Application
      'sidebar-toggle': IconPath,
      files: IconPath,
      terminal: IconPath,
      settings: IconPath,
      configure: IconPath,
      'dev-tools': IconPath,
      help: IconPath,
      external: IconPath,

      // Projects and files
      'main-workspace': IconPath,
      folder: IconPath,
      symlink: IconPath,

      // Diff
      compare: IconPath,
      unified: IconPath,
      split: IconPath,
      revert: IconPath,
      'revert-chunk': IconPath,
    })
    .partial(),
});

/**
 * A file icon theme customizes the appearance of file icons throughout the application, e.g. the file tree and tabs.
 *
 * ## {@link FileIconTheme} vs {@link FileIcons}
 *
 * Only one {@link FileIconTheme} is active and all {@link FileIcons} are merged into it.
 *
 * Prefer {@link FileIconTheme} to change the overall appearance of file icons.
 *
 * Prefer {@link FileIcons} to add icons for specific files that most themes do not cover, e.g. a Terraform plugin's
 * icons for Terraform files.
 *
 * ## Icon precedence
 *
 * Icons are applied in the following order:
 * 1. The theme's `names`.
 * 2. The plugins' `names`.
 * 3. The longest matching extension in the theme's and plugins' `extensions`, e.g. a plugin's `test.ts` over the
 *    theme's `ts`. The theme takes precedence when both the theme and a plugin have it.
 * 4. The theme's `generic`.
 *
 * When several plugins have the same name or extension, the first plugin wins.
 */
export const FileIconTheme = z.object({
  /**
   * The theme's display name. Cannot be blank.
   */
  name: z.string().regex(/\S/),
  /**
   * The icons by whole file name, e.g. `Dockerfile`. Names match case-insensitively.
   */
  names: z.record(z.string(), FileIcon).optional(),
  /**
   * The icons by extension without its leading dot, e.g. `ts` or `d.ts`. Extensions match case-insensitively.
   */
  extensions: z.record(z.string(), FileIcon).optional(),
  /**
   * The icon for a file that no name or extension matches.
   */
  generic: FileIcon,
  /**
   * The icon for a closed folder. Defaults to Elsewise's.
   */
  folder: FileIcon.optional(),
  /**
   * The icon for an open folder. Defaults to `folder`.
   */
  folderOpen: FileIcon.optional(),
});

/**
 * The file icons for specific files that the plugin supports and most themes do not cover.
 *
 * ## {@link FileIconTheme} vs {@link FileIcons}
 *
 * Only one `FileIconTheme` is active and all `FileIcons` are merged into it.
 *
 * Prefer `FileIconTheme` to change the overall appearance of file icons.
 *
 * Prefer `FileIcons` to add icons for specific files that most themes do not cover, e.g. a Terraform plugin's icons for
 * Terraform files.
 *
 * See:
 * * {@link FileIconTheme} for which icon a file uses.
 */
export const FileIcons = z.object({
  /**
   * The icons by whole file name, e.g. `Dockerfile`. Names match case-insensitively.
   */
  names: z.record(z.string(), FileIcon).optional(),
  /**
   * The icons by extension without its leading dot, e.g. `ts` or `d.ts`. Extensions match case-insensitively.
   */
  extensions: z.record(z.string(), FileIcon).optional(),
});
