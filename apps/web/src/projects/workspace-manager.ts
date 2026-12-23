import { isEqual } from '@elsewise/core';
import {
  type ContextMenuGroup,
  DEFAULT_ROUTES,
  type ExistingWorkspace,
  type NewWorkspace,
  type ProjectId,
  type ReadonlySignal,
  type Scope,
  type Workspace,
  type WorkspaceAggregateStatus,
  type WorkspaceId,
  type WorkspaceSidebarItem,
  type WorkspaceStatus,
  type WorkspaceStatusHandle,
  type Workspaces,
} from '@elsewise/frontend-plugin';
import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { observable, reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { GroupSet } from '@/collection/group-set';
import { KeyedMap } from '@/collection/keyed-map';
import { SortedSet } from '@/collection/sorted-set';
import { type DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import type { Workspace as WorkspaceMessage } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { DEFAULT_WORKSPACE_MENU } from '@/projects/default-context-menu';
import { updateProjectLayout } from '@/projects/layout';
import { WorkspaceStateStore } from '@/projects/workspace-state-store';
import { useSignal } from '@/signals';

// TODO: This wacky query needs to go.
/**
 * Returns the query for the workspaces of the project with `projectId` on the daemon with `daemonId`, the main one
 * first.
 */
export function workspacesQuery(daemonId: string, projectId: string) {
  return queryOptions({
    queryKey: ['daemons', daemonId, 'projects', projectId, 'workspaces'],
    queryFn: async ({ client }) => {
      const daemon = await client.query(daemonQuery(daemonId));
      return (await daemon.projects.getWorkspaces({ projectId })).workspaces;
    },
  });
}

// A status added to a workspace.
interface StatusEntry {
  readonly key: symbol;
  // A completion is idle once the workspace is shown.
  readonly status: WorkspaceStatus;
}

/**
 * The workspaces as plugins see them.
 */
export class WorkspaceManager implements Workspaces {
  readonly states: WorkspaceStateStore;
  readonly #statuses = new KeyedMap<WorkspaceId, readonly StatusEntry[]>(({ daemon, project, workspace }) => [
    daemon,
    project,
    workspace,
  ]);
  readonly #addedSidebarItems = new SortedSet<WorkspaceSidebarItem>('Workspace sidebar item');
  readonly #contextMenus = new GroupSet(DEFAULT_WORKSPACE_MENU, 'Context menu');
  readonly #client: QueryClient;
  readonly #daemons: DaemonsManager;
  readonly #router: AnyRouter;
  readonly #active = observable.box<Workspace | null>(null, { deep: false });
  #shown: WorkspaceId | null = null;
  #routing = 0;

  constructor(
    client: QueryClient,
    daemons: DaemonsManager,
    router: AnyRouter,
    states = new WorkspaceStateStore(undefined),
  ) {
    this.states = states;
    this.#client = client;
    this.#daemons = daemons;
    this.#router = router;
    router.subscribe('onResolved', () => void this.#onNavigate());
    client.getQueryCache().subscribe((event) => {
      if (event.type === 'updated') {
        this.#updateActive();
      }
    });
    void this.#onNavigate();
  }

  // Shows the workspace in the URL once its project's workspaces load.
  async #onNavigate() {
    const id = routed(this.#router);

    // Navigating back to shown workspace cancels currently loading navigation.
    const routing = ++this.#routing;
    if (id === null ? this.#shown === null : shown(this.#shown, id)) {
      return;
    }

    if (id) {
      await this.#client
        .query({ ...workspacesQuery(id.daemon, id.project), staleTime: 'static' })
        .catch(() => undefined);
    }

    if (routing !== this.#routing) {
      return;
    }

    this.#shown = id;
    if (id) {
      this.resetStatus(id);
    }

    this.#updateActive();
  }

  #updateActive() {
    let active: Workspace | null = null;
    if (this.#shown !== null) {
      const { daemon, project, workspace } = this.#shown;
      const message = this.#client
        .getQueryData(workspacesQuery(daemon, project).queryKey)
        ?.find(({ id }) => id === workspace);
      if (message !== undefined) {
        active = mapWorkspace(daemon, message);
      }
    }

    if (!isEqual(active, this.#active.get())) {
      this.#active.set(active);
    }
  }

  get active(): ReadonlySignal<Workspace | null> {
    return this.#active;
  }

  async list(project: ProjectId): Promise<readonly Workspace[]> {
    const workspaces = await this.#client.query(workspacesQuery(project.daemon, project.project));
    return workspaces.map((workspace) => mapWorkspace(project.daemon, workspace));
  }

  async get(workspace: WorkspaceId): Promise<Workspace | null> {
    const workspaces = await this.#client.query(workspacesQuery(workspace.daemon, workspace.project));
    const message = workspaces.find((candidate) => candidate.id === workspace.workspace);
    return message === undefined ? null : mapWorkspace(workspace.daemon, message);
  }

  async add(project: ProjectId, workspace: NewWorkspace | ExistingWorkspace): Promise<Workspace> {
    const daemon = await this.#daemons.get(project.daemon);
    const { workspace: added } = await daemon.projects.createWorkspace({
      projectId: project.project,
      source:
        workspace.type === 'new'
          ? { case: 'new', value: { name: workspace.name, branch: workspace.branch, base: workspace.base } }
          : { case: 'existing', value: { name: workspace.name, absolutePath: workspace.absolutePath } },
    });

    await this.#client.invalidateQueries(workspacesQuery(project.daemon, project.project));
    return mapWorkspace(project.daemon, added);
  }

  async rename(workspace: WorkspaceId, name: string): Promise<Workspace> {
    const query = workspacesQuery(workspace.daemon, workspace.project);
    const previous = this.#client.getQueryData(query.queryKey);
    this.#client.setQueryData(query.queryKey, (workspaces) =>
      workspaces?.map((other) => (other.id === workspace.workspace ? { ...other, name } : other)),
    );

    try {
      const daemon = await this.#daemons.get(workspace.daemon);
      const updated = await daemon.projects.updateWorkspace({
        projectId: workspace.project,
        workspaceId: workspace.workspace,
        name,
      });
      return mapWorkspace(workspace.daemon, updated.workspace);
    } catch (error) {
      this.#client.setQueryData(query.queryKey, previous);
      throw error;
    } finally {
      await this.#client.invalidateQueries(query);
    }
  }

  async delete(workspace: WorkspaceId, { deleteFiles = false, deleteBranch = false } = {}): Promise<void> {
    const workspaces = await this.#client.query({
      ...workspacesQuery(workspace.daemon, workspace.project),
      staleTime: 'static',
    });
    const main = workspaces.find((other) => other.main);
    if (main?.id === workspace.workspace) {
      throw new Error('The main workspace cannot be deleted.');
    }

    if (deleteBranch && !deleteFiles) {
      throw new Error('Deleting the branch requires deleting the files.');
    }

    const daemon = await this.#daemons.get(workspace.daemon);
    const { failures } = await daemon.projects.deleteWorkspaces({
      projectId: workspace.project,
      workspaceIds: [workspace.workspace],
      deleteFiles,
      deleteBranch,
    });
    if (failures[0]) {
      throw new Error(failures[0].message);
    }

    await this.close(
      workspace,
      main ? DEFAULT_ROUTES.workspace(workspace.daemon, workspace.project, main.id) : DEFAULT_ROUTES.home,
    );
    await this.states.delete(workspace);

    updateProjectLayout(this.#client, workspace.daemon).removeWorkspace(workspace.project, workspace.workspace);

    await this.#client.invalidateQueries(workspacesQuery(workspace.daemon, workspace.project));
  }

  async close(id: ProjectId | WorkspaceId, to: string): Promise<void> {
    // Checks the URL, since `shown` only updates once the workspaces load.
    const workspace = routed(this.#router);
    if (workspace && contains(id, workspace)) {
      await this.#router.navigate({ to });
    }

    for (const added of [...this.#statuses.keys()]) {
      if (contains(id, added)) {
        this.#statuses.delete(added);
      }
    }
  }

  status(workspace: WorkspaceId): WorkspaceAggregateStatus {
    const entries = this.#statuses.get(workspace) ?? [];
    const running = entries.some(({ status }) => status === 'running');
    const complete = entries.some(({ status }) => status === 'complete');
    if (complete) {
      return running ? 'partial' : 'complete';
    }

    return running ? 'running' : 'idle';
  }

  addStatus(workspace: WorkspaceId, status: WorkspaceStatus): WorkspaceStatusHandle {
    const key = Symbol();
    this.#statuses.set(workspace, [
      ...(this.#statuses.get(workspace) ?? []),
      { key, status: status === 'complete' && shown(this.#shown, workspace) ? 'idle' : status },
    ]);

    return {
      set: (status) => {
        const next = status === 'complete' && shown(this.#shown, workspace) ? 'idle' : status;
        const entries = this.#statuses.get(workspace);
        if (entries?.some((entry) => entry.key === key && entry.status !== next)) {
          this.#statuses.set(
            workspace,
            entries.map((entry) => (entry.key === key ? { key, status: next } : entry)),
          );
        }
      },
      dispose: () => {
        const entries = this.#statuses.get(workspace);
        if (entries !== undefined) {
          this.#statuses.set(
            workspace,
            entries.filter((entry) => entry.key !== key),
          );
        }
      },
    };
  }

  resetStatus(workspace: WorkspaceId): void {
    const entries = this.#statuses.get(workspace);
    if (entries?.some(({ status }) => status === 'complete')) {
      this.#statuses.set(
        workspace,
        entries.map((entry) => (entry.status === 'complete' ? { ...entry, status: 'idle' } : entry)),
      );
    }
  }

  /**
   * The sidebar items that plugins added, from right to left.
   */
  get sidebarItems(): ReadonlySignal<readonly WorkspaceSidebarItem[]> {
    return this.#addedSidebarItems.items;
  }

  addSidebarItems(scope: Scope, items: readonly WorkspaceSidebarItem[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#addedSidebarItems.add(items));
  }

  /**
   * The context menu's deduplicated groups, in order of first addition.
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
}

// Returns the workspace in the URL.
function routed(router: AnyRouter): WorkspaceId | null {
  const params: Record<string, unknown> = router.state.matches.at(-1)?.params ?? {};
  const { daemon, project, workspace } = params;
  return typeof daemon === 'string' && typeof project === 'string' && typeof workspace === 'string'
    ? { daemon, project, workspace }
    : null;
}

function shown(shown: WorkspaceId | null, workspace: WorkspaceId) {
  return shown !== null && contains(workspace, shown);
}

function contains(id: ProjectId | WorkspaceId, workspace: WorkspaceId) {
  return (
    id.daemon === workspace.daemon &&
    id.project === workspace.project &&
    (!('workspace' in id) || id.workspace === workspace.workspace)
  );
}

/**
 * Returns `message`, a workspace on the daemon with id `daemon`, as plugins see it.
 */
export function mapWorkspace(daemon: string, message: WorkspaceMessage | undefined): Workspace {
  if (message === undefined) {
    throw new Error('The daemon sent no workspace.');
  }

  return {
    id: { daemon, project: message.projectId, workspace: message.id },
    name: message.name,
    state: message.state.case ?? 'broken',
    main: message.main,
    absolutePath: message.absolutePath,
  };
}

export function useWorkspace(workspace: WorkspaceId): Workspace | undefined {
  return useQuery({
    ...workspacesQuery(workspace.daemon, workspace.project),
    select: (workspaces) => {
      const found = workspaces.find((candidate) => candidate.id === workspace.workspace);
      return found && mapWorkspace(workspace.daemon, found);
    },
  }).data;
}

export function useWorkspaceStatus({ daemon, project, workspace }: WorkspaceId): WorkspaceAggregateStatus {
  const { workspaces } = useApplicationManager().projects;
  const subscribe = useCallback(
    (listener: () => void) =>
      reaction(
        () => workspaces.status({ daemon, project, workspace }),
        () => listener(),
      ),
    [workspaces, daemon, project, workspace],
  );
  return useSyncExternalStore(subscribe, () => workspaces.status({ daemon, project, workspace }));
}

/**
 * Returns the sidebar items that plugins added to the workspaces, from right to left.
 */
export function useWorkspaceSidebarItems(): readonly WorkspaceSidebarItem[] {
  return useSignal(useApplicationManager().projects.workspaces.sidebarItems);
}

/**
 * Returns the groups of the workspaces' context menu.
 */
export function useWorkspaceContextMenu(): readonly ContextMenuGroup[] {
  return useSignal(useApplicationManager().projects.workspaces.contextMenu);
}
