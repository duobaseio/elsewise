import type { Platform } from '@elsewise/components/lib/platform';
import { type Command, DEFAULT_COMMAND_GROUPS, type EditorCommand, Keymap, type Keys } from '@elsewise/frontend-plugin';
import { EMPTY_KEYMAP } from '@test/commands';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ApplicationKeymap } from '@/command/keymap/application-keymap';

// Returns an editor command for each id in `keys`, with those default keys.
function editor(keys: Record<string, Keys>): EditorCommand[] {
  return Object.entries(keys).map(([id, defaultKeys]) => ({
    id,
    label: id,
    scope: 'editor',
    group: DEFAULT_COMMAND_GROUPS.editor.id,
    defaultKeys,
    run: () => true,
  }));
}

// Returns the keymap of `commands` under `keymap` on `platform`.
function created(
  commands: readonly Command[],
  keymap: Keymap = EMPTY_KEYMAP,
  platform: Platform = 'linux',
): ApplicationKeymap {
  return new ApplicationKeymap(keymap, commands, platform);
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('commands', () => {
  test('uses default keys without entry', () => {
    const keymap = created(editor({ rename: ['Shift-F6'], format: ['Mod-l'] }), {
      name: 'Eclipse',
      keys: { rename: ['Alt-r', 'Mod-Shift-r'] },
    });

    expect(keymap.commands.get('rename')).toEqual(['Alt-r', 'Mod-Shift-r']);
    expect(keymap.commands.get('format')).toEqual(['Mod-l']);
  });

  test('lists keys of every command', () => {
    const keymap = created(editor({ rename: ['Mod-r', 'Cmd-L'], save: [] }));

    expect(keymap.name).toBe(EMPTY_KEYMAP.name);
    expect(keymap.commands).toEqual(
      new Map([
        ['rename', ['Mod-r', 'Cmd-L']],
        ['save', []],
      ]),
    );
  });

  test('prefers platform slot over key', () => {
    const keys: Keys = [{ key: 'Mod-r', mac: 'Cmd-Alt-r', windows: 'Ctrl-Alt-r' }, 'F2'];
    const expected = { mac: ['Cmd-Alt-r', 'F2'], windows: ['Ctrl-Alt-r', 'F2'], linux: ['Mod-r', 'F2'] } as const;

    for (const platform of ['mac', 'windows', 'linux'] as const) {
      expect(created(editor({ rename: keys }), EMPTY_KEYMAP, platform).commands.get('rename')).toEqual(
        expected[platform],
      );
      expect(
        created(editor({ rename: [] }), { name: 'Eclipse', keys: { rename: keys } }, platform).commands.get('rename'),
      ).toEqual(expected[platform]);
    }
  });

  test('skips platform key without slot for platform', () => {
    const keys: Keys = ['Mod-x', { windows: 'Shift-Delete', linux: 'Shift-Delete' }];

    expect(created(editor({ cut: keys }), EMPTY_KEYMAP, 'mac').commands.get('cut')).toEqual(['Mod-x']);
    expect(created(editor({ cut: keys }), EMPTY_KEYMAP, 'linux').commands.get('cut')).toEqual([
      'Mod-x',
      'Shift-Delete',
    ]);
  });

  test('uses default keys for invalid entry', () => {
    const keymap = created(
      editor({ rename: ['Shift-F6'] }),
      Keymap.parse({ name: 'Eclipse', keys: { rename: 'Alt-r' } }),
    );

    expect(keymap.commands.get('rename')).toEqual(['Shift-F6']);
  });

  test('unbinds on empty array', () => {
    const keymap = created(editor({ rename: ['Shift-F6'] }), { name: 'Eclipse', keys: { rename: [] } });

    expect(keymap.commands.get('rename')).toEqual([]);
    expect(keymap.keys.editor.size).toBe(0);
  });

  test('skips invalid key', () => {
    const keymap = created(editor({ rename: ['Hyper-r', 'Shift-F6'] }));

    expect(keymap.commands.get('rename')).toEqual(['Shift-F6']);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain('Hyper-r');
  });

  test('ignores entry for unknown command', () => {
    const keymap = created(editor({ rename: ['Mod-r'] }), { name: 'Eclipse', keys: { unknown: ['Mod-u'] } });

    expect(keymap.commands.has('unknown')).toBe(false);
    expect([...keymap.keys.editor]).toEqual([['Ctrl-r', ['rename']]]);
  });
});

describe('keys', () => {
  test('resolves Mod per platform', () => {
    expect([...created(editor({ rename: ['Mod-r'] }), EMPTY_KEYMAP, 'mac').keys.editor]).toEqual([
      ['Meta-r', ['rename']],
    ]);
    expect([...created(editor({ rename: ['Mod-r'] })).keys.editor]).toEqual([['Ctrl-r', ['rename']]]);
  });

  test('lists later-added command first', () => {
    expect(created(editor({ first: ['Mod-r'], second: ['Ctrl-r'] })).keys.editor.get('Ctrl-r')).toEqual([
      'second',
      'first',
    ]);
  });

  test('separates scopes', () => {
    const keymap = created([
      ...editor({ rename: ['Mod-r'] }),
      {
        id: 'settings',
        label: 'Settings',
        scope: 'application',
        group: DEFAULT_COMMAND_GROUPS.application.id,
        defaultKeys: ['Mod-,'],
        run: () => true,
      },
      {
        id: 'project',
        label: 'Project',
        scope: 'project',
        group: DEFAULT_COMMAND_GROUPS.application.id,
        defaultKeys: ['Mod-r'],
        run: () => true,
      },
      {
        id: 'workspace',
        label: 'Workspace',
        scope: 'workspace',
        group: DEFAULT_COMMAND_GROUPS.application.id,
        defaultKeys: ['Mod-r'],
        run: () => true,
      },
    ]);

    expect([...keymap.keys.editor]).toEqual([['Ctrl-r', ['rename']]]);
    expect([...keymap.keys.application]).toEqual([['Ctrl-,', ['settings']]]);
    expect([...keymap.keys.project]).toEqual([['Ctrl-r', ['project']]]);
    expect([...keymap.keys.workspace]).toEqual([['Ctrl-r', ['workspace']]]);
  });
});
