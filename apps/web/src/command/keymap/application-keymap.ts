import { PLATFORM, type Platform } from '@elsewise/components/lib/platform';
import type { ActiveKeymap, Command, Key, Keymap } from '@elsewise/frontend-plugin';
import { normalizeKey } from '@/command/keymap/keys';

/**
 * The active keymap.
 */
export class ApplicationKeymap implements ActiveKeymap {
  readonly name: string;

  /**
   * The commands and their keys as written.
   */
  readonly commands: ReadonlyMap<string, readonly Key[]>;

  /**
   * The keys as CodeMirror normalizes them for this platform, and their associated commands from the last added to the
   * first.
   */
  readonly keys: Readonly<Record<Command['scope'], ReadonlyMap<string, readonly string[]>>>;

  /**
   * Creates the keys of `commands` under `keymap`.
   */
  constructor(keymap: Keymap, commands: Iterable<Command>, platform: Platform = PLATFORM) {
    const written = new Map<string, readonly string[]>();
    const keys = {
      application: new Map<string, string[]>(),
      project: new Map<string, string[]>(),
      workspace: new Map<string, string[]>(),
      editor: new Map<string, string[]>(),
      terminal: new Map<string, string[]>(),
      fileTree: new Map<string, string[]>(),
      panel: new Map<string, string[]>(),
    };
    for (const command of commands) {
      const entry = Object.hasOwn(keymap.keys, command.id) ? keymap.keys[command.id] : undefined;
      const own: string[] = [];
      for (const binding of entry ?? command.defaultKeys ?? []) {
        const key = typeof binding === 'string' ? binding : (binding[platform] ?? binding.key);
        if (key === undefined) {
          continue;
        }

        const normalized = normalizeKey(key, platform);
        if (normalized === null) {
          console.warn(`Invalid key ${key} of command ${command.id}`);
          continue;
        }

        if (!own.includes(key)) {
          own.push(key);
        }
        const ids = keys[command.scope].get(normalized) ?? [];
        if (!ids.includes(command.id)) {
          keys[command.scope].set(normalized, [command.id, ...ids]);
        }
      }

      written.set(command.id, own);
    }

    this.name = keymap.name;
    this.commands = written;
    this.keys = keys;
  }
}
