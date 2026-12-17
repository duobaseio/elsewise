'use client';

import { type CSSProperties, createContext, type ReactNode, useContext } from 'react';

import {
  EXTENSION_ICONS,
  FILE_ICON,
  FILENAME_ICONS,
  type FileIconData,
  FOLDER_ICON,
  type IconTint,
  PHOSPHOR_ICONS,
} from '../lib/file-icons.gen';
import { cn } from '../lib/utils';
import type { IconProvider } from './icon';
import { LetterIcon } from './letter-icon';

const ICON_CLASS = 'size-4 shrink-0';

const TINT_CLASS = 'text-(--icon-tint-light) dark:text-(--icon-tint-dark)';

function lowercase(icons: Record<string, FileIconData>): Record<string, FileIconData> {
  return Object.fromEntries(Object.entries(icons).map(([key, icon]) => [key.toLowerCase(), icon]));
}

/**
 * The icons used by {@link FileIcon} and {@link FolderIcon}. Exact names take precedence over extensions.
 *
 * See {@link IconProvider} for system icons.
 */
export type FileIcons = {
  /**
   * By whole filename in lowercase, such as `dockerfile`.
   */
  names: Record<string, FileIconData>;
  /**
   * By extension in lowercase without its leading dot, such as `ts` or `d.ts`.
   */
  extensions: Record<string, FileIconData>;
  /**
   * For a name that has no match.
   */
  file: FileIconData;
  /**
   * For a closed folder.
   */
  folder: Extract<FileIconData, { kind: 'phosphor' | 'image' }>;
  /**
   * For an open folder.
   */
  folderOpen: Extract<FileIconData, { kind: 'phosphor' | 'image' }>;
};

/**
 * Elsewise's generated file icons, keyed in lowercase.
 */
export const DEFAULT_FILE_ICONS: FileIcons = {
  names: lowercase(FILENAME_ICONS),
  extensions: lowercase(EXTENSION_ICONS),
  file: FILE_ICON,
  folder: FOLDER_ICON,
  folderOpen: FOLDER_ICON,
};

const FileIconContext = createContext<FileIcons>(DEFAULT_FILE_ICONS);

/**
 * Provides the file icons to every {@link FileIcon} and {@link FolderIcon} beneath it. They replace Elsewise's
 * entirely. Keep `icons` the same object between renders, as the file tree rebuilds its icons whenever it changes.
 */
export function FileIconProvider({ icons, children }: { icons: FileIcons; children: ReactNode }) {
  return <FileIconContext value={icons}>{children}</FileIconContext>;
}

/**
 * Every file icon, keyed in lowercase.
 */
export function useFileIcons(): FileIcons {
  return useContext(FileIconContext);
}

/**
 * A file's icon.
 *
 * `name` is a file's base name, e.g. `main.ts`. Matching is case-insensitive, as it is in the file tree. A whole
 * filename wins, then the longest matching extension, e.g. `main.d.ts` uses `d.ts` over `ts`.
 *
 * See {@link FileIconProvider} for replacing the default file icons.
 */
export function FileIcon({ name, className }: { name: string; className?: string }) {
  return <ResolvedIcon icon={resolve(name, useFileIcons())} className={className} />;
}

/**
 * A folder's icon, closed by default.
 *
 * See {@link FileIconProvider} for replacing the default folder icons.
 */
export function FolderIcon({ open = false, className }: { open?: boolean; className?: string }) {
  const { folder, folderOpen } = useFileIcons();
  return <ResolvedIcon icon={open ? folderOpen : folder} className={className} />;
}

function ResolvedIcon({ icon, className }: { icon: FileIconData; className?: string }) {
  switch (icon.kind) {
    case 'glyph':
      return (
        <svg
          aria-hidden
          data-slot="file-icon"
          style={{ '--icon-tint-light': icon.tint.light, '--icon-tint-dark': icon.tint.dark } as CSSProperties}
          className={cn(ICON_CLASS, 'fill-current', TINT_CLASS, className)}
        >
          <use href={`${icon.src}#glyph`} x="6.25%" y="6.25%" width="87.5%" height="87.5%" />
        </svg>
      );
    case 'brand':
      return (
        <img aria-hidden alt="" data-slot="file-icon" src={icon.src} className={cn(ICON_CLASS, 'p-px', className)} />
      );
    case 'image':
      return (
        <img
          aria-hidden
          alt=""
          data-slot="file-icon"
          src={icon.src}
          className={cn(ICON_CLASS, 'object-contain', className)}
        />
      );
    case 'phosphor':
      return <PhosphorIcon name={icon.name} tint={icon.tint} className={className} />;
    case 'letters':
      return <LetterIcon letters={icon.letters} tint={icon.tint} className={className} />;
  }
}

function resolve(name: string, { names, extensions, file }: FileIcons): FileIconData {
  name = name.toLowerCase();

  // `hasOwn`, or a file named `constructor` finds `Object.prototype`'s.
  if (Object.hasOwn(names, name)) {
    return names[name];
  }

  let dot = name.indexOf('.');
  while (dot !== -1) {
    const extension = name.slice(dot + 1);
    if (Object.hasOwn(extensions, extension)) {
      return extensions[extension];
    }
    dot = name.indexOf('.', dot + 1);
  }

  return file;
}

function PhosphorIcon({
  name,
  tint,
  className,
}: {
  name: keyof typeof PHOSPHOR_ICONS;
  tint: IconTint | null;
  className?: string;
}) {
  const Icon = PHOSPHOR_ICONS[name];
  return (
    <Icon
      aria-hidden
      data-slot="file-icon"
      style={
        tint === null
          ? undefined
          : ({
              '--icon-tint-light': tint.light,
              '--icon-tint-dark': tint.dark,
            } as CSSProperties)
      }
      className={cn(ICON_CLASS, tint === null ? 'text-foreground' : TINT_CLASS, className)}
    />
  );
}
