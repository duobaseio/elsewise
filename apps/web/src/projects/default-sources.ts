import { toast } from '@elsewise/components/components/toast';
import {
  DEFAULT_PROJECT_SOURCE_MENU,
  DEFAULT_PROJECT_SOURCES,
  type DropdownMenuGroup,
  type ProjectSource,
} from '@elsewise/frontend-plugin';
import type { ApplicationManager } from '@/application-manager';

const { add } = DEFAULT_PROJECT_SOURCE_MENU;

export const IMPORT_FOLDER = 'elsewise.projects.import-folder';

export const DEFAULT_SOURCE_MENU: readonly DropdownMenuGroup[] = [
  {
    id: add.id,
    order: add.order,
    items: [
      { order: add.items.new, value: DEFAULT_PROJECT_SOURCES.new },
      { order: add.items.import, value: DEFAULT_PROJECT_SOURCES.import },
    ],
  },
];

export const DEFAULT_SOURCES: readonly ProjectSource[] = [
  {
    id: DEFAULT_PROJECT_SOURCES.new,
    label: 'New project…',
    add: async ({ sidebar }: ApplicationManager, daemonId) => {
      sidebar.newProjectDialog.openWithPayload({ daemon: daemonId });
      return null;
    },
  },
  {
    id: DEFAULT_PROJECT_SOURCES.import,
    label: 'Import project…',
    shown: () => window.bridge?.window?.pickPaths !== undefined,
    add: async ({ platform, projects }, daemonId) => {
      const [absolutePath] = await platform.pickPaths({
        kind: 'folder',
        defaultPath: localStorage.getItem(IMPORT_FOLDER) ?? undefined,
      });
      if (absolutePath === undefined) {
        return null;
      }

      const separator = Math.max(absolutePath.lastIndexOf('/'), absolutePath.lastIndexOf('\\'));
      const parent = absolutePath.slice(0, separator);
      const root = parent === '' || parent.endsWith(':');
      try {
        localStorage.setItem(IMPORT_FOLDER, root ? absolutePath.slice(0, separator + 1) : parent);
        return await projects.add(daemonId, { type: 'existing', absolutePath });
      } catch (error) {
        toast.add({
          type: 'error',
          title: `Could not import “${absolutePath.slice(separator + 1) || absolutePath}”`,
          description: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    },
  },
];
