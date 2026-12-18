import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { DEFAULT_FILE_ICONS, type FileIcons } from '@elsewise/components/components/file-icon';
import { PLATFORM } from '@elsewise/components/lib/platform';
import type { LanguageServer } from '@elsewise/frontend-plugin';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LanguageServerInstance } from '@/editor/lsp/language-servers';
import { fileIcons } from '@/editor/lsp/references';
import { commandsExtension } from '../../../test/commands';
import { StubTransport } from '../../../test/stub-transport';

const ROOT = new URL('file:///worktree/');

const URI = 'file:///worktree/main.rs';

const DOC = 'let total = 1;\ntotal + total';

// Where `total` is, by line and character.
const TOTALS = [
  [0, 4],
  [1, 0],
  [1, 8],
];

const location = ([line, character]: number[], uri = URI) => ({
  uri,
  range: { start: { line, character }, end: { line, character: character + 'total'.length } },
});

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) {
    view.destroy();
  }
});

// Opens `doc` in an editor 200px high with the cursor in the first `total` and `extension`, on a server finding
// `locations` and counting its requests in `requests`.
async function open(
  locations: unknown[] = TOTALS.map((total) => location(total)),
  doc = DOC,
  requests: unknown[] = [],
  extension: Extension = [],
): Promise<EditorView> {
  const instance = new LanguageServerInstance(
    {
      id: 'rust',
      name: 'Rust',
      languages: { Rust: 'rust' },
      start: () =>
        new StubTransport(
          { textDocumentSync: 2, referencesProvider: true },
          {
            'textDocument/references': (params: unknown) => {
              requests.push(params);
              return locations;
            },
          },
        ),
    } satisfies LanguageServer,
    ROOT,
  );
  await instance.start();
  await instance.client.initializing;
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: { anchor: 6 },
      extensions: [
        instance.client.plugin(URI, 'rust'),
        commandsExtension(),
        EditorView.theme({ '&': { height: '200px' } }),
        extension,
      ],
    }),
    parent: document.body,
  });
  views.push(view);
  view.focus();
  return view;
}

function press(view: EditorView, key: string, modifiers: KeyboardEventInit = {}): boolean {
  return runScopeHandlers(view, new KeyboardEvent('keydown', { key, ...modifiers }), 'editor');
}

// Mod-Alt-F7, which shows usages.
const SHOW_USAGES: KeyboardEventInit = { altKey: true, metaKey: PLATFORM === 'mac', ctrlKey: PLATFORM !== 'mac' };

// Presses Mod-Alt-F7, and returns the popup once it shows.
async function find(view: EditorView): Promise<HTMLElement> {
  expect(press(view, 'F7', SHOW_USAGES)).toBe(true);
  return vi.waitFor(() => {
    const popup = view.dom.querySelector<HTMLElement>('.cm-lsp-references');
    expect(popup).not.toBeNull();
    return popup as HTMLElement;
  });
}

function rows(popup: HTMLElement): HTMLElement[] {
  return [...popup.querySelectorAll<HTMLElement>('.cm-lsp-reference')];
}

// Returns file icons that draw Rust files as the image `id`.
function rust(id: string): FileIcons {
  return {
    ...DEFAULT_FILE_ICONS,
    extensions: { ...DEFAULT_FILE_ICONS.extensions, rs: { kind: 'image', src: `data:image/svg+xml,${id}` } },
  };
}

// Returns the image that each of the popup's rows draws.
function images(popup: HTMLElement): (string | null)[][] {
  return rows(popup).map((row) => [...row.querySelectorAll('img')].map((image) => image.getAttribute('src')));
}

function selected(popup: HTMLElement): number {
  return rows(popup).findIndex((row) => row.ariaSelected === 'true');
}

describe('serverReferences', () => {
  test('lists usages with one at cursor selected', async () => {
    const view = await open();

    const popup = await find(view);

    expect(popup.querySelector('[role="listbox"]')?.ariaLabel).toBe('Usages of total');
    expect(popup.querySelector('.cm-lsp-references-count')?.textContent).toBe('3 usages');
    expect(rows(popup)).toHaveLength(3);
    expect(selected(popup)).toBe(0);
  });

  test('shows each usage in line, marked, with line number', async () => {
    const view = await open();

    const popup = await find(view);

    expect(rows(popup).map((row) => row.querySelector('.cm-lsp-reference-preview')?.textContent)).toEqual([
      'let total = 1;',
      'total + total',
      'total + total',
    ]);
    expect(rows(popup).map((row) => row.querySelector('.cm-lsp-reference-match')?.textContent)).toEqual([
      'total',
      'total',
      'total',
    ]);
    expect(rows(popup).map((row) => row.querySelector('.cm-lsp-reference-location')?.textContent)).toEqual([
      'main.rs1',
      'main.rs2',
      'main.rs2',
    ]);
  });

  test('moves selection with arrows, wrapping, without moving cursor', async () => {
    const view = await open();
    const popup = await find(view);

    press(view, 'ArrowUp');
    expect(selected(popup)).toBe(2);
    press(view, 'ArrowDown');
    press(view, 'ArrowDown');

    expect(selected(popup)).toBe(1);
    expect(view.state.selection.main.head).toBe(6);
  });

  test('moves cursor to selected usage on Enter', async () => {
    const view = await open();
    await find(view);

    press(view, 'ArrowDown');
    press(view, 'ArrowDown');
    press(view, 'Enter');

    await vi.waitFor(() => expect(view.state.selection.main.head).toBe(23));
    expect(view.dom.querySelector('.cm-lsp-references')).toBeNull();
  });

  test('moves cursor to clicked usage', async () => {
    const view = await open();
    const popup = await find(view);

    rows(popup)[1].click();

    await vi.waitFor(() => expect(view.state.selection.main.head).toBe(15));
    expect(view.dom.querySelector('.cm-lsp-references')).toBeNull();
  });

  test('closes on Escape, and when document changes', async () => {
    const view = await open();
    await find(view);

    expect(press(view, 'Escape')).toBe(true);
    expect(view.dom.querySelector('.cm-lsp-references')).toBeNull();

    await find(view);
    view.dispatch({ changes: { from: 0, insert: ' ' } });
    expect(view.dom.querySelector('.cm-lsp-references')).toBeNull();
  });

  test('lists usage in unopened file by name and line, and skips it', async () => {
    const view = await open([
      ...TOTALS.map((total) => location(total)),
      location([41, 2], 'file:///worktree/a%20b.rs'),
    ]);
    const popup = await find(view);

    const elsewhere = rows(popup)[3];
    expect(elsewhere.ariaDisabled).toBe('true');
    expect(elsewhere.querySelector('.cm-lsp-reference-preview')?.textContent).toBe('');
    expect(elsewhere.querySelector('.cm-lsp-reference-location')?.textContent).toBe('a b.rs42');
    press(view, 'ArrowUp');
    expect(selected(popup)).toBe(2);
  });

  test('draws usage with file icons', async () => {
    const view = await open(undefined, undefined, undefined, fileIcons.of(rust('a')));
    const popup = await find(view);

    expect(images(popup)).toEqual([['data:image/svg+xml,a'], ['data:image/svg+xml,a'], ['data:image/svg+xml,a']]);
  });

  test('redraws usages when file icons change', async () => {
    const icons = new Compartment();
    const view = await open(undefined, undefined, undefined, icons.of(fileIcons.of(rust('a'))));
    const popup = await find(view);

    view.dispatch({ effects: icons.reconfigure(fileIcons.of(rust('b'))) });

    expect(images(popup)).toEqual([['data:image/svg+xml,b'], ['data:image/svg+xml,b'], ['data:image/svg+xml,b']]);
    expect(rows(popup).map((row) => row.querySelectorAll('[data-slot="file-icon"]').length)).toEqual([1, 1, 1]);
  });

  test('moves cursor to only other usage, without popup', async () => {
    const view = await open([location(TOTALS[0]), location(TOTALS[2])]);

    press(view, 'F7', SHOW_USAGES);

    await vi.waitFor(() => expect(view.state.selection.main.head).toBe(23));
    expect(view.dom.querySelector('.cm-lsp-references')).toBeNull();
  });

  test('centers off-screen usage', async () => {
    const view = await open(
      [location(TOTALS[0]), location([101, 0])],
      `${DOC}${'\n'.repeat(100)}total${'\n'.repeat(100)}`,
    );

    press(view, 'F7', SHOW_USAGES);

    await vi.waitFor(() => {
      const usage = view.coordsAtPos(view.state.selection.main.head);
      const bounds = view.scrollDOM.getBoundingClientRect();
      expect(usage).not.toBeNull();
      expect(Math.abs((usage?.top ?? 0) - (bounds.top + bounds.height / 2))).toBeLessThan(20);
    });
  });

  test('ignores repeat while finding', async () => {
    const requests: unknown[] = [];
    const view = await open(undefined, DOC, requests);

    expect(press(view, 'F7', SHOW_USAGES)).toBe(true);
    await find(view);

    expect(requests).toHaveLength(1);
  });

  test('says when no other usages', async () => {
    const view = await open([location(TOTALS[0])]);

    press(view, 'F7', SHOW_USAGES);

    await vi.waitFor(() => {
      expect(view.dom.querySelector('.cm-lsp-references-message')?.textContent).toBe('No usages found');
    });
    expect(press(view, 'Escape')).toBe(true);
    expect(view.dom.querySelector('.cm-lsp-references-message')).toBeNull();
  });
});
