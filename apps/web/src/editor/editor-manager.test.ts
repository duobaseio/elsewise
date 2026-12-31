import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { APPLICATION_SCOPE } from '@elsewise/core';
import {
  type ContextMenuGroup,
  type ContextMenuItem,
  DEFAULT_EDITOR_DIFF_MENU,
  type EditorToolbarItem,
} from '@elsewise/frontend-plugin';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DiffManager } from '@/diff/diff-manager';
import { DEFAULT_CONTEXT_MENU } from '@/editor/context-menu/default-context-menu';
import { DiffState } from '@/editor/diff/diff';
import { EditorManager } from '@/editor/editor-manager';

// Returns an item that runs the command with `id`.
function item(id: string): ContextMenuItem {
  return { command: id };
}

// Returns the group `id` with `items` and the `rest` of its fields.
function group(id: string, items: ContextMenuItem[], rest: Partial<ContextMenuGroup> = {}): ContextMenuGroup {
  return { id, ...rest, items };
}

// Returns a view that stands in for an editor, named `name`.
function view(name: string): EditorView {
  return { name } as unknown as EditorView;
}

// Returns a view that stands in for an editor with a diff state, diffed against `source`.
function diffable(source: string | null = null): EditorView {
  const state = EditorState.create({ extensions: new DiffState(source, 'unified').extension });
  return { state } as unknown as EditorView;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('deactivate', () => {
  test('clears active view', () => {
    const editor = new EditorManager(new DiffManager());
    const a = view('a');
    editor.activate(a);
    editor.deactivate(a);

    expect(editor.active.peek()).toBeNull();
  });

  test('ignores another view', () => {
    const editor = new EditorManager(new DiffManager());
    const a = view('a');
    editor.activate(a);
    editor.deactivate(view('b'));

    expect(editor.active.peek()).toBe(a);
  });
});

describe('addDiffMenu', () => {
  test('adds groups to built-in menu until disposed', async () => {
    const editor = new EditorManager(new DiffManager());
    const group = { id: 'test', items: [{ value: '@test/source' }] };
    const scope = APPLICATION_SCOPE.child();
    editor.addDiffMenu(scope, [group]);

    expect(editor.diffMenu.peek().map(({ id }) => id)).toEqual([DEFAULT_EDITOR_DIFF_MENU.git.id, 'test']);

    scope.dispose();

    expect(editor.diffMenu.peek().map(({ id }) => id)).toEqual([DEFAULT_EDITOR_DIFF_MENU.git.id]);
  });
});

describe('setDiff', () => {
  test('diffs view against added source', () => {
    const diffs = new DiffManager();
    const manager = new EditorManager(diffs);
    diffs.addSources(APPLICATION_SCOPE, [
      { id: '@test/source', label: 'Source', revision: async () => ({ content: null }) },
    ]);
    const editor = diffable();

    manager.setDiff(editor, '@test/source');

    expect(manager.diff(editor)).toBe('@test/source');
  });

  test('ignores unknown source', () => {
    const manager = new EditorManager(new DiffManager());
    const editor = diffable();

    manager.setDiff(editor, '@test/unknown');

    expect(manager.diff(editor)).toBeNull();
  });

  test('stops diffing with null', () => {
    const manager = new EditorManager(new DiffManager());
    const editor = diffable('@test/source');

    manager.setDiff(editor, null);

    expect(manager.diff(editor)).toBeNull();
  });

  test('ignores view outside editor', () => {
    const manager = new EditorManager(new DiffManager());
    const editor = { state: EditorState.create() } as unknown as EditorView;

    manager.setDiff(editor, null);

    expect(manager.diff(editor)).toBeNull();
  });
});

describe('addExtensions', () => {
  test('adds extensions until disposed', async () => {
    const editor = new EditorManager(new DiffManager());
    const first = [EditorView.editable.of(false), () => []];
    const second = [() => []];
    const scope = APPLICATION_SCOPE.child();
    editor.addExtensions(scope, first);
    editor.addExtensions(APPLICATION_SCOPE, second);

    expect(editor.extensions.peek()).toEqual([...first, ...second]);

    scope.dispose();

    expect(editor.extensions.peek()).toEqual(second);
  });

  test('removes only disposed addition when added twice', async () => {
    const editor = new EditorManager(new DiffManager());
    const extensions = [() => []];
    const scope = APPLICATION_SCOPE.child();
    editor.addExtensions(scope, extensions);
    editor.addExtensions(APPLICATION_SCOPE, extensions);
    scope.dispose();

    expect(editor.extensions.peek()).toEqual(extensions);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const editor = new EditorManager(new DiffManager());
    editor.addExtensions(scope, [() => []]);

    expect(editor.extensions.peek()).toEqual([]);
  });
});

describe('addContextMenu', () => {
  test('adds groups until disposed', async () => {
    const editor = new EditorManager(new DiffManager());
    const added = [group('a', [item('first')]), group('b', [item('second')], { order: 1, in: 'menu' })];
    const scope = APPLICATION_SCOPE.child();
    editor.addContextMenu(scope, added);

    expect(editor.contextMenu.peek()).toEqual([...DEFAULT_CONTEXT_MENU, ...added]);

    scope.dispose();

    expect(editor.contextMenu.peek()).toEqual(DEFAULT_CONTEXT_MENU);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const editor = new EditorManager(new DiffManager());
    const menu = editor.contextMenu.peek();
    editor.addContextMenu(scope, [group('a', [item('first')])]);

    expect(editor.contextMenu.peek()).toEqual(menu);
  });
});

describe('addToolbarItems', () => {
  test('appends items until disposed', async () => {
    const editor = new EditorManager(new DiffManager());
    const first: EditorToolbarItem[] = [{ type: 'command', command: 'a', icon: () => null }];
    const second: EditorToolbarItem[] = [{ type: 'component', id: 'b', component: () => null }];
    const scope = APPLICATION_SCOPE.child();
    editor.addToolbarItems(scope, first);
    editor.addToolbarItems(APPLICATION_SCOPE, second);

    expect(editor.toolbarItems.peek()).toEqual([...first, ...second]);

    scope.dispose();

    expect(editor.toolbarItems.peek()).toEqual(second);
  });

  test('removes only disposed addition when added twice', async () => {
    const editor = new EditorManager(new DiffManager());
    const items: EditorToolbarItem[] = [{ type: 'command', command: 'a', icon: () => null }];
    const scope = APPLICATION_SCOPE.child();
    editor.addToolbarItems(scope, items);
    editor.addToolbarItems(APPLICATION_SCOPE, items);
    scope.dispose();

    expect(editor.toolbarItems.peek()).toEqual(items);
  });

  test('adds nothing in disposed scope', async () => {
    const scope = APPLICATION_SCOPE.child();
    scope.dispose();

    const editor = new EditorManager(new DiffManager());
    editor.addToolbarItems(scope, [{ type: 'command', command: 'a', icon: () => null }]);

    expect(editor.toolbarItems.peek()).toEqual([]);
  });
});
