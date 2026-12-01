/**
 * The built-in groups and items of the editor's diff menu, from which a document is diffed against a source.
 */
export const DEFAULT_EDITOR_DIFF_MENU = {
  git: { id: '@elsewise/editor/diff-menu/git', order: 10, items: { unstaged: 10, uncommitted: 20, branch: 30 } },
} as const;

/**
 * The built-in groups and items of the menu from which a project is added to a daemon.
 */
export const DEFAULT_PROJECT_SOURCE_MENU = {
  add: { id: '@elsewise/project/source-menu/add', order: 10, items: { new: 10, import: 20 } },
} as const;

/**
 * A group of items in a dropdown menu, separated from other groups.
 *
 * Groups with the same id are merged. `order` and `in` use the first defined values.
 */
export interface DropdownMenuGroup {
  /**
   * The id of this group, e.g. `DEFAULT_EDITOR_DIFF_MENU.git.id`.
   */
  readonly id: string;

  /**
   * The order of this group in the menu, shown lowest first and by id when equal. Groups without one are shown last.
   *
   * A differing order added later is ignored.
   */
  readonly order?: number;

  /**
   * The id of the submenu this group is in, or none for the menu itself.
   *
   * A differing submenu added later is ignored.
   *
   * See {@link DropdownMenuSubmenuItem} for opening a submenu.
   */
  readonly in?: string;

  /**
   * The items in this group.
   */
  readonly items: readonly (DropdownMenuItem | DropdownMenuSubmenuItem)[];
}

/**
 * An item that selects what `value` names, e.g. a source.
 *
 * The item is hidden when nothing has `value`.
 */
export interface DropdownMenuItem {
  /**
   * The order of this item in its group, shown lowest first and by label when equal. Items without one are shown last.
   */
  readonly order?: number;

  /**
   * The label shown. Defaults to the label of what `value` names.
   */
  readonly label?: string;

  /**
   * The id of what the item selects. The menu defines what it names, e.g. a `DiffSource` in the editor's diff menu.
   */
  readonly value: string;
}

/**
 * An item that opens a submenu.
 *
 * The submenu shows the groups whose `in` is the item's `submenu`. The item is hidden when none of them has an item to
 * show.
 */
export interface DropdownMenuSubmenuItem {
  /**
   * The order of this item in its group, shown lowest first and by label when equal. Items without one are shown last.
   */
  readonly order?: number;

  /**
   * The label shown.
   *
   * It is possible for there to be multiple submenu items with different labels in different groups.
   */
  readonly label: string;

  /**
   * The id of the submenu it opens, namespaced by the plugin's, e.g. `@example/plugin/snapshots`.
   *
   * See {@link DropdownMenuGroup.in} for adding a group to it.
   */
  readonly submenu: string;
}
