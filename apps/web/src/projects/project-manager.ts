import {
  type CloneProgress,
  type ContextMenuGroup,
  DEFAULT_ROUTES,
  type Disposable,
  type DropdownMenuGroup,
  type DropdownMenuItem,
  type DropdownMenuSubmenuItem,
  type ExistingProject,
  type NewProject,
  type Project,
  type ProjectClone,
  type ProjectIcon,
  type ProjectId,
  type ProjectSidebarItem,
  type ProjectSource,
  type Projects,
  type RepositoryGroup,
  type RepositorySource,
  type Scope,
} from '@elsewise/frontend-plugin';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import { GroupSet } from '@/collection/group-set';
import { byOrderThenId } from '@/collection/order';
import { SortedSet } from '@/collection/sorted-set';
import { type DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { type Progress, Progress_Phase } from '@/gen/elsewise/daemon/git/v1/git_pb';
import type { Project as ProjectMessage } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { DEFAULT_PROJECT_MENU } from '@/projects/default-context-menu';
import { DEFAULT_SOURCE_MENU, DEFAULT_SOURCES } from '@/projects/default-sources';
import { updateProjectLayout } from '@/projects/layout';
import { WorkspaceManager, workspacesQuery } from '@/projects/workspace-manager';
import { WorkspaceStateStore } from '@/projects/workspace-state-store';
import { userProjectSettingsQuery } from '@/settings/project-settings-store';

/**
 * Returns the query for every project on the daemon with `daemonId`.
 */
export function projectsQuery(daemonId: string) {
  return queryOptions({
    queryKey: ['daemons', daemonId, 'projects'],
    queryFn: async ({ client }) => {
      const daemon = await client.query(daemonQuery(daemonId));
      return (await daemon.projects.getProjects({})).projects;
    },
  });
}

/**
 * The projects as plugins see them.
 */
export class ProjectManager implements Projects {
  readonly workspaces: WorkspaceManager;
  readonly #listeners = new Set<() => void>();
  readonly #addedIcons = new SortedSet<ProjectIcon>('Project icon');
  readonly #addedSidebarItems = new SortedSet<ProjectSidebarItem>('Project sidebar item');
  readonly #contextMenus = new GroupSet(DEFAULT_PROJECT_MENU, 'Context menu');
  readonly #addedSources = new SortedSet<ProjectSource>('Project source');
  readonly #sourceMenus = new GroupSet<DropdownMenuItem | DropdownMenuSubmenuItem>(DEFAULT_SOURCE_MENU, 'Source menu');
  #repositorySources: readonly (readonly RepositorySource[])[] = [];
  readonly #client: QueryClient;
  readonly #daemons: DaemonsManager;
  readonly #states: WorkspaceStateStore;

  constructor(
    client: QueryClient,
    daemons: DaemonsManager,
    router: AnyRouter,
    states = new WorkspaceStateStore(undefined),
  ) {
    this.#client = client;
    this.#daemons = daemons;
    this.#states = states;
    this.workspaces = new WorkspaceManager(client, daemons, router, states);
    this.#addedSources.add(DEFAULT_SOURCES);
    // TODO: Remove once the icons, sidebar items, sources and menus are exposed as signals.
    reaction(
      () => [
        this.#addedIcons.items.get(),
        this.#addedSidebarItems.items.get(),
        this.#addedSources.items.get(),
        this.#contextMenus.groups.get(),
        this.#sourceMenus.groups.get(),
      ],
      () => this.#notify(),
    );
  }

  async list(daemonId: string): Promise<readonly Project[]> {
    const projects = await this.#client.query(projectsQuery(daemonId));
    return projects.map((project) => mapProject(daemonId, project));
  }

  async get(project: ProjectId): Promise<Project | null> {
    const projects = await this.#client.query(projectsQuery(project.daemon));
    const message = projects.find((candidate) => candidate.id === project.project);
    return message === undefined ? null : mapProject(project.daemon, message);
  }

  async add(daemonId: string, project: NewProject | ExistingProject): Promise<Project> {
    const daemon = await this.#daemons.get(daemonId);
    const { project: added } = await daemon.projects.createProject({
      source:
        project.type === 'new'
          ? { case: 'new', value: { name: project.name, absolutePath: project.absolutePath } }
          : { case: 'existing', value: { name: project.name, absolutePath: project.absolutePath } },
    });
    await this.#client.invalidateQueries({ queryKey: projectsQuery(daemonId).queryKey, exact: true });
    return mapProject(daemonId, added);
  }

  async clone(
    daemonId: string,
    clone: ProjectClone,
    { onProgress, signal }: { onProgress?: (progress: CloneProgress) => void; signal?: AbortSignal } = {},
  ): Promise<Project> {
    const daemon = await this.#daemons.get(daemonId);
    const request = { url: clone.url, name: clone.name, absolutePath: clone.absolutePath };
    for await (const { event } of daemon.projects.cloneProject(request, { signal })) {
      if (event.case === 'progress') {
        onProgress?.(mapProgress(event.value));
      } else if (event.case === 'project') {
        await this.#client.invalidateQueries({ queryKey: projectsQuery(daemonId).queryKey, exact: true });
        return mapProject(daemonId, event.value);
      }
    }

    throw new Error('The clone ended without a project.');
  }

  async rename(project: ProjectId, name: string): Promise<Project> {
    const { queryKey } = projectsQuery(project.daemon);
    const previous = this.#client.getQueryData(queryKey);
    this.#client.setQueryData(queryKey, (projects) =>
      projects?.map((other) => (other.id === project.project ? { ...other, name } : other)),
    );

    try {
      const daemon = await this.#daemons.get(project.daemon);
      const updated = await daemon.projects.updateProject({ projectId: project.project, name });
      return mapProject(project.daemon, updated.project);
    } catch (error) {
      this.#client.setQueryData(queryKey, previous);
      throw error;
    } finally {
      await this.#client.invalidateQueries({ queryKey, exact: true });
    }
  }

  async delete(project: ProjectId, { deleteFiles = false } = {}): Promise<void> {
    const daemon = await this.#daemons.get(project.daemon);
    const { failures } = await daemon.projects.deleteProjects({ projectIds: [project.project], deleteFiles });
    if (failures[0]) {
      throw new Error(failures[0].message);
    }

    await this.workspaces.close(project, DEFAULT_ROUTES.home);
    await this.#states.delete(project);
    try {
      await window.bridge?.settings?.deleteUserProject(project);
    } catch (error) {
      console.error('Deleting the user project settings failed', error);
    }

    updateProjectLayout(this.#client, project.daemon).removeProject(project.project);

    this.#client.removeQueries({ queryKey: userProjectSettingsQuery(project).queryKey });
    this.#client.removeQueries({ queryKey: workspacesQuery(project.daemon, project.project).queryKey });
    await this.#client.invalidateQueries({
      queryKey: projectsQuery(project.daemon).queryKey,
      exact: true,
    });
  }

  /**
   * The icons that plugins added, in the order they are tried.
   */
  get icons(): readonly ProjectIcon[] {
    return this.#addedIcons.items.get();
  }

  addIcons(scope: Scope, icons: readonly ProjectIcon[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#addedIcons.add(icons));
  }

  /**
   * The sidebar items that plugins added, from right to left.
   */
  get sidebarItems(): readonly ProjectSidebarItem[] {
    return this.#addedSidebarItems.items.get();
  }

  addSidebarItems(scope: Scope, items: readonly ProjectSidebarItem[]): void {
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
   * The sources, one per id, by id.
   */
  get sources(): readonly ProjectSource[] {
    return this.#addedSources.items.get();
  }

  addSources(scope: Scope, sources: readonly ProjectSource[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#addedSources.add(sources));
  }

  /**
   * The source menu's groups, one per id, in order of first addition.
   */
  get sourceMenu(): readonly DropdownMenuGroup[] {
    return this.#sourceMenus.groups.get();
  }

  addSourceMenu(scope: Scope, groups: readonly DropdownMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#sourceMenus.add(groups));
  }

  addRepositorySources(scope: Scope, sources: readonly RepositorySource[]): void {
    if (scope.disposed) {
      return;
    }

    const added = [...sources];
    this.#repositorySources = [...this.#repositorySources, added];
    scope.add(() => {
      this.#repositorySources = this.#repositorySources.filter((other) => other !== added);
    });
  }

  /**
   * Returns the repositories that every source finds for `query`, merged by group id and in order.
   */
  async searchRepositories(query: string, options: { signal: AbortSignal }): Promise<readonly RepositoryGroup[]> {
    const found = await Promise.all(
      this.#repositorySources.flat().map((source) =>
        source(query, options).catch((error: unknown) => {
          console.warn('Repository source failed', error);
          return [];
        }),
      ),
    );
    const merged = new Map<string, RepositoryGroup>();
    for (const group of found.flat()) {
      const first = merged.get(group.id);
      merged.set(group.id, {
        id: group.id,
        order: first?.order ?? group.order,
        icon: first?.icon ?? group.icon,
        label: first?.label ?? group.label,
        items: [...(first?.items ?? []), ...group.items],
      });
    }

    return [...merged.values()].filter((group) => group.items.length > 0).sort(byOrderThenId);
  }

  onChange(listener: () => void): Disposable {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #notify() {
    for (const listener of this.#listeners) {
      try {
        listener();
      } catch (error) {
        console.error('Project listener failed', error);
      }
    }
  }
}

function mapProgress({ phase, percent }: Progress): CloneProgress {
  switch (phase) {
    case Progress_Phase.ENUMERATING:
      return { phase: 'enumerating', percent };
    case Progress_Phase.COUNTING:
      return { phase: 'counting', percent };
    case Progress_Phase.COMPRESSING:
      return { phase: 'compressing', percent };
    case Progress_Phase.RECEIVING:
      return { phase: 'receiving', percent };
    case Progress_Phase.RESOLVING:
      return { phase: 'resolving', percent };
    case Progress_Phase.UNPACKING:
      return { phase: 'unpacking', percent };
    case Progress_Phase.CHECKING_OUT:
      return { phase: 'checking-out', percent };
    default:
      return { phase: 'other', percent };
  }
}

export function mapProject(daemon: string, message: ProjectMessage | undefined): Project {
  if (message === undefined) {
    throw new Error('The daemon sent no project.');
  }

  return {
    id: { daemon, project: message.id },
    name: message.name,
    state: message.state.case ?? 'broken',
    absolutePath: message.absolutePath,
  };
}

/**
 * Returns the icons that plugins added to the projects, in the order they are tried.
 */
export function useProjectIcons(): readonly ProjectIcon[] {
  const projects = useApplicationManager().projects;
  const subscribe = useCallback((listener: () => void) => projects.onChange(listener), [projects]);
  return useSyncExternalStore(subscribe, () => projects.icons);
}

/**
 * Returns the sidebar items that plugins added to the projects, from right to left.
 */
export function useProjectSidebarItems(): readonly ProjectSidebarItem[] {
  const projects = useApplicationManager().projects;
  const subscribe = useCallback((listener: () => void) => projects.onChange(listener), [projects]);
  return useSyncExternalStore(subscribe, () => projects.sidebarItems);
}

/**
 * Returns the groups of the projects' context menu.
 */
export function useProjectContextMenu(): readonly ContextMenuGroup[] {
  const projects = useApplicationManager().projects;
  const subscribe = useCallback((listener: () => void) => projects.onChange(listener), [projects]);
  return useSyncExternalStore(subscribe, () => projects.contextMenu);
}

/**
 * Returns the groups of the menu from which a project can be added.
 */
export function useProjectSourceMenu(): readonly DropdownMenuGroup[] {
  const projects = useApplicationManager().projects;
  const subscribe = useCallback((listener: () => void) => projects.onChange(listener), [projects]);
  return useSyncExternalStore(subscribe, () => projects.sourceMenu);
}

/**
 * Returns the sources from which a project can be added.
 */
export function useProjectSources(): readonly ProjectSource[] {
  const projects = useApplicationManager().projects;
  const subscribe = useCallback((listener: () => void) => projects.onChange(listener), [projects]);
  return useSyncExternalStore(subscribe, () => projects.sources);
}
