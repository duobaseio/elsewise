'use client';

import type { FileTreeIconConfig } from '@pierre/trees';
import { useMemo } from 'react';

import { type FileIconData, type IconTint, PHOSPHOR_ICONS } from '../../lib/file-icons.gen';
import { type FileIcons, useFileIcons } from '../file-icon';
import { iconUrl, useIcons } from '../icon';

// TODO: This implementation is absolute dogshit and we should reimplement this if/when pierre trees exposes a better API.

const SIMPLE_ICONS_SIZE = 24;
const DEVICON_SIZE = 128;
const PHOSPHOR_SIZE = 256;
const IMAGE_SIZE = 16;
const LETTER_SIZE: Record<number, string> = { 1: '8.5px', 2: '8.5px', 3: '5.75px' };

// Glyphs and brand marks fill their box, so they draw at 14px of the 16px slot to sit with Phosphor's icons, which
// carry their own margin.
const MARK_SCALE = 14 / 16;

const CHEVRON_ID = 'ew-chevron';

export const SYMLINK_ID = 'ew-symlink';

// Phosphor's box widened until the chevron draws at seven eighths of its lane, 14px like the sidebar's: sizing the
// `<svg>` would shrink the lane every indent is measured from.
const CHEVRON_VIEW_BOX = '-18.2857 -18.2857 292.5714 292.5714';

export function useFileTreeIcons(): FileTreeIconConfig {
  const icons = useIcons();
  const chevron = iconUrl(icons.expand);
  const symlink = iconUrl(icons.symlink);
  const fileIcons = useFileIcons();
  return useMemo(() => fileTreeIcons(fileIcons, chevron, symlink), [fileIcons, chevron, symlink]);
}

export function fileTreeIcons(fileIcons: FileIcons, chevron: string, symlink: string): FileTreeIconConfig {
  const symbols = [
    maskedSymbol(CHEVRON_ID, PHOSPHOR_SIZE, chevron, 'inherit', CHEVRON_VIEW_BOX),
    maskedSymbol(SYMLINK_ID, PHOSPHOR_SIZE, symlink, 'currentColor'),
  ];
  const ids = new Map<string, string>();

  // Two specs that draw identically share one symbol. The `ew-` namespace keeps the library's `isBuiltInSpriteSheet`
  // from claiming the sheet.
  const idOf = (spec: FileIconData): string => {
    const key = JSON.stringify(spec);
    let id = ids.get(key);
    if (id === undefined) {
      id = `ew-icon-${ids.size}`;
      ids.set(key, id);
      symbols.push(symbolFor(id, spec));
    }
    return id;
  };

  // The library lowercases both its rule keys and a row's name; `useFileIcons()` keys ours in lowercase, so no
  // two collide and leave a symbol no rule reaches.
  const rulesFor = (icons: Record<string, FileIconData>) => {
    const rules: Record<string, string> = {};
    for (const [key, spec] of Object.entries(icons)) {
      rules[key] = idOf(spec);
    }
    return rules;
  };

  const byFileName = rulesFor(fileIcons.names);
  const byFileExtension = rulesFor(fileIcons.extensions);
  // Before the sheet is joined: the generic icon need not appear in either table.
  const fileId = idOf(fileIcons.file);

  return {
    set: 'none',
    spriteSheet: `<svg data-ew-icon-sprite aria-hidden="true" width="0" height="0">${symbols.join('')}</svg>`,
    byFileName,
    byFileExtension,
    remap: {
      'file-tree-icon-chevron': CHEVRON_ID,
      'file-tree-icon-file': fileId,
    },
  };
}

/**
 * Returns the CSS `background` and `mask` that draw a folder's icon.
 */
export function folderIconStyle(icon: FileIcons['folder']): { background: string; mask: string } {
  switch (icon.kind) {
    case 'image':
      return { background: `url("${icon.src}") center / contain no-repeat`, mask: 'none' };
    case 'phosphor':
      return {
        background: fillOf(icon.tint),
        mask: `url("${iconUrl(PHOSPHOR_ICONS[icon.name])}") center / contain no-repeat`,
      };
  }
}

function symbolFor(id: string, spec: FileIconData): string {
  switch (spec.kind) {
    case 'glyph':
      return maskedSymbol(
        id,
        SIMPLE_ICONS_SIZE,
        spec.src,
        fillOf(spec.tint),
        scaledViewBox(SIMPLE_ICONS_SIZE, MARK_SCALE),
      );
    case 'brand':
      return `<symbol id="${id}" viewBox="${scaledViewBox(DEVICON_SIZE, MARK_SCALE)}"><image href="${spec.src}" x="0" y="0" width="${DEVICON_SIZE}" height="${DEVICON_SIZE}"/></symbol>`;
    case 'image':
      return `<symbol id="${id}" viewBox="0 0 ${IMAGE_SIZE} ${IMAGE_SIZE}"><image href="${spec.src}" x="0" y="0" width="${IMAGE_SIZE}" height="${IMAGE_SIZE}"/></symbol>`;
    case 'phosphor':
      return maskedSymbol(id, PHOSPHOR_SIZE, iconUrl(PHOSPHOR_ICONS[spec.name]), fillOf(spec.tint));
    case 'letters': {
      const fill = fillOf(spec.tint);
      const line = spec.tint === null ? 'var(--border)' : `color-mix(in srgb, ${fill} 45%, transparent)`;
      const size = LETTER_SIZE[Math.min(spec.letters.length, 3)];
      return [
        `<symbol id="${id}" viewBox="0 0 16 16">`,
        // Inset by half the stroke: a rect on the box edge would have half its line cropped by the viewBox.
        `<rect x="0.5" y="0.5" width="15" height="15" rx="3" style="fill: none; stroke: ${line}"/>`,
        `<text x="8" y="8.5" text-anchor="middle" dominant-baseline="central"`,
        ` style="fill: ${fill}; font-family: var(--trees-font-family); font-size: ${size}; font-weight: 500; letter-spacing: -0.025em">`,
        spec.letters,
        `</text>`,
        `</symbol>`,
      ].join('');
    }
  }
}

// The asset as an alpha mask over a filled rect. Alpha, not luminance: the sources rasterize black.
function maskedSymbol(id: string, size: number, url: string, fill: string, viewBox = `0 0 ${size} ${size}`): string {
  const box = `x="0" y="0" width="${size}" height="${size}"`;
  return [
    `<symbol id="${id}" viewBox="${viewBox}">`,
    `<mask id="${id}-mask" maskUnits="userSpaceOnUse" ${box} style="mask-type: alpha">`,
    `<image href="${url}" ${box}/>`,
    `</mask>`,
    `<rect ${box} mask="url(#${id}-mask)" style="fill: ${fill}"/>`,
    `</symbol>`,
  ].join('');
}

// The box of `size` widened about its centre until its contents draw at `scale` of the slot: sizing the `<svg>` would
// move the row's text.
function scaledViewBox(size: number, scale: number): string {
  const widened = size / scale;
  const offset = (size - widened) / 2;
  return `${offset} ${offset} ${widened} ${widened}`;
}

// Always a fill: inheriting would take the lane's muted ink.
function fillOf(tint: IconTint | null): string {
  return tint === null ? 'var(--trees-fg)' : `light-dark(${tint.light}, ${tint.dark})`;
}
