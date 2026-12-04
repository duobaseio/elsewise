import type { SettingsBridge } from '@elsewise/bridge';
import { type ProjectId, ProjectSettings, UserProjectSettings, type WorkspaceId } from '@elsewise/frontend-plugin';
import type { Client } from '@elsewise/transport';
import { createContext } from 'react';
import { KeyedMap } from '@/collections/keyed-map';
import type { ProjectService } from '@/gen/elsewise/daemon/project/v1/project_service_pb';

/**
 * The project settings of each watched workspace: the shared ones its daemon reads from the workspace, and the user's
 * own for its project.
 */
export class ProjectSettingsStore {
  private readonly sharedSettings = new KeyedMap<WorkspaceId, ProjectSettings>(({ daemon, project, workspace }) => [
    daemon,
    project,
    workspace,
  ]);
  private readonly userSettings = new KeyedMap<ProjectId, UserProjectSettings>(({ daemon, project }) => [
    daemon,
    project,
  ]);
  private readonly userLoads = new KeyedMap<ProjectId, Promise<void>>(({ daemon, project }) => [daemon, project]);
  private readonly watches = new KeyedMap<WorkspaceId, { count: number; abort: AbortController }>(
    ({ daemon, project, workspace }) => [daemon, project, workspace],
  );
  private readonly changeListeners = new Set<() => void>();

  /**
   * `daemon` returns the daemon with an id once it has connected.
   */
  constructor(
    private readonly bridge: Pick<SettingsBridge, 'loadUserProject' | 'deleteUserProject'> | undefined,
    private readonly daemon: (
      id: string,
    ) => Promise<{ readonly projects: Pick<Client<typeof ProjectService>, 'watchProjectSettings'> }>,
  ) {}

  /**
   * Watches the shared settings of `workspace` and loads the user's settings for its project, keeping both up to date.
   *
   * Returns a function that stops. The shared settings are forgotten once every watch of `workspace` has stopped.
   */
  watch(workspace: WorkspaceId): () => void {
    const existing = this.watches.get(workspace);
    const watch = existing ?? { count: 0, abort: new AbortController() };
    watch.count++;
    if (existing === undefined) {
      this.watches.set(workspace, watch);
      void this.loadUser({ daemon: workspace.daemon, project: workspace.project });
      void this.watchShared(workspace, watch.abort.signal);
    }

    let stopped = false;
    return () => {
      if (stopped) {
        return;
      }

      stopped = true;
      watch.count--;
      if (watch.count === 0) {
        watch.abort.abort();
        this.watches.delete(workspace);
        if (this.sharedSettings.delete(workspace)) {
          this.notify();
        }
      }
    };
  }

  /**
   * Returns the shared settings of `workspace`, or `undefined` if it is not watched or has none yet.
   */
  shared(workspace: WorkspaceId): ProjectSettings | undefined {
    return this.sharedSettings.get(workspace);
  }

  /**
   * Returns the user's settings for `project`, or `undefined` if they have not been loaded.
   */
  user(project: ProjectId): UserProjectSettings | undefined {
    return this.userSettings.get(project);
  }

  /**
   * Forgets and deletes the user's settings for `project`.
   */
  async delete(project: ProjectId): Promise<void> {
    this.userLoads.delete(project);
    if (this.userSettings.delete(project)) {
      this.notify();
    }
    await this.bridge?.deleteUserProject(project);
  }

  /**
   * Calls `listener` whenever any settings change.
   *
   * To stop, call the returned function.
   */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  private loadUser(project: ProjectId): Promise<void> {
    let load = this.userLoads.get(project);
    if (load === undefined) {
      load = (this.bridge?.loadUserProject(project) ?? Promise.resolve({})).then(
        (settings) => {
          if (this.userLoads.get(project) === load) {
            this.userSettings.set(project, UserProjectSettings.parse(settings));
            this.notify();
          }
        },
        (error: unknown) => {
          console.error(`Loading the user's settings for project ${project.project} failed`, error);
        },
      );
      this.userLoads.set(project, load);
    }

    return load;
  }

  private async watchShared(workspace: WorkspaceId, signal: AbortSignal): Promise<void> {
    try {
      const { projects } = await this.daemon(workspace.daemon);
      for await (const { settings } of projects.watchProjectSettings(
        { projectId: workspace.project, workspaceId: workspace.workspace },
        { signal },
      )) {
        if (signal.aborted) {
          break;
        }

        this.sharedSettings.set(workspace, ProjectSettings.parse(JSON.parse(settings)));
        this.notify();
      }
    } catch (error) {
      if (!signal.aborted) {
        console.error(`Watching the project settings of workspace ${workspace.workspace} failed`, error);
      }
    }
  }

  private notify(): void {
    for (const listener of this.changeListeners) {
      listener();
    }
  }
}

export const ProjectSettingsStoreContext = createContext<ProjectSettingsStore | null>(null);
