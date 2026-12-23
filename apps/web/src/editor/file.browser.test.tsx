import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { toast } from '@elsewise/components/components/toast';
import { DEFAULT_COMMANDS } from '@elsewise/frontend-plugin';
import { testApplication } from '@test/application';
import { commandsExtension } from '@test/commands';
import { fakeFileSystem } from '@test/fake-file-system';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EDITOR_OPEN_FILE_MANAGER, EDITOR_OPEN_TERMINAL, EDITOR_REVEAL_FILE_TREE, editorFile } from '@/editor/file';
import { FileHandle } from '@/fs/file-handle';

const SAVE = DEFAULT_COMMANDS.editor.file.save;

const views: EditorView[] = [];

afterEach(() => {
  delete window.bridge;
  for (const view of views.splice(0)) {
    view.destroy();
  }
  vi.restoreAllMocks();
});

// Opens `main.ts` with `content` in an editor that separates lines by `lineSeparator`, once it has been read.
async function open(content: string, lineSeparator = '\n') {
  const fake = fakeFileSystem();
  fake.put('main.ts', content);
  const file = new FileHandle(fake.fileSystem, '/repo', 'main.ts');
  fake.report('main.ts');
  await expect.poll(() => file.state.type).toBe('text');

  const commands = testApplication().commands;
  const view = new EditorView({
    state: EditorState.create({
      doc: content,
      extensions: [EditorState.lineSeparator.of(lineSeparator), editorFile(file), commandsExtension(commands)],
    }),
    parent: document.body,
  });
  views.push(view);
  return { fake, file, view, commands };
}

describe('editorFile', () => {
  test('opens file of mixed line endings clean', async () => {
    const { file } = await open('let a;\nlet b;\r\nlet c;\r\n', '\r\n');

    expect(file.document).toBeNull();
  });

  test('opens file clean under other line separator', async () => {
    const { file } = await open('let a;\r\nlet b;\r\n', '\n');

    expect(file.document).toBeNull();
  });

  test('applies change on disk to file of mixed line endings', async () => {
    const { fake, view } = await open('let a;\nlet b;\r\nlet c;\r\n', '\r\n');

    fake.put('main.ts', 'let z;\nlet b;\r\nlet c;\r\n');
    fake.report('main.ts');

    await expect.poll(() => view.state.sliceDoc()).toBe('let z;\nlet b;\r\nlet c;\r\n');
  });

  test('marks edit dirty', async () => {
    const { file, view } = await open('let a;\n');

    view.dispatch({ changes: { from: 4, to: 5, insert: 'b' } });

    expect(file.document).not.toBeNull();
  });

  test('clears dirty on undoing edit', async () => {
    const { file, view } = await open('let a;\n');

    view.dispatch({ changes: { from: 4, to: 5, insert: 'b' } });
    view.dispatch({ changes: { from: 4, to: 5, insert: 'a' } });

    expect(file.document).toBeNull();
  });

  test('applies change on disk, keeping caret', async () => {
    const { fake, view } = await open('let a;\nlet b;\n');
    view.dispatch({ selection: EditorSelection.cursor(12) });

    fake.put('main.ts', 'let z;\nlet b;\n');
    fake.report('main.ts');

    await expect.poll(() => view.state.doc.toString()).toBe('let z;\nlet b;\n');
    expect(view.state.selection.main.head).toBe(12);
  });

  test('keeps caret off surrogate pair on change on disk', async () => {
    const { fake, view } = await open('x\u{1F600}abc\n');
    view.dispatch({ selection: EditorSelection.cursor(4) });

    fake.put('main.ts', 'x\u{1F601}zzz\n');
    fake.report('main.ts');

    await expect.poll(() => view.state.doc.toString()).toBe('x\u{1F601}zzz\n');
    expect(view.state.selection.main.head).toBe(1);
  });

  test('keeps edits on change on disk', async () => {
    const { fake, file, view } = await open('let a;\n');
    view.dispatch({ changes: { from: 4, to: 5, insert: 'b' } });

    fake.put('main.ts', 'let z;\n');
    fake.report('main.ts');

    await expect.poll(() => file.state).toEqual({ type: 'text', content: 'let z;\n' });
    expect(view.state.doc.toString()).toBe('let b;\n');
    expect(file.document).not.toBeNull();
  });
});

describe('editorFile text', () => {
  test('gives file text of editor', async () => {
    const { file, view } = await open('let a;\r\nlet b;\r\n', '\r\n');

    view.dispatch({ changes: { from: 4, to: 5, insert: 'z' } });

    expect(file.document?.()).toBe('let z;\r\nlet b;\r\n');
  });

  test('gives file text of editor outside document', async () => {
    const { file, view } = await open('let a;\n');
    view.dispatch({ changes: { from: 4, to: 5, insert: 'z' } });

    view.dom.remove();

    expect(file.document?.()).toBe('let z;\n');
  });

  test('gives file no text while editor has text on disk', async () => {
    const { file, view } = await open('let a;\n');
    view.dispatch({ changes: { from: 4, to: 5, insert: 'z' } });

    view.dispatch({ changes: { from: 4, to: 5, insert: 'a' } });

    expect(file.document).toBeNull();
  });

  test('gives file no text once editor is destroyed', async () => {
    const { file, view } = await open('let a;\n');
    view.dispatch({ changes: { from: 4, to: 5, insert: 'z' } });

    view.destroy();

    expect(file.document).toBeNull();
  });
});

describe('editorFile toasts', () => {
  // Opens `main.ts` with unsaved changes, and changes it on disk.
  async function conflict() {
    const opened = await open('let a;\n');
    const added = vi.spyOn(toast, 'add');
    const closed = vi.spyOn(toast, 'close');
    opened.view.dispatch({ changes: { from: 4, to: 5, insert: 'b' } });
    opened.fake.put('main.ts', 'let y;\n');
    opened.fake.report('main.ts');
    await expect.poll(() => added.mock.results).toHaveLength(1);
    return { ...opened, added, closed };
  }

  test('replaces toast of earlier change on disk', async () => {
    const { fake, added, closed } = await conflict();

    fake.put('main.ts', 'let z;\n');
    fake.report('main.ts');

    await expect.poll(() => added.mock.results).toHaveLength(2);
    expect(closed).toHaveBeenCalledExactlyOnceWith(added.mock.results[0]?.value);
  });

  test('closes toast when editor is destroyed', async () => {
    const { view, added, closed } = await conflict();

    view.destroy();

    expect(closed).toHaveBeenCalledExactlyOnceWith(added.mock.results[0]?.value);
  });
});

describe('EDITOR_SAVE', () => {
  test('overwrites with document as it is when overwriting', async () => {
    const { fake, view, commands } = await open('let a;\n');
    const added = vi.spyOn(toast, 'add');
    view.dispatch({ changes: { from: 4, to: 5, insert: 'b' } });
    fake.put('main.ts', 'let z;\n');
    commands.run(SAVE, view);
    await expect.poll(() => added.mock.calls).toHaveLength(1);

    view.dispatch({ changes: { from: 4, to: 5, insert: 'c' } });
    added.mock.calls[0]?.[0].actionProps?.onClick?.({} as never);

    await expect.poll(() => fake.writes).toEqual([{ relativePath: 'main.ts', content: 'let c;\n' }]);
  });

  test('writes document', async () => {
    const { fake, file, view, commands } = await open('let a;\n');
    view.dispatch({ changes: { from: 4, to: 5, insert: 'b' } });

    commands.run(SAVE, view);

    await expect.poll(() => fake.writes).toEqual([{ relativePath: 'main.ts', content: 'let b;\n' }]);
    expect(file.document).toBeNull();
  });

  test('writes with file line separator', async () => {
    const fake = fakeFileSystem();
    fake.put('main.ts', 'let a;\r\n');
    const file = new FileHandle(fake.fileSystem, '/repo', 'main.ts');
    fake.report('main.ts');
    await expect.poll(() => file.state.type).toBe('text');
    const commands = testApplication().commands;
    const view = new EditorView({
      state: EditorState.create({
        doc: 'let a;\r\n',
        extensions: [EditorState.lineSeparator.of('\r\n'), editorFile(file), commandsExtension(commands)],
      }),
      parent: document.body,
    });
    views.push(view);

    commands.run(SAVE, view);

    await expect.poll(() => fake.writes).toEqual([{ relativePath: 'main.ts', content: 'let a;\r\n' }]);
  });
});

const PANEL = { id: 'file:main', type: 'file', tab: true, closable: true, relativePath: 'src/main.ts' };

// An editor of `src/main.ts` and one of no file, with an application whose shown dock is of a workspace at /p/w.
function shown() {
  const file = new FileHandle(fakeFileSystem().fileSystem, '/p/w', 'src/main.ts');
  const view = new EditorView({ state: EditorState.create({ extensions: [editorFile(file)] }) });
  const plain = new EditorView();
  views.push(view, plain);

  const application = testApplication();
  const workspaceId = { daemon: 'local', project: 'p', workspace: 'w' };
  const addTerminal = vi.fn().mockResolvedValue(null);
  application.docks.active = {
    workspaceId,
    workspace: { id: workspaceId, name: 'w', state: 'ok', main: false, absolutePath: '/p/w' },
    panels: [PANEL],
    addTerminal,
  } as never;
  return { application, view, plain, workspaceId, addTerminal };
}

describe('EDITOR_REVEAL_FILE_TREE', () => {
  test('shows and enables for editor of file only', () => {
    const { application, view, plain } = shown();

    for (const check of [EDITOR_REVEAL_FILE_TREE.shown, EDITOR_REVEAL_FILE_TREE.enabled]) {
      expect(check?.(application, view)).toBe(true);
      expect(check?.(application, plain)).toBe(false);
    }
  });

  test('reveals file in file tree of its workspace', () => {
    const { application, view, workspaceId } = shown();
    const reveal = vi.spyOn(application.fileTree, 'reveal').mockResolvedValue(true);

    expect(EDITOR_REVEAL_FILE_TREE.run(application, view)).toBe(true);

    expect(reveal).toHaveBeenCalledExactlyOnceWith(workspaceId, 'src/main.ts');
  });

  test('reports file that file tree lacks', async () => {
    const { application, view } = shown();
    vi.spyOn(application.fileTree, 'reveal').mockResolvedValue(false);
    const add = vi.spyOn(toast, 'add');

    EDITOR_REVEAL_FILE_TREE.run(application, view);

    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledExactlyOnceWith({ type: 'error', title: '“main.ts” is not shown in the file tree' }),
    );
  });
});

describe('EDITOR_OPEN_FILE_MANAGER', () => {
  test('shows and enables for editor of file with bridge only', () => {
    const { application, view, plain } = shown();
    const { shown: isShown, enabled } = EDITOR_OPEN_FILE_MANAGER;

    for (const check of [isShown, enabled]) {
      expect(check?.(application, view)).toBe(false);
    }

    window.bridge = { window: { showPath: async () => {} } } as never;
    for (const check of [isShown, enabled]) {
      expect(check?.(application, view)).toBe(true);
      expect(check?.(application, plain)).toBe(false);
    }
  });

  test('shows file in file manager', () => {
    const { application, view } = shown();
    const showPath = vi.spyOn(application.platform, 'showPath').mockResolvedValue();

    expect(EDITOR_OPEN_FILE_MANAGER.run(application, view)).toBe(true);

    expect(showPath).toHaveBeenCalledExactlyOnceWith('/p/w/src/main.ts');
  });
});

describe('EDITOR_OPEN_TERMINAL', () => {
  test('shows and enables for editor of file only', () => {
    const { application, view, plain } = shown();

    for (const check of [EDITOR_OPEN_TERMINAL.shown, EDITOR_OPEN_TERMINAL.enabled]) {
      expect(check?.(application, view)).toBe(true);
      expect(check?.(application, plain)).toBe(false);
    }
  });

  test('opens terminal in file folder as last tab of its group', () => {
    const { application, view, addTerminal } = shown();

    expect(EDITOR_OPEN_TERMINAL.run(application, view)).toBe(true);

    expect(addTerminal).toHaveBeenCalledExactlyOnceWith(
      { cwd: 'src', closeConfirmation: application.settings.frontend.get().terminal.closeConfirmation },
      { tab: 'last', with: PANEL },
    );
  });
});
