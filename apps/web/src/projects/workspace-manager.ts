import {
  type ContextMenuGroup,
  DEFAULT_ROUTES,
  type Disposable,
  type ExistingWorkspace,
  type NewWorkspace,
  type ProjectId,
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
import { reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { GroupSet } from '@/collection/group-set';
import { SortedSet } from '@/collection/sorted-set';
import { type DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import type { Workspace as WorkspaceMessage } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { DEFAULT_WORKSPACE_MENU } from '@/projects/default-context-menu';
import { updateProjectLayout } from '@/projects/layout';
import { WorkspaceStateStore } from '@/projects/workspace-state-store';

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
  readonly workspace: WorkspaceId;
  // A completion is idle once the workspace is shown.
  status: WorkspaceStatus;
}

/**
 * The workspaces as plugins see them.
 */
export class WorkspaceManager implements Workspaces {
  readonly #listeners = new Set<() => void>();
  readonly #activeListeners = new Set<(workspace: Workspace | null) => void>();
  readonly #statuses = new Set<StatusEntry>();
  readonly #addedSidebarItems = new SortedSet<WorkspaceSidebarItem>('Workspace sidebar item');
  readonly #contextMenus = new GroupSet(DEFAULT_WORKSPACE_MENU, 'Context menu');
  #shown: WorkspaceId | null = null;
  #lastActive: Workspace | null = null;
  #routing = 0;
  readonly #client: QueryClient;
  readonly #daemons: DaemonsManager;
  readonly #router: AnyRouter;
  readonly #states: WorkspaceStateStore;

  constructor(
    client: QueryClient,
    daemons: DaemonsManager,
    router: AnyRouter,
    states = new WorkspaceStateStore(undefined),
  ) {
    this.#client = client;
    this.#daemons = daemons;
    this.#router = router;
    this.#states = states;
    // TODO: Remove once the sidebar items and context menu are exposed as signals.
    reaction(
      () => [this.#addedSidebarItems.items.get(), this.#contextMenus.groups.get()],
      () => this.#notify(),
    );
    router.subscribe('onResolved', () => void this.#onNavigate());
    client.getQueryCache().subscribe((event) => {
      if (event.type === 'updated') {
        this.#notifyActive();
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
    for (const entry of this.#statuses) {
      if (id && contains(id, entry.workspace) && entry.status === 'complete') {
        entry.status = 'idle';
      }
    }

    this.#notify();
    this.#notifyActive();
  }

  get active(): Workspace | null {
    const shown = this.#shown;
    const message = shown
      ? this.#client
          .getQueryData(workspacesQuery(shown.daemon, shown.project).queryKey)
          ?.find((workspace) => workspace.id === shown.workspace)
      : undefined;

    return shown && message ? mapWorkspace(shown.daemon, message) : null;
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
    await this.#states.delete(workspace);

    updateProjectLayout(this.#client, workspace.daemon).removeWorkspace(workspace.project, workspace.workspace);

    await this.#client.invalidateQueries(workspacesQuery(workspace.daemon, workspace.project));
  }

  async close(id: ProjectId | WorkspaceId, to: string): Promise<void> {
    // Checks the URL, since `shown` only updates once the workspaces load.
    const workspace = routed(this.#router);
    if (workspace && contains(id, workspace)) {
      await this.#router.navigate({ to });
    }

    let removed = false;
    for (const entry of this.#statuses) {
      if (contains(id, entry.workspace)) {
        this.#statuses.delete(entry);
        removed = true;
      }
    }
    if (removed) {
      this.#notify();
    }
  }

  status(workspace: WorkspaceId): WorkspaceAggregateStatus {
    let running = false;
    let complete = false;
    for (const entry of this.#statuses) {
      if (!contains(workspace, entry.workspace)) {
        continue;
      }

      running ||= entry.status === 'running';
      complete ||= entry.status === 'complete';
    }

    if (complete) {
      return running ? 'partial' : 'complete';
    }

    return running ? 'running' : 'idle';
  }

  addStatus(workspace: WorkspaceId, status: WorkspaceStatus): WorkspaceStatusHandle {
    const entry: StatusEntry = {
      workspace,
      status: status === 'complete' && shown(this.#shown, workspace) ? 'idle' : status,
    };
    this.#statuses.add(entry);
    this.#notify();

    return {
      set: (status) => {
        const next = status === 'complete' && shown(this.#shown, workspace) ? 'idle' : status;
        if (this.#statuses.has(entry) && entry.status !== next) {
          entry.status = next;
          this.#notify();
        }
      },
      dispose: () => {
        if (this.#statuses.delete(entry)) {
          this.#notify();
        }
      },
    };
  }

  resetStatus(workspace: WorkspaceId): void {
    let changed = false;
    for (const entry of this.#statuses) {
      if (contains(workspace, entry.workspace) && entry.status === 'complete') {
        entry.status = 'idle';
        changed = true;
      }
    }

    if (changed) {
      this.#notify();
    }
  }

  /**
   * The sidebar items that plugins added, from right to left.
   */
  get sidebarItems(): readonly WorkspaceSidebarItem[] {
    return this.#addedSidebarItems.items.get();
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
  get contextMenu(): readonly ContextMenuGroup[] {
    return this.#contextMenus.groups.get();
  }

  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#contextMenus.add(groups));
  }

  /**
   * Calls `listener` with the workspace shown when another is shown or it changes.
   */
  onActiveChange(listener: (workspace: Workspace | null) => void): Disposable {
    this.#activeListeners.add(listener);
    return () => {
      this.#activeListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` when a workspace's status changes, or sidebar items or context menu groups are added or removed.
   */
  onChange(listener: () => void): Disposable {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #notifyActive() {
    const active = this.active;
    if (same(active, this.#lastActive)) {
      return;
    }

    this.#lastActive = active;
    for (const listener of this.#activeListeners) {
      try {
        listener(active);
      } catch (error) {
        console.error('Active workspace listener failed', error);
      }
    }
  }

  #notify() {
    for (const listener of this.#listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Workspace listener failed', error);
      }
    }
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

function same(a: Workspace | null, b: Workspace | null) {
  return a === null || b === null
    ? a === b
    : contains(a.id, b.id) &&
        a.name === b.name &&
        a.state === b.state &&
        a.main === b.main &&
        a.absolutePath === b.absolutePath;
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

/**
 * Returns a `workspace`, or undefined until it has loaded or when it does not exist.
 */
export function useWorkspace(workspace: WorkspaceId): Workspace | undefined {
  return useQuery({
    ...workspacesQuery(workspace.daemon, workspace.project),
    select: (workspaces) => {
      const found = workspaces.find((candidate) => candidate.id === workspace.workspace);
      return found && mapWorkspace(workspace.daemon, found);
    },
  }).data;
}

/**
 * Returns the status of `workspace`.
 */
export function useWorkspaceStatus(workspace: WorkspaceId): WorkspaceAggregateStatus {
  // TODO: Read a signal once the hooks have a way to read state for one id. Until then this stays on listeners.
  const workspaces = useApplicationManager().projects.workspaces;
  const subscribe = useCallback((listener: () => void) => workspaces.onChange(listener), [workspaces]);
  return useSyncExternalStore(subscribe, () => workspaces.status(workspace));
}

/**
 * Returns the sidebar items that plugins added to the workspaces, from right to left.
 */
export function useWorkspaceSidebarItems(): readonly WorkspaceSidebarItem[] {
  const workspaces = useApplicationManager().projects.workspaces;
  const subscribe = useCallback((listener: () => void) => workspaces.onChange(listener), [workspaces]);
  return useSyncExternalStore(subscribe, () => workspaces.sidebarItems);
}

/**
 * Returns the groups of the workspaces' context menu.
 */
export function useWorkspaceContextMenu(): readonly ContextMenuGroup[] {
  const workspaces = useApplicationManager().projects.workspaces;
  const subscribe = useCallback((listener: () => void) => workspaces.onChange(listener), [workspaces]);
  return useSyncExternalStore(subscribe, () => workspaces.contextMenu);
}
