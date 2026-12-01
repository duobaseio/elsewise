import { type Extension, Facet } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type {
  Commands,
  ContextMenuGroup,
  Disposable,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSubmenuItem,
  Editor,
  EditorDocument,
  EditorToolbarItem,
  Scope,
} from '@elsewise/frontend-plugin';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { GroupSet } from '@/collections/group-set';
import type { DiffManager } from '@/diff/diff-manager';
import { DEFAULT_CONTEXT_MENU } from '@/editor/context-menu/default-context-menu';
import { DEFAULT_DIFF_MENU } from '@/editor/diff/default-diff-menu';
import { EDITOR_DIFF } from '@/editor/diff/diff';
import { LanguageManager } from '@/editor/language-manager';

/**
 * The commands that an editor runs.
 */
export const COMMANDS = Facet.define<Commands, Commands | null>({ combine: (values) => values[0] ?? null });

/**
 * The code editor as plugins see it.
 */
export class EditorManager implements Editor {
  readonly languages = new LanguageManager(() => this.notify());
  private readonly listeners = new Set<() => void>();
  private current: EditorView | null = null;
  private addedExtensions: readonly (readonly (Extension | ((document: EditorDocument) => Extension))[])[] = [];
  private currentExtensions: readonly (Extension | ((document: EditorDocument) => Extension))[] = [];
  private readonly diffMenus = new GroupSet<DropdownMenuItem | DropdownMenuSubmenuItem>(
    DEFAULT_DIFF_MENU,
    () => this.notify(),
    'Diff menu',
  );
  private readonly contextMenus = new GroupSet(DEFAULT_CONTEXT_MENU, () => this.notify(), 'Context menu');
  private addedToolbarItems: readonly (readonly EditorToolbarItem[])[] = [];
  private currentToolbarItems: readonly EditorToolbarItem[] = [];

  constructor(private readonly diffs: DiffManager) {}

  get active(): EditorView | null {
    return this.current;
  }

  /**
   * Makes `view` the active editor.
   */
  activate(view: EditorView): void {
    if (this.current !== view) {
      this.current = view;
      this.notify();
    }
  }

  /**
   * Makes the active editor null if it is `view`.
   */
  deactivate(view: EditorView): void {
    if (this.current === view) {
      this.current = null;
      this.notify();
    }
  }

  diff(view: EditorView): string | null {
    return view.state.facet(EDITOR_DIFF)?.source ?? null;
  }

  setDiff(view: EditorView, id: string | null): void {
    const diff = view.state.facet(EDITOR_DIFF);
    if (diff !== null && (id === null || this.diffs.get(id) !== null)) {
      diff.source = id;
    }
  }

  get extensions(): readonly (Extension | ((document: EditorDocument) => Extension))[] {
    return this.currentExtensions;
  }

  addExtensions(scope: Scope, extensions: readonly (Extension | ((document: EditorDocument) => Extension))[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...extensions];
    this.addedExtensions = [...this.addedExtensions, added];
    this.currentExtensions = this.addedExtensions.flat();
    this.notify();
    scope.add(() => {
      this.addedExtensions = this.addedExtensions.filter((other) => other !== added);
      this.currentExtensions = this.addedExtensions.flat();
      this.notify();
    });
  }

  /**
   * The diff menu's groups, one per id, in order of first addition.
   */
  get diffMenu(): readonly DropdownMenuGroup[] {
    return this.diffMenus.groups;
  }

  addDiffMenu(scope: Scope, groups: readonly DropdownMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.diffMenus.add(groups));
  }

  /**
   * The context menu's deduplicated groups, one per id, in order of first addition.
   */
  get contextMenu(): readonly ContextMenuGroup[] {
    return this.contextMenus.groups;
  }

  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.contextMenus.add(groups));
  }

  /**
   * The toolbar items that plugins added, in order of addition.
   */
  get toolbarItems(): readonly EditorToolbarItem[] {
    return this.currentToolbarItems;
  }

  addToolbarItems(scope: Scope, items: readonly EditorToolbarItem[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...items];
    this.addedToolbarItems = [...this.addedToolbarItems, added];
    this.currentToolbarItems = this.addedToolbarItems.flat();
    this.notify();
    scope.add(() => {
      this.addedToolbarItems = this.addedToolbarItems.filter((other) => other !== added);
      this.currentToolbarItems = this.addedToolbarItems.flat();
      this.notify();
    });
  }

  /**
   * Registers a `listener` that is called when something is added or removed, or the active editor changes.
   *
   * Returns a disposable that unregisters the `listener`.
   */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Editor listener failed', error);
      }
    }
  }
}

/**
 * Returns the code editor as plugins see it.
 */
export function useEditorManager(): EditorManager;
export function useEditorManager<T>(select: (editor: EditorManager) => T): T;
export function useEditorManager<T>(select?: (editor: EditorManager) => T): EditorManager | T {
  const editor = useApplicationManager().editor;
  const subscribe = useCallback((listener: () => void) => editor.onChange(listener), [editor]);
  return useSyncExternalStore(subscribe, () => (select === undefined ? editor : select(editor)));
}
