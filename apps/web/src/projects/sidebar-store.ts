import { createDialogHandle } from '@elsewise/components/components/dialog';
import type { ProjectId, WorkspaceId } from '@elsewise/frontend-plugin';
import { isEqual, ValueNotifier } from '@elsewise/otherwise';
import { useApplicationManager } from '@/application-context';
import { useWatch } from '@/hooks';

export interface NewProjectDraft {
  readonly daemon: string;
}

export interface NewWorkspaceDraft {
  readonly project: ProjectId;
  readonly name?: string;
}

export interface ImportWorkspaceDraft {
  readonly project: ProjectId;
  readonly name?: string;
  readonly absolutePath?: string;
}

/**
 * The state of the sidebar's projects and workspaces that commands change, e.g. which one is renamed in its row.
 */
export class SidebarStore {
  readonly newProjectDialog = createDialogHandle<NewProjectDraft>();
  readonly deleteProjectDialog = createDialogHandle<ProjectId>();
  readonly newWorkspaceDialog = createDialogHandle<NewWorkspaceDraft>();
  readonly importWorkspaceDialog = createDialogHandle<ImportWorkspaceDraft>();
  readonly deleteWorkspaceDialog = createDialogHandle<WorkspaceId>();

  /**
   * The project or workspace whose name is edited in its row, or null.
   */
  readonly renaming = new ValueNotifier<ProjectId | WorkspaceId | null>(null);
}

/**
 * Returns whether the name of the project or workspace with `id` is edited in its row.
 */
export function useRenaming(id: ProjectId | WorkspaceId): boolean {
  const { sidebar } = useApplicationManager();
  return useWatch(sidebar.renaming, (renaming) => isEqual(renaming, id));
}
