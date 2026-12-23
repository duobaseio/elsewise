import { type Extension, Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { isEqual } from '@elsewise/core';
import {
  BundledKeymap,
  DEFAULT_COMMANDS,
  DEFAULT_FRONTEND_SETTINGS,
  type FileTreeSelection,
  Keymap,
  type KeymapId,
  type Project,
  type TerminalView,
  type Workspace,
} from '@elsewise/frontend-plugin';
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import type { ITerminalAddon, Terminal } from '@xterm/xterm';
import { useMemo, useReducer, useRef } from 'react';
import { useApplicationManager } from '@/application-context';
import { KeyedMap } from '@/collection/keyed-map';
import { type CommandManager, isWorkspace } from '@/command/command-manager';
import elsewise from '@/command/keymap/bundled/elsewise.json';
import { eventKeys } from '@/command/keymap/keys';
import { type Plugin, useInstalledPlugins } from '@/plugins/plugin-store';
import { useFrontendSettings, useUpdateFrontendSettings } from '@/settings/settings';

// Commands that still run when their keybindings are pressed while a terminal has focus.
// TODO: Let users and plugins change the list once we implement it in terminal settings.
const TERMINAL_ALLOWED_COMMANDS: readonly string[] = [DEFAULT_COMMANDS.panel.view.close];

export interface LoadedKeymap {
  readonly id: KeymapId;
  readonly keymap: Keymap;
}

/**
 * Changes the selected keymap's keys, and steps back and forth through the changes.
 */
export interface KeymapChanges {
  /**
   * Applies `update` to the keys.
   */
  update: (update: (keys: Keymap['keys']) => Keymap['keys']) => void;

  /**
   * Steps back through the changes.
   */
  undo: () => void;

  /**
   * Steps forward through the undone changes.
   */
  redo: () => void;

  /**
   * Whether there is a change to undo.
   */
  canUndo: boolean;

  /**
   * Whether there is an undone change to redo.
   */
  canRedo: boolean;
}

/**
 * A keymap's keys, with the keys before each change and after each undo, newest last.
 */
interface Changes {
  keys: Keymap['keys'];
  past: readonly Keymap['keys'][];
  future: readonly Keymap['keys'][];
}

/**
 * The changes of the keymap they were taken from.
 */
type History = Omit<Changes, 'keys'> & { keymap: KeymapId };

const BUNDLED_KEYMAPS: ReadonlyMap<KeymapId, Keymap> = new KeyedMap(
  keyOf,
  Object.entries(import.meta.glob<unknown>('./bundled/*.json', { eager: true, import: 'default' })).map(
    ([path, content]): [KeymapId, Keymap] => [
      { source: 'elsewise', id: BundledKeymap.parse(path.slice('./bundled/'.length, -'.json'.length)) },
      Keymap.parse(content),
    ],
  ),
);

const ELSEWISE: LoadedKeymap = { id: DEFAULT_FRONTEND_SETTINGS.keymap, keymap: Keymap.parse(elsewise) };

/**
 * The user's keymaps, and the ones that could not be read, which it logs.
 */
export const userKeymapsQuery = queryOptions({
  queryKey: ['user-keymaps'],
  queryFn: async () => {
    const keymaps = (await window.bridge?.settings?.userKeymaps()) ?? [];
    for (const keymap of keymaps) {
      if ('error' in keymap) {
        console.error(`Keymap ${keymap.id} failed to load: ${keymap.error}`);
      }
    }
    return keymaps;
  },
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
});

/**
 * Returns the keymap the settings select, falling back to Elsewise's when it is not loaded.
 */
export function useSelectedKeymap(): LoadedKeymap {
  const id = useFrontendSettings(undefined, (settings) => settings.keymap);
  const keymaps = useLoadedKeymaps();
  return useMemo(() => resolveKeymap(keymaps, id), [keymaps, id]);
}

/**
 * Returns Elsewise's keymaps, then the user's and the enabled plugins', leaving out the ones that could not be read.
 */
export function useLoadedKeymaps(): ReadonlyMap<KeymapId, Keymap> {
  const plugins = useInstalledPlugins();
  const user = useSuspenseQuery(userKeymapsQuery).data;

  return useMemo(() => loadedKeymaps(user, plugins), [plugins, user]);
}

// TODO: Move into CommandManager once it derives the selected keymap, and have useLoadedKeymaps read the manager.
/**
 * Returns Elsewise's keymaps, then `user`'s and the enabled `plugins`', leaving out the ones that could not be read.
 */
export function loadedKeymaps(
  user: readonly ({ readonly id: string; readonly keymap: Keymap } | { readonly id: string; readonly error: string })[],
  plugins: readonly Plugin[],
): ReadonlyMap<KeymapId, Keymap> {
  const keymaps = new KeyedMap(keyOf, BUNDLED_KEYMAPS);

  for (const entry of user) {
    if (!('error' in entry)) {
      keymaps.set({ source: 'user', id: entry.id }, entry.keymap);
    }
  }

  for (const plugin of plugins) {
    if (plugin.status === 'enabled') {
      for (const { id, keymap } of plugin.keymaps) {
        keymaps.set({ source: 'plugin', plugin: plugin.id, id }, keymap);
      }
    }
  }
  return keymaps;
}

/**
 * Returns the selected keymap's changes.
 */
export function useUpdateKeymap(): KeymapChanges {
  const selected = useFrontendSettings(undefined, (settings) => settings.keymap);
  const keymaps = useLoadedKeymaps();
  const client = useQueryClient();
  const { settings } = useApplicationManager();
  const copy = useCopyKeymap();

  const save = useSaveKeymap();

  const history = useRef<History>({ keymap: selected, past: [], future: [] });
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  // The history starts over when another keymap is selected, other than the copy an edit selects.
  if (!isEqual(history.current.keymap, selected)) {
    history.current = { keymap: selected, past: [], future: [] };
  }

  const write = (change: (changes: Changes) => Changes | undefined) => {
    const id = settings.frontend.get().keymap;
    const user =
      id.source === 'user'
        ? client.getQueryData(userKeymapsQuery.queryKey)?.find((entry) => entry.id === id.id)
        : undefined;
    const keymap = user !== undefined && 'keymap' in user ? user.keymap : resolveKeymap(keymaps, id).keymap;

    const { past, future } = isEqual(history.current.keymap, id) ? history.current : { past: [], future: [] };
    const next = change({ keys: keymap.keys, past, future });
    if (next === undefined) {
      return;
    }

    if (user !== undefined && 'keymap' in user) {
      const changed = { ...keymap, keys: next.keys };
      void client.cancelQueries(userKeymapsQuery);
      client.setQueryData(userKeymapsQuery.queryKey, (entries) =>
        entries?.map((entry) => (entry.id === user.id ? { id: user.id, keymap: changed } : entry)),
      );
      save(user.id, changed);
      history.current = { keymap: id, past: next.past, future: next.future };
    } else {
      const copied = copy({ ...keymap, keys: next.keys });
      history.current = { keymap: { source: 'user', id: copied }, past: next.past, future: next.future };
    }
    rerender();
  };

  return {
    update: (update) => write(({ keys, past }) => ({ keys: update(keys), past: [...past, keys], future: [] })),
    undo: () =>
      write(({ keys, past, future }) => {
        const last = past.at(-1);
        return last === undefined ? undefined : { keys: last, past: past.slice(0, -1), future: [...future, keys] };
      }),
    redo: () =>
      write(({ keys, past, future }) => {
        const last = future.at(-1);
        return last === undefined ? undefined : { keys: last, past: [...past, keys], future: future.slice(0, -1) };
      }),
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
  };
}

/**
 * Resolves the `id`'s keymap, falling back to Elsewise's if it is not among `keymaps`.
 */
export function resolveKeymap(keymaps: ReadonlyMap<KeymapId, Keymap>, id: KeymapId): LoadedKeymap {
  const keymap = keymaps.get(id);
  return keymap === undefined ? ELSEWISE : { id, keymap };
}

/**
 * Returns a function that copies `keymap` to the user's keymaps and selects the copy. It returns the copy's id.
 *
 * The copy is named `<name> copy`, numbered if the name or id is taken, e.g. `Elsewise copy (1)`.
 */
export function useCopyKeymap(): (keymap: Keymap) => string {
  const client = useQueryClient();
  const updateSettings = useUpdateFrontendSettings();
  const save = useSaveKeymap();

  return (keymap) => {
    const entries = client.getQueryData(userKeymapsQuery.queryKey) ?? [];
    const baseName = `${keymap.name} copy`;
    const baseId = baseName
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^[^a-z0-9]+|-+$/g, '');
    let name = baseName;
    let id = baseId;

    // Ids are compared ignoring case, as macOS ignores case in file names.
    for (
      let number = 1;
      entries.some((entry) => entry.id.toLowerCase() === id || ('keymap' in entry && entry.keymap.name === name));
      number++
    ) {
      name = `${baseName} (${number})`;
      id = `${baseId}-${number}`;
    }

    const copy: Keymap = { ...keymap, name };
    void client.cancelQueries(userKeymapsQuery);
    client.setQueryData(userKeymapsQuery.queryKey, (current) => [...(current ?? []), { id, keymap: copy }]);
    save(id, copy);
    updateSettings((settings) => ({ ...settings, keymap: { source: 'user', id } }));
    return id;
  };
}

/**
 * Returns a function that renames the user's keymap with `id` to `name`.
 */
export function useRenameKeymap(): (id: string, name: string) => void {
  const client = useQueryClient();
  const save = useSaveKeymap();

  return (id, name) => {
    const entry = client.getQueryData(userKeymapsQuery.queryKey)?.find((entry) => entry.id === id);
    if (entry === undefined || !('keymap' in entry)) {
      return;
    }

    const renamed = { ...entry.keymap, name };
    void client.cancelQueries(userKeymapsQuery);
    client.setQueryData(userKeymapsQuery.queryKey, (entries) =>
      entries?.map((other) => (other.id === id ? { id, keymap: renamed } : other)),
    );
    save(id, renamed);
  };
}

/**
 * Returns a function that deletes the user's keymap with `id` and selects Elsewise's.
 */
export function useDeleteKeymap(): (id: string) => void {
  const client = useQueryClient();
  const updateSettings = useUpdateFrontendSettings();
  const { mutate } = useMutation({
    mutationFn: async (id: string) => window.bridge?.settings?.deleteUserKeymap(id),
    onError: (error: unknown) => {
      console.error('keymap: delete failed', error);
    },
  });

  return (id) => {
    void client.cancelQueries(userKeymapsQuery);
    client.setQueryData(userKeymapsQuery.queryKey, (entries) => entries?.filter((entry) => entry.id !== id));
    mutate(id);
    updateSettings((settings) => ({ ...settings, keymap: DEFAULT_FRONTEND_SETTINGS.keymap }));
  };
}

function useSaveKeymap(): (id: string, keymap: Keymap) => void {
  const { mutate } = useMutation({
    mutationFn: async ({ id, keymap }: { id: string; keymap: Keymap }) =>
      window.bridge?.settings?.setUserKeymap(id, keymap),
    onError: (error: unknown) => {
      console.error('keymap: save failed', error);
    },
  });
  return (id, keymap) => mutate({ id, keymap });
}

function keyOf(id: KeymapId): readonly unknown[] {
  return id.source === 'plugin' ? [id.source, id.plugin, id.id] : [id.source, id.id];
}

/**
 * Runs the application commands bound to the keys pressed in `window`.
 *
 * Returns a disposable that stops it.
 */
export function addApplicationKeys(window: Window, commands: CommandManager): () => void {
  const listener = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) {
      return;
    }

    for (const key of eventKeys(event, PLATFORM)) {
      if (
        commands.keymap
          .get()
          .keys.application.get(key)
          ?.some((id) => commands.run(id))
      ) {
        event.preventDefault();
        return;
      }
    }
  };

  window.addEventListener('keydown', listener);
  return () => window.removeEventListener('keydown', listener);
}

/**
 * Runs the commands of `target`'s scope bound to the key of `event`, pressed in `target`'s sidebar row.
 */
export function runSidebarKeys(commands: CommandManager, target: Project | Workspace, event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) {
    return;
  }

  const keys = isWorkspace(target) ? commands.keymap.get().keys.workspace : commands.keymap.get().keys.project;
  for (const key of eventKeys(event, PLATFORM)) {
    if (keys.get(key)?.some((id) => commands.run(id, target))) {
      event.preventDefault();
      return;
    }
  }
}

/**
 * Runs the panel commands bound to the key of `event`, pressed in the dock, on the active panel.
 */
export function runPanelKeys(commands: CommandManager, event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) {
    return;
  }

  for (const key of eventKeys(event, PLATFORM)) {
    if (
      commands.keymap
        .get()
        .keys.panel.get(key)
        ?.some((id) => commands.run(id))
    ) {
      event.preventDefault();
      return;
    }
  }
}

/**
 * Runs the file tree commands bound to the key of `event`, pressed in a file tree, on `selection`.
 *
 * Does nothing without a selection, or for a key typed into an input, e.g. the tree's search.
 */
export function runFileTreeKeys(commands: CommandManager, selection: FileTreeSelection, event: KeyboardEvent): void {
  const origin = event.composedPath()[0];
  if (
    event.defaultPrevented ||
    event.isComposing ||
    selection.entries.length === 0 ||
    (origin !== undefined && 'tagName' in origin && origin.tagName === 'INPUT')
  ) {
    return;
  }

  for (const key of eventKeys(event, PLATFORM)) {
    if (
      commands.keymap
        .get()
        .keys.fileTree.get(key)
        ?.some((id) => commands.run(id, selection))
    ) {
      event.preventDefault();
      return;
    }
  }
}

/**
 * Returns a keymap that runs the commands bound to `keys` when pressed in an editor.
 *
 * A key that runs no command falls through to the next keymap.
 */
export function editorKeymap(commands: CommandManager, keys: ReadonlyMap<string, readonly string[]>): Extension {
  return Prec.high(
    keymap.of(
      [...keys].map(([key, ids]) => ({
        key,
        run: (view) => ids.some((id) => commands.run(id, view)),
      })),
    ),
  );
}

/**
 * Returns an add-on that runs the terminal commands bound to a key pressed in a terminal.
 *
 * A key that does not run a command is handled by the shell, unless it is bound to an allowed command, which is left
 * to the dock.
 */
export function terminalKeymap(
  commands: CommandManager,
  viewOf: (terminal: Terminal) => TerminalView | null,
): ITerminalAddon {
  return {
    activate(terminal) {
      terminal.attachCustomKeyEventHandler((event) => {
        if (event.type !== 'keydown' || event.isComposing) {
          return true;
        }

        const view = viewOf(terminal);
        for (const key of eventKeys(event, PLATFORM)) {
          if (
            view !== null &&
            commands.keymap
              .get()
              .keys.terminal.get(key)
              ?.some((id) => commands.run(id, view))
          ) {
            // Chromium would also paste on its own paste event, which xterm listens for, so the text would land twice.
            event.preventDefault();
            return false;
          }

          if (
            commands.keymap
              .get()
              .keys.panel.get(key)
              ?.some((id) => TERMINAL_ALLOWED_COMMANDS.includes(id))
          ) {
            return false;
          }
        }
        return true;
      });
    },
    dispose() {},
  };
}
