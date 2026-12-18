import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { DEFAULT_FILE_ICONS, FileIcon, FileIconProvider, type FileIcons, FolderIcon } from './file-icon';

const ICONS: FileIcons = {
  ...DEFAULT_FILE_ICONS,
  names: { 'notes.json': { kind: 'letters', letters: 'N', tint: null } },
  extensions: {
    json: { kind: 'letters', letters: 'J', tint: null },
    ts: { kind: 'letters', letters: 'T', tint: null },
    zon: { kind: 'letters', letters: 'Z', tint: null },
  },
};

function markupOf(name: string, icons?: FileIcons) {
  const icon = <FileIcon name={name} />;
  return renderToStaticMarkup(icons ? <FileIconProvider icons={icons}>{icon}</FileIconProvider> : icon);
}

test.each([
  ['main.ts', 'T'],
  ['data.json', 'J'],
  ['notes.json', 'N'],
  ['main.d.ts', 'T'],
  ['deps.zon', 'Z'],
])('%s draws the replacement', (name, letters) => {
  expect(markupOf(name, ICONS)).toContain(`>${letters}</span>`);
});

test.each(['Dockerfile', 'main.rs'])('%s draws the generic icon when the provider leaves it out', (name) => {
  const icons: FileIcons = {
    ...DEFAULT_FILE_ICONS,
    names: {},
    extensions: {},
    file: { kind: 'letters', letters: 'G', tint: null },
  };

  expect(markupOf(name, icons)).toContain('>G</span>');
});

test.each(['constructor', 'toString', '__proto__', 'notes.valueOf'])('%s draws the generic icon', (name) => {
  expect(markupOf(name)).toBe(markupOf('notes.qqqzzz'));
});

test.each([
  ['dockerfile', 'Dockerfile'],
  ['DOCKERFILE', 'Dockerfile'],
  ['MAIN.RS', 'main.rs'],
  ['Main.D.TS', 'main.d.ts'],
])('%s draws as %s', (name, canonical) => {
  expect(markupOf(name)).toBe(markupOf(canonical));
  expect(markupOf(name)).not.toBe(markupOf('notes.qqqzzz'));
});

test.each(['Makefile', 'makefile', 'MAKEFILE'])('%s matches in any case', (name) => {
  const icons: FileIcons = { ...ICONS, names: { makefile: { kind: 'letters', letters: 'XM', tint: null } } };

  expect(markupOf(name, icons)).toContain('>XM</span>');
});

test('an image is drawn by its URL', () => {
  const src = 'app://elsewise/file-icon-themes/acme/rust.svg?v=1';
  const icons: FileIcons = { ...ICONS, extensions: { rs: { kind: 'image', src } } };

  expect(markupOf('main.rs', icons)).toContain('<img ');
  expect(markupOf('main.rs', icons)).toContain(`src="${src}"`);
});

test('a folder draws the same default open and closed', () => {
  const closed = renderToStaticMarkup(<FolderIcon />);

  expect(closed).toMatch(/^<svg/);
  expect(renderToStaticMarkup(<FolderIcon open />)).toBe(closed);
});

test('a folder draws the provider’s icons', () => {
  const icons: FileIcons = {
    ...ICONS,
    folder: { kind: 'image', src: 'app://closed.svg' },
    folderOpen: { kind: 'image', src: 'app://open.svg' },
  };
  const markup = (open: boolean) =>
    renderToStaticMarkup(
      <FileIconProvider icons={icons}>
        <FolderIcon open={open} />
      </FileIconProvider>,
    );

  expect(markup(false)).toContain('src="app://closed.svg"');
  expect(markup(true)).toContain('src="app://open.svg"');
});
