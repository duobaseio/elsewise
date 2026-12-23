import { Facet } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type {
  Commands,
  ContextMenuGroup,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSubmenuItem,
  Editor,
  EditorExtension,
  EditorToolbarItem,
  ReadonlySignal,
  Scope,
  Signal,
} from '@elsewise/frontend-plugin';
import { computed, observable } from 'mobx';
import { useApplicationManager } from '@/application-context';
import { GroupSet } from '@/collection/group-set';
import type { DiffManager } from '@/diff/diff-manager';
import { DEFAULT_CONTEXT_MENU } from '@/editor/context-menu/default-context-menu';
import { DEFAULT_DIFF_MENU } from '@/editor/diff/default-diff-menu';
import { EDITOR_DIFF } from '@/editor/diff/diff';
import { LanguageManager } from '@/editor/language-manager';
import { useSignal } from '@/signals';

/**
 * The commands that an editor runs.
 */
export const COMMANDS = Facet.define<Commands, Commands | null>({ combine: (values) => values[0] ?? null });

/**
 * The code editor as plugins see it.
 */
export class EditorManager implements Editor {
  readonly languages = new LanguageManager();
  readonly extensions: ReadonlySignal<readonly EditorExtension[]> = computed(() => this.#addedExtensions.get().flat(), {
    keepAlive: true,
  });
  readonly toolbarItems: ReadonlySignal<readonly EditorToolbarItem[]> = computed(
    () => this.#addedToolbarItems.get().flat(),
    {
      keepAlive: true,
    },
  );
  readonly active: Signal<EditorView | null> = observable.box<EditorView | null>(null, { deep: false });
  readonly #addedExtensions = observable.box<readonly (readonly EditorExtension[])[]>([], { deep: false });
  readonly #diffMenus = new GroupSet<DropdownMenuItem | DropdownMenuSubmenuItem>(DEFAULT_DIFF_MENU, 'Diff menu');
  readonly #contextMenus = new GroupSet(DEFAULT_CONTEXT_MENU, 'Context menu');
  readonly #addedToolbarItems = observable.box<readonly (readonly EditorToolbarItem[])[]>([], { deep: false });
  readonly #diffs: DiffManager;

  constructor(diffs: DiffManager) {
    this.#diffs = diffs;
  }

  diff(view: EditorView): string | null {
    return view.state.facet(EDITOR_DIFF)?.source ?? null;
  }

  setDiff(view: EditorView, id: string | null): void {
    const diff = view.state.facet(EDITOR_DIFF);
    if (diff !== null && (id === null || this.#diffs.sources.get().some((source) => source.id === id))) {
      diff.source = id;
    }
  }

  addExtensions(scope: Scope, extensions: readonly EditorExtension[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...extensions];
    this.#addedExtensions.set([...this.#addedExtensions.get(), added]);
    scope.add(() => {
      this.#addedExtensions.set(this.#addedExtensions.get().filter((other) => other !== added));
    });
  }

  /**
   * The diff menu's groups, one per id, in order of first addition.
   */
  get diffMenu(): ReadonlySignal<readonly DropdownMenuGroup[]> {
    return this.#diffMenus.groups;
  }

  addDiffMenu(scope: Scope, groups: readonly DropdownMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#diffMenus.add(groups));
  }

  /**
   * The context menu's deduplicated groups, one per id, in order of first addition.
   */
  get contextMenu(): ReadonlySignal<readonly ContextMenuGroup[]> {
    return this.#contextMenus.groups;
  }

  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#contextMenus.add(groups));
  }

  addToolbarItems(scope: Scope, items: readonly EditorToolbarItem[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...items];
    this.#addedToolbarItems.set([...this.#addedToolbarItems.get(), added]);
    scope.add(() => {
      this.#addedToolbarItems.set(this.#addedToolbarItems.get().filter((other) => other !== added));
    });
  }
}

export function useEditor<T>(select: (editor: EditorManager) => ReadonlySignal<T>): T {
  return useSignal(select(useApplicationManager().editor));
}
