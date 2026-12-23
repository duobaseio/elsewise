import { createDialogHandle } from '@elsewise/components/components/dialog';
import { isEqual } from '@elsewise/core';
import type { ProjectId, WorkspaceId } from '@elsewise/frontend-plugin';
import { observable } from 'mobx';
import { useApplicationManager } from '@/application-context';
import { useSignal } from '@/signals';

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
  readonly renaming = observable.box<ProjectId | WorkspaceId | null>(null, {
    deep: false,
  });
}

export function useRenaming(id: ProjectId | WorkspaceId): boolean {
  const { sidebar } = useApplicationManager();
  return useSignal(sidebar.renaming, (renamed) => isEqual(renamed, id));
}
