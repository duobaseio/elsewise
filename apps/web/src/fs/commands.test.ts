import { toast } from '@elsewise/components/components/toast';
import type { Workspace } from '@elsewise/frontend-plugin';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  FILE_TREE_CANCEL_CUT,
  FILE_TREE_COPY,
  FILE_TREE_COPY_PATH,
  FILE_TREE_COPY_RELATIVE_PATH,
  FILE_TREE_CUT,
  FILE_TREE_DELETE,
  FILE_TREE_GO_TO_LINK_TARGET,
  FILE_TREE_NEW_FILE,
  FILE_TREE_NEW_FOLDER,
  FILE_TREE_OPEN_FILE_MANAGER,
  FILE_TREE_OPEN_TERMINAL,
  FILE_TREE_PASTE,
  FILE_TREE_RENAME,
} from '@/fs/commands';
import { builtInApplication } from '../../test/commands';

const WORKSPACE: Workspace = {
  id: { daemon: 'local', project: 'p', workspace: 'w' },
  name: 'w',
  state: 'ok',
  main: false,
  absolutePath: '/p/w',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function clipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  return writeText;
}

describe('FILE_TREE_CUT', () => {
  test('cuts paths', () => {
    const application = builtInApplication();

    FILE_TREE_CUT.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a' }, { relativePath: 'b/' }] });

    expect(application.fileTree.clipboard.peek()).toEqual({ cut: true, workspace: WORKSPACE.id, paths: ['a', 'b/'] });
  });

  test('disables empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_CUT.enabled?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });

  test('hides empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_CUT.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_COPY', () => {
  test('copies paths', () => {
    const application = builtInApplication();

    FILE_TREE_COPY.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a' }, { relativePath: 'b/' }] });

    expect(application.fileTree.clipboard.peek()).toEqual({ cut: false, workspace: WORKSPACE.id, paths: ['a', 'b/'] });
  });

  test('disables empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_COPY.enabled?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });

  test('hides empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_COPY.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_COPY_PATH', () => {
  test('writes absolute paths on separate lines', () => {
    const writeText = clipboard();

    FILE_TREE_COPY_PATH.run(builtInApplication(), {
      workspace: WORKSPACE,
      entries: [{ relativePath: 'src/lib/' }, { relativePath: 'README.md' }],
    });

    expect(writeText).toHaveBeenCalledExactlyOnceWith('/p/w/src/lib\n/p/w/README.md');
  });

  test('joins with backslash on backslashed workspace', () => {
    const writeText = clipboard();
    const workspace = { ...WORKSPACE, absolutePath: 'C:\\p\\w\\' };

    FILE_TREE_COPY_PATH.run(builtInApplication(), { workspace, entries: [{ relativePath: 'src/main.ts' }] });

    expect(writeText).toHaveBeenCalledExactlyOnceWith('C:\\p\\w\\src\\main.ts');
  });

  test('disables empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_COPY_PATH.enabled?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });

  test('hides empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_COPY_PATH.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_COPY_RELATIVE_PATH', () => {
  test('writes relative paths on separate lines', () => {
    const writeText = clipboard();

    FILE_TREE_COPY_RELATIVE_PATH.run(builtInApplication(), {
      workspace: WORKSPACE,
      entries: [{ relativePath: 'src/lib/' }, { relativePath: 'README.md' }],
    });

    expect(writeText).toHaveBeenCalledExactlyOnceWith('src/lib\nREADME.md');
  });

  test('keeps slashes on backslashed workspace', () => {
    const writeText = clipboard();
    const workspace = { ...WORKSPACE, absolutePath: 'C:\\p\\w' };

    FILE_TREE_COPY_RELATIVE_PATH.run(builtInApplication(), { workspace, entries: [{ relativePath: 'src/main.ts' }] });

    expect(writeText).toHaveBeenCalledExactlyOnceWith('src/main.ts');
  });

  test('disables empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_COPY_RELATIVE_PATH.enabled?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });

  test('hides empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_COPY_RELATIVE_PATH.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_CANCEL_CUT', () => {
  test('clears cut', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: true, workspace: WORKSPACE.id, paths: ['a.ts'] });

    FILE_TREE_CANCEL_CUT.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a.ts' }] });

    expect(application.fileTree.clipboard.peek()).toBeNull();
  });

  test('enables cut of same workspace', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: true, workspace: WORKSPACE.id, paths: ['a.ts'] });

    expect(
      FILE_TREE_CANCEL_CUT.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'b.ts' }] }),
    ).toBe(true);
  });

  test('disables copy', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: false, workspace: WORKSPACE.id, paths: ['a.ts'] });

    expect(
      FILE_TREE_CANCEL_CUT.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a.ts' }] }),
    ).toBe(false);
  });

  test('disables cut of other workspace', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: true, workspace: { ...WORKSPACE.id, workspace: 'x' }, paths: ['a.ts'] });

    expect(
      FILE_TREE_CANCEL_CUT.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a.ts' }] }),
    ).toBe(false);
  });

  test('disables empty clipboard', () => {
    const application = builtInApplication();

    expect(
      FILE_TREE_CANCEL_CUT.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a.ts' }] }),
    ).toBe(false);
  });
});

describe('FILE_TREE_PASTE', () => {
  test('opens dialog with folder of selection', () => {
    const application = builtInApplication();
    const open = vi.spyOn(application.fileTree.pasteDialog, 'openWithPayload');
    const clipboard = { cut: true, workspace: WORKSPACE.id, paths: ['a.ts'] };
    application.fileTree.clipboard.set(clipboard);

    FILE_TREE_PASTE.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/lib/' }] });
    FILE_TREE_PASTE.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/main.ts' }] });
    FILE_TREE_PASTE.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'README.md' }] });
    FILE_TREE_PASTE.run(application, { workspace: WORKSPACE, entries: [] });

    expect(open.mock.calls).toEqual([
      [{ workspace: WORKSPACE, folder: 'src/lib/', clipboard }],
      [{ workspace: WORKSPACE, folder: 'src/', clipboard }],
      [{ workspace: WORKSPACE, folder: '', clipboard }],
      [{ workspace: WORKSPACE, folder: '', clipboard }],
    ]);
  });

  test('enables empty selection', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: false, workspace: WORKSPACE.id, paths: ['a.ts'] });

    expect(FILE_TREE_PASTE.enabled?.(application, { workspace: WORKSPACE, entries: [] })).toBe(true);
  });

  test('enables clipboard of same workspace', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: false, workspace: WORKSPACE.id, paths: ['a.ts'] });

    expect(FILE_TREE_PASTE.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/' }] })).toBe(
      true,
    );
  });

  test('disables empty clipboard', () => {
    const application = builtInApplication();

    expect(FILE_TREE_PASTE.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/' }] })).toBe(
      false,
    );
  });

  test('disables clipboard of other workspace', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: false, workspace: { ...WORKSPACE.id, workspace: 'x' }, paths: ['a.ts'] });

    expect(FILE_TREE_PASTE.enabled?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/' }] })).toBe(
      false,
    );
  });

  test('disables several paths', () => {
    const application = builtInApplication();
    application.fileTree.clipboard.set({ cut: false, workspace: WORKSPACE.id, paths: ['a.ts'] });

    expect(
      FILE_TREE_PASTE.enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'a' }, { relativePath: 'b' }],
      }),
    ).toBe(false);
  });
});

describe('FILE_TREE_NEW_FILE', () => {
  test('opens dialog with folder of selection', () => {
    const application = builtInApplication();
    const open = vi.spyOn(application.fileTree.newDialog, 'openWithPayload');

    FILE_TREE_NEW_FILE.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/lib/' }] });
    FILE_TREE_NEW_FILE.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/main.ts' }] });
    FILE_TREE_NEW_FILE.run(application, { workspace: WORKSPACE, entries: [] });

    expect(open.mock.calls).toEqual([
      [{ workspace: WORKSPACE, folder: 'src/lib/', kind: 'file' }],
      [{ workspace: WORKSPACE, folder: 'src/', kind: 'file' }],
      [{ workspace: WORKSPACE, folder: '', kind: 'file' }],
    ]);
  });

  test('disables several paths', () => {
    const application = builtInApplication();

    expect(
      FILE_TREE_NEW_FILE.enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'a' }, { relativePath: 'b' }],
      }),
    ).toBe(false);
  });
});

describe('FILE_TREE_NEW_FOLDER', () => {
  test('opens dialog with folder of selection', () => {
    const application = builtInApplication();
    const open = vi.spyOn(application.fileTree.newDialog, 'openWithPayload');

    FILE_TREE_NEW_FOLDER.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/main.ts' }] });

    expect(open).toHaveBeenCalledExactlyOnceWith({ workspace: WORKSPACE, folder: 'src/', kind: 'folder' });
  });

  test('disables several paths', () => {
    const application = builtInApplication();

    expect(
      FILE_TREE_NEW_FOLDER.enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'a' }, { relativePath: 'b' }],
      }),
    ).toBe(false);
  });
});

describe('FILE_TREE_RENAME', () => {
  test('marks path renaming', () => {
    const application = builtInApplication();

    FILE_TREE_RENAME.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/' }] });

    expect(application.fileTree.renaming.peek()).toEqual({ workspace: WORKSPACE.id, path: 'src/' });
  });

  test('disables several paths', () => {
    const application = builtInApplication();

    expect(
      FILE_TREE_RENAME.enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'a' }, { relativePath: 'b' }],
      }),
    ).toBe(false);
  });

  test('hides empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_RENAME.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_DELETE', () => {
  test('opens dialog with selection', () => {
    const application = builtInApplication();
    const open = vi.spyOn(application.fileTree.deleteDialog, 'openWithPayload');
    const selection = { workspace: WORKSPACE, entries: [{ relativePath: 'a' }, { relativePath: 'b/' }] };

    FILE_TREE_DELETE.run(application, selection);

    expect(open).toHaveBeenCalledExactlyOnceWith(selection);
  });

  test('disables empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_DELETE.enabled?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });

  test('hides empty selection', () => {
    const application = builtInApplication();

    expect(FILE_TREE_DELETE.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_OPEN_FILE_MANAGER', () => {
  test('shows path', () => {
    const application = builtInApplication();
    const showPath = vi.spyOn(application.platform, 'showPath').mockResolvedValue();

    FILE_TREE_OPEN_FILE_MANAGER.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/lib/' }] });
    FILE_TREE_OPEN_FILE_MANAGER.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/main.ts' }] });

    expect(showPath.mock.calls).toEqual([['/p/w/src/lib'], ['/p/w/src/main.ts']]);
  });

  test('joins with backslash on backslashed workspace', () => {
    const application = builtInApplication();
    const showPath = vi.spyOn(application.platform, 'showPath').mockResolvedValue();
    const workspace = { ...WORKSPACE, absolutePath: 'C:\\p\\w\\' };

    FILE_TREE_OPEN_FILE_MANAGER.run(application, { workspace, entries: [{ relativePath: 'src/main.ts' }] });

    expect(showPath).toHaveBeenCalledExactlyOnceWith('C:\\p\\w\\src\\main.ts');
  });

  test('disables several paths', () => {
    const application = builtInApplication();

    expect(
      FILE_TREE_OPEN_FILE_MANAGER.enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'a' }, { relativePath: 'b' }],
      }),
    ).toBe(false);
  });

  test('hides empty selection', () => {
    vi.stubGlobal('window', { bridge: { window: { showPath: async () => {} } } });
    const application = builtInApplication();

    expect(
      FILE_TREE_OPEN_FILE_MANAGER.shown?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a' }] }),
    ).toBe(true);
    expect(FILE_TREE_OPEN_FILE_MANAGER.shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });
});

describe('FILE_TREE_GO_TO_LINK_TARGET', () => {
  const LINK = { relativePath: 'link', targetAbsolutePath: '/p/w/src/a.ts' };

  test('shows for single link only', () => {
    const application = builtInApplication();
    const { shown } = FILE_TREE_GO_TO_LINK_TARGET;

    expect(shown?.(application, { workspace: WORKSPACE, entries: [LINK] })).toBe(true);
    expect(shown?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a.ts' }] })).toBe(false);
    expect(shown?.(application, { workspace: WORKSPACE, entries: [LINK, LINK] })).toBe(false);
    expect(shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
  });

  test('enables for target in workspace only', () => {
    const application = builtInApplication();
    const { enabled } = FILE_TREE_GO_TO_LINK_TARGET;

    expect(enabled?.(application, { workspace: WORKSPACE, entries: [LINK] })).toBe(true);
    expect(
      enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'link', targetAbsolutePath: '/p/west/a.ts' }],
      }),
    ).toBe(false);
    expect(
      enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'link/', targetAbsolutePath: '/p/w' }],
      }),
    ).toBe(false);
  });

  test('reveals file target', () => {
    const application = builtInApplication();
    const reveal = vi.spyOn(application.fileTree, 'reveal').mockResolvedValue(true);

    expect(FILE_TREE_GO_TO_LINK_TARGET.run(application, { workspace: WORKSPACE, entries: [LINK] })).toBe(true);

    expect(reveal).toHaveBeenCalledExactlyOnceWith(WORKSPACE.id, 'src/a.ts');
  });

  test('reveals folder target', () => {
    const application = builtInApplication();
    const reveal = vi.spyOn(application.fileTree, 'reveal').mockResolvedValue(true);

    FILE_TREE_GO_TO_LINK_TARGET.run(application, {
      workspace: WORKSPACE,
      entries: [{ relativePath: 'link/', targetAbsolutePath: '/p/w/src/lib' }],
    });

    expect(reveal).toHaveBeenCalledExactlyOnceWith(WORKSPACE.id, 'src/lib/');
  });

  test('reports target that file tree lacks', async () => {
    const application = builtInApplication();
    vi.spyOn(application.fileTree, 'reveal').mockResolvedValue(false);
    const add = vi.spyOn(toast, 'add');

    FILE_TREE_GO_TO_LINK_TARGET.run(application, { workspace: WORKSPACE, entries: [LINK] });

    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledExactlyOnceWith({ type: 'error', title: '“a.ts” is not shown in the file tree' }),
    );
  });

  test('reports failed reveal', async () => {
    const application = builtInApplication();
    vi.spyOn(application.fileTree, 'reveal').mockRejectedValue(new Error('unreachable'));
    const add = vi.spyOn(toast, 'add');

    FILE_TREE_GO_TO_LINK_TARGET.run(application, { workspace: WORKSPACE, entries: [LINK] });

    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledExactlyOnceWith({
        type: 'error',
        title: 'Revealing “a.ts” failed',
        description: 'unreachable',
      }),
    );
  });
});

describe('FILE_TREE_OPEN_TERMINAL', () => {
  test('shows for selection in present workspace only', () => {
    const application = builtInApplication();
    const { shown } = FILE_TREE_OPEN_TERMINAL;

    expect(shown?.(application, { workspace: WORKSPACE, entries: [{ relativePath: 'a' }] })).toBe(true);
    expect(shown?.(application, { workspace: WORKSPACE, entries: [] })).toBe(false);
    expect(
      shown?.(application, { workspace: { ...WORKSPACE, state: 'missing' }, entries: [{ relativePath: 'a' }] }),
    ).toBe(false);
  });

  test('disables several paths', () => {
    const application = builtInApplication();

    expect(
      FILE_TREE_OPEN_TERMINAL.enabled?.(application, {
        workspace: WORKSPACE,
        entries: [{ relativePath: 'a' }, { relativePath: 'b' }],
      }),
    ).toBe(false);
  });

  test('opens terminal along bottom in folder, or in file folder', () => {
    const application = builtInApplication();
    const addTerminal = vi.fn().mockResolvedValue(null);
    application.docks.active = { workspaceId: WORKSPACE.id, panels: [], addTerminal } as never;

    for (const relativePath of ['src/lib/', 'src/main.ts', 'main.ts']) {
      expect(FILE_TREE_OPEN_TERMINAL.run(application, { workspace: WORKSPACE, entries: [{ relativePath }] })).toBe(
        true,
      );
    }

    expect(addTerminal.mock.calls.map(([options]) => options.cwd)).toEqual(['src/lib', 'src', '']);
    expect(addTerminal.mock.calls.map(([, placement]) => placement)).toEqual(Array(3).fill({ edge: 'bottom' }));
  });

  test('returns false for workspace that is not shown', () => {
    const application = builtInApplication();
    const addTerminal = vi.fn().mockResolvedValue(null);
    application.docks.active = {
      workspaceId: { ...WORKSPACE.id, workspace: 'other' },
      panels: [],
      addTerminal,
    } as never;

    expect(
      FILE_TREE_OPEN_TERMINAL.run(application, { workspace: WORKSPACE, entries: [{ relativePath: 'src/' }] }),
    ).toBe(false);
    expect(addTerminal).not.toHaveBeenCalled();
  });
});
