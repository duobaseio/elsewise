import { ProjectSettings, type WorkspaceId } from '@elsewise/frontend-plugin';
import { KeyedMap, MapNotifier } from '@elsewise/otherwise';
import type { Client } from '@elsewise/transport';
import { createContext } from 'react';
import type { SettingsService } from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';

/**
 * The project settings of each watched workspace.
 */
export class ProjectSettingsStore {
  readonly settings = new MapNotifier(
    new KeyedMap<WorkspaceId, ProjectSettings>(({ daemon, project, workspace }) => [daemon, project, workspace]),
  );
  readonly #watches = new KeyedMap<WorkspaceId, { count: number; abort: AbortController }>(
    ({ daemon, project, workspace }) => [daemon, project, workspace],
  );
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
        this.settings.delete(workspace);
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

        this.settings.set(workspace, ProjectSettings.parse(JSON.parse(settings)));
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
    return this.settings.peek().get(workspace);
  }
}

export const ProjectSettingsStoreContext = createContext<ProjectSettingsStore | null>(null);
