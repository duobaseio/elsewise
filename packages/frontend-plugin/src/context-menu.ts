/**
 * The project context menu's built-in groups, submenus and items.
 */
export const DEFAULT_PROJECT_CONTEXT_MENU = {
  workspace: { id: '@elsewise/project/context-menu/workspace', order: 10, items: { new: 10, import: 20 } },
  clipboard: { id: '@elsewise/project/context-menu/clipboard', order: 20, items: { copyPath: 10 } },
  edit: { id: '@elsewise/project/context-menu/edit', order: 30, items: { rename: 10, delete: 20 } },
  open: {
    id: '@elsewise/project/context-menu/open',
    order: 40,
    items: {
      openIn: {
        id: '@elsewise/project/context-menu/open/open-in',
        order: 10,
        groups: {
          apps: {
            id: '@elsewise/project/context-menu/open/open-in/apps',
            order: 10,
            items: { fileManager: 10 },
          },
        },
      },
    },
  },
} as const;

/**
 * The workspace context menu's built-in groups, submenus and items.
 */
export const DEFAULT_WORKSPACE_CONTEXT_MENU = {
  clipboard: { id: '@elsewise/workspace/context-menu/clipboard', order: 10, items: { copyPath: 10 } },
  edit: { id: '@elsewise/workspace/context-menu/edit', order: 20, items: { rename: 10, delete: 20 } },
  status: { id: '@elsewise/workspace/context-menu/status', order: 30, items: { markRead: 10 } },
  open: {
    id: '@elsewise/workspace/context-menu/open',
    order: 40,
    items: {
      openIn: {
        id: '@elsewise/workspace/context-menu/open/open-in',
        order: 10,
        groups: {
          apps: {
            id: '@elsewise/workspace/context-menu/open/open-in/apps',
            order: 10,
            items: { fileManager: 10 },
          },
        },
      },
    },
  },
} as const;

/**
 * The editor context menu's built-in groups, submenus and items.
 */
export const DEFAULT_EDITOR_CONTEXT_MENU = {
  actions: { id: '@elsewise/editor/context-menu/actions', order: 5, items: { show: 10 } },
  clipboard: {
    id: '@elsewise/editor/context-menu/clipboard',
    order: 10,
    items: { cut: 10, copy: 20, paste: 30 },
  },
  navigate: {
    id: '@elsewise/editor/context-menu/navigate',
    order: 20,
    items: { usages: 10, definition: 20 },
  },
  diff: {
    id: '@elsewise/editor/context-menu/diff',
    order: 30,
    items: {
      compare: {
        id: '@elsewise/editor/context-menu/diff/compare',
        order: 10,
        groups: {
          changes: {
            id: '@elsewise/editor/context-menu/diff/compare/changes',
            order: 10,
            items: { unstaged: 10, uncommitted: 20, branch: 30 },
          },
          none: { id: '@elsewise/editor/context-menu/diff/compare/none', order: 20, items: { none: 10 } },
        },
      },
    },
  },
  refactor: { id: '@elsewise/editor/context-menu/refactor', order: 40, items: { rename: 10 } },
  open: {
    id: '@elsewise/editor/context-menu/open',
    order: 50,
    items: {
      openIn: {
        id: '@elsewise/editor/context-menu/open/open-in',
        order: 10,
        groups: {
          views: {
            id: '@elsewise/editor/context-menu/open/open-in/views',
            order: 10,
            items: { fileTree: 10, terminal: 20 },
          },
          apps: {
            id: '@elsewise/editor/context-menu/open/open-in/apps',
            order: 20,
            items: { fileManager: 10 },
          },
        },
      },
    },
  },
} as const;

/**
 * The terminal context menu's built-in groups, submenus and items.
 */
export const DEFAULT_TERMINAL_CONTEXT_MENU = {
  search: { id: '@elsewise/terminal/context-menu/search', order: 10, items: { find: 10 } },
  clipboard: {
    id: '@elsewise/terminal/context-menu/clipboard',
    order: 20,
    items: { copy: 10, paste: 20, selectAll: 30 },
  },
  buffer: { id: '@elsewise/terminal/context-menu/buffer', order: 30, items: { clear: 10 } },
} as const;

/**
 * The file tree context menu's built-in groups, submenus and items.
 */
export const DEFAULT_FILE_TREE_CONTEXT_MENU = {
  new: {
    id: '@elsewise/file-tree/context-menu/new',
    order: 10,
    items: {
      new: {
        id: '@elsewise/file-tree/context-menu/new/new',
        order: 10,
        groups: {
          entries: {
            id: '@elsewise/file-tree/context-menu/new/new/entries',
            order: 10,
            items: { file: 10, folder: 20 },
          },
        },
      },
    },
  },
  clipboard: {
    id: '@elsewise/file-tree/context-menu/clipboard',
    order: 20,
    items: {
      cut: 10,
      copy: 20,
      copyPath: {
        id: '@elsewise/file-tree/context-menu/clipboard/copy-path',
        order: 30,
        groups: {
          paths: {
            id: '@elsewise/file-tree/context-menu/clipboard/copy-path/paths',
            order: 10,
            items: { absolute: 10, relative: 20 },
          },
        },
      },
      paste: 40,
    },
  },
  edit: { id: '@elsewise/file-tree/context-menu/edit', order: 30, items: { rename: 10, delete: 20 } },
  open: {
    id: '@elsewise/file-tree/context-menu/open',
    order: 40,
    items: {
      goToLinkTarget: 10,
      openIn: {
        id: '@elsewise/file-tree/context-menu/open/open-in',
        order: 20,
        groups: {
          views: {
            id: '@elsewise/file-tree/context-menu/open/open-in/views',
            order: 10,
            items: { terminal: 10 },
          },
          apps: {
            id: '@elsewise/file-tree/context-menu/open/open-in/apps',
            order: 20,
            items: { fileManager: 10 },
          },
        },
      },
    },
  },
} as const;

/**
 * The dock context menu's built-in groups, submenus and items.
 */
export const DEFAULT_DOCK_CONTEXT_MENU = {
  close: {
    id: '@elsewise/dock/context-menu/close',
    order: 10,
    items: { close: 10, closeOthers: 20, closeAll: 30, closeLeft: 40, closeRight: 50 },
  },
  split: {
    id: '@elsewise/dock/context-menu/split',
    order: 20,
    items: {
      splitAndMove: {
        id: '@elsewise/dock/context-menu/split/split-and-move',
        order: 10,
        groups: {
          directions: {
            id: '@elsewise/dock/context-menu/split/split-and-move/directions',
            order: 10,
            items: { right: 10, down: 20 },
          },
        },
      },
    },
  },
  edit: { id: '@elsewise/dock/context-menu/edit', order: 30, items: { rename: 10 } },
  clipboard: {
    id: '@elsewise/dock/context-menu/clipboard',
    order: 40,
    items: {
      copyPath: {
        id: '@elsewise/dock/context-menu/clipboard/copy-path',
        order: 10,
        groups: {
          paths: {
            id: '@elsewise/dock/context-menu/clipboard/copy-path/paths',
            order: 10,
            items: { absolute: 10, relative: 20 },
          },
        },
      },
    },
  },
  open: {
    id: '@elsewise/dock/context-menu/open',
    order: 50,
    items: {
      openIn: {
        id: '@elsewise/dock/context-menu/open/open-in',
        order: 10,
        groups: {
          views: {
            id: '@elsewise/dock/context-menu/open/open-in/views',
            order: 10,
            items: { fileTree: 10, terminal: 20 },
          },
          apps: {
            id: '@elsewise/dock/context-menu/open/open-in/apps',
            order: 20,
            items: { fileManager: 10 },
          },
        },
      },
    },
  },
} as const;

/**
 * A group of items, separated from other groups in a context menu.
 *
 * Groups with the same id in a scope, e.g. the editor or the terminal, are merged. `order`, `in` and items with duplicate ids all use
 * the first defined values.
 *
 * ```ts
 * editor.addContextMenu(scope, [
 *   // Items in a built-in group
 *   { id: DEFAULT_EDITOR_CONTEXT_MENU.refactor.id, items: [{ order: 20, command: '@example/plugin/excuse' }] },
 *
 *   // After the built-in groups.
 *   { id: '@example/plugin/reactions', order: 50, items: [{ order: 10, command: '@example/plugin/shrug' }] },
 *
 *   // Submenu trigger
 *   { id: '@example/plugin/tone', order: 60, items: [{ label: 'Tone of voice', submenu: '@example/plugin/tone' }] },
 *   // Submenu content
 *   {
 *     id: '@example/plugin/tones',
 *     in: '@example/plugin/tone',
 *     items: [{ order: 10, command: '@example/plugin/uwu' }],
 *   },
 * ]);
 * ```
 */
export interface ContextMenuGroup {
  /**
   * The id of this group, e.g. `DEFAULT_EDITOR_CONTEXT_MENU.refactor.id`.
   *
   * Groups with the same id in the same scope, e.g. the editor, are merged.
   *
   * See {@link DEFAULT_EDITOR_CONTEXT_MENU} for the built-in groups.
   */
  readonly id: string;

  /**
   * The order of this group in its menu, shown lowest first and by id when equal. Groups without one are shown last.
   *
   * A differing order added later is ignored.
   */
  readonly order?: number;

  /**
   * The id of the submenu this group is in, or none for the menu itself.
   *
   * A differing submenu added later is ignored.
   *
   * See {@link ContextMenuSubmenuItem} for opening a submenu.
   */
  readonly in?: string;

  /**
   * The items in this group. An item whose command or submenu already exists in the group is ignored.
   */
  readonly items: readonly (ContextMenuItem | ContextMenuSubmenuItem)[];
}

/**
 * An item that runs a command.
 */
export interface ContextMenuItem {
  /**
   * The order of this item in its group, shown lowest first and by label when equal. Items without one are shown last.
   */
  readonly order?: number;

  /**
   * The label shown instead of the command's, where the menu gives it context, e.g. `None` in `Compare with`.
   */
  readonly label?: string;

  /**
   * The id of the command it runs, e.g. `DEFAULT_COMMANDS.editor.lsp.rename`. Ignored if the id is invalid or missing.
   *
   * See {@link DEFAULT_COMMANDS} for the built-in commands.
   */
  readonly command: string;
}

/**
 * An item that opens a submenu.
 *
 * The submenu shows the groups whose `in` is the item's `submenu`. The item is hidden when none of them has an item to
 * show.
 */
export interface ContextMenuSubmenuItem {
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
   * The id of the submenu it opens, e.g. `DEFAULT_EDITOR_CONTEXT_MENU.diff.items.compare.id`.
   *
   * See {@link ContextMenuGroup.in} for adding a group to it.
   */
  readonly submenu: string;
}
