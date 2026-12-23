import type { Extension } from '@codemirror/state';
import type { Keymap } from '@elsewise/frontend-plugin';
import type { CommandManager } from '@/command/command-manager';
import { editorKeymap } from '@/command/keymap/keymap';
import { COMMANDS } from '@/editor/editor-manager';
import { testApplication } from './application';

// A keymap without entries, so every command keeps its default keys.
export const EMPTY_KEYMAP: Keymap = { name: 'Empty', keys: {} };

export function commandsExtension(commands: CommandManager = testApplication().commands): Extension {
  return [editorKeymap(commands, commands.keymap.get().keys.editor), COMMANDS.of(commands)];
}
