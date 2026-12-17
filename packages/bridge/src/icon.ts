import { type FileIcons, FileIconTheme, SystemIconTheme } from '@elsewise/frontend-plugin';
import * as z from 'zod';

export type LoadedSystemIconTheme = z.infer<typeof LoadedSystemIconTheme>;
export type LoadedFileIconTheme = z.infer<typeof LoadedFileIconTheme>;
export type LoadedFileIcons = z.infer<typeof LoadedFileIcons>;
export type LoadedFileIcon = z.infer<typeof LoadedFileIcon>;

/**
 * A `FileIcon` with the paths replaced by URLs.
 */
export const LoadedFileIcon = z.union([z.url(), z.strictObject({ light: z.url(), dark: z.url() })]);

/**
 * A {@link SystemIconTheme} with the paths replaced by `data:` URIs.
 */
export const LoadedSystemIconTheme = z.object({
  name: SystemIconTheme.shape.name,
  icons: z.partialRecord(SystemIconTheme.shape.icons.keyof(), z.url()),
});

/**
 * A {@link FileIconTheme} with the paths replaced by URLs.
 */
export const LoadedFileIconTheme = z.object({
  name: FileIconTheme.shape.name,
  names: z.record(z.string(), LoadedFileIcon).optional(),
  extensions: z.record(z.string(), LoadedFileIcon).optional(),
  generic: LoadedFileIcon,
  folder: LoadedFileIcon.optional(),
  folderOpen: LoadedFileIcon.optional(),
});

/**
 * A plugin's {@link FileIcons} with the paths replaced by URLs.
 */
export const LoadedFileIcons = z.object({
  names: z.record(z.string(), LoadedFileIcon).optional(),
  extensions: z.record(z.string(), LoadedFileIcon).optional(),
});
