import { type ProjectId, ProjectSettings, type UserProjectSettings, type WorkspaceId } from '@elsewise/frontend-plugin';
import type { Client } from '@elsewise/transport';
import { queryOptions, skipToken } from '@tanstack/react-query';
import { createContext } from 'react';
import { KeyedMap } from '@/collections/keyed-map';
import type { SettingsService } from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';

/**
 * Returns the query for the user project settings of `project`.
 */
export function userProjectSettingsQuery(project: ProjectId | undefined) {
  return queryOptions({
    queryKey: ['user-project-settings', project?.daemon, project?.project],
    queryFn:
      project === undefined
        ? skipToken
        : async (): Promise<UserProjectSettings> =>
            (await window.bridge?.settings?.userProject({ daemon: project.daemon, project: project.project })) ?? {},
    staleTime: 'static',
    gcTime: Number.POSITIVE_INFINITY,
  });
}

/**
 * The project settings of each watched workspace.
 */
export class ProjectSettingsStore {
  readonly #settings = new KeyedMap<WorkspaceId, ProjectSettings>(({ daemon, project, workspace }) => [
    daemon,
    project,
    workspace,
  ]);
  readonly #watches = new KeyedMap<WorkspaceId, { count: number; abort: AbortController }>(
    ({ daemon, project, workspace }) => [daemon, project, workspace],
  );
  readonly #changeListeners = new Set<() => void>();
  readonly #daemon: (
    id: string,
  ) => Promise<{ readonly settingsService: Pick<Client<typeof SettingsService>, 'watchProjectSettings'> }>;

  /**
   * `daemon` returns the daemon with an id once it has connected.
   */
  constructor(
    daemon: (
      id: string,
    ) => Promise<{ readonly settingsService: Pick<Client<typeof SettingsService>, 'watchProjectSettings'> }>,
  ) {
    this.#daemon = daemon;
  }

  /**
   * Watches the project settings of `workspace` and keeps them up to date.
   *
   * Returns a function that stops. The project settings are forgotten once every watch of `workspace` has stopped.
   */
  watch(workspace: WorkspaceId): () => void {
    const existing = this.#watches.get(workspace);
    const watch = existing ?? { count: 0, abort: new AbortController() };
    watch.count++;
    if (existing === undefined) {
      this.#watches.set(workspace, watch);
      void this.#watchSettings(workspace, watch.abort.signal);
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
        this.#watches.delete(workspace);
        if (this.#settings.delete(workspace)) {
          this.#notify();
        }
      }
    };
  }

  async #watchSettings(workspace: WorkspaceId, signal: AbortSignal): Promise<void> {
    try {
      const { settingsService } = await this.#daemon(workspace.daemon);
      for await (const { settings } of settingsService.watchProjectSettings(
        { projectId: workspace.project, workspaceId: workspace.workspace },
        { signal },
      )) {
        if (signal.aborted) {
          break;
        }

        this.#settings.set(workspace, ProjectSettings.parse(JSON.parse(settings)));
        this.#notify();
      }
    } catch (error) {
      if (!signal.aborted) {
        console.error(`Watching the project settings of workspace ${workspace.workspace} failed`, error);
      }
    }
  }

  /**
   * Returns the project settings of `workspace`, or `undefined` if it is not watched or has none yet.
   */
  get(workspace: WorkspaceId): ProjectSettings | undefined {
    return this.#settings.get(workspace);
  }

  /**
   * Calls `listener` whenever the settings of a workspace change.
   *
   * To stop, call the returned function.
   */
  onChange(listener: () => void): () => void {
    this.#changeListeners.add(listener);
    return () => this.#changeListeners.delete(listener);
  }

  #notify(): void {
    for (const listener of this.#changeListeners) {
      listener();
    }
  }
}

export const ProjectSettingsStoreContext = createContext<ProjectSettingsStore | null>(null);
