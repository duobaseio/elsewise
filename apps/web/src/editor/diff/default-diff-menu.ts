import { DEFAULT_DIFF_SOURCES, DEFAULT_EDITOR_DIFF_MENU, type DropdownMenuGroup } from '@elsewise/frontend-plugin';

const { git } = DEFAULT_EDITOR_DIFF_MENU;

export const DEFAULT_DIFF_MENU: readonly DropdownMenuGroup[] = [
  {
    id: git.id,
    order: git.order,
    items: [
      { order: git.items.unstaged, value: DEFAULT_DIFF_SOURCES.unstaged },
      { order: git.items.uncommitted, value: DEFAULT_DIFF_SOURCES.uncommitted },
      { order: git.items.branch, value: DEFAULT_DIFF_SOURCES.branch },
    ],
  },
];
