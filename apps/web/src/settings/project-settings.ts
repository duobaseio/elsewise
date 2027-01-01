import {
  type ProjectId,
  type ProjectSettings,
  type UserProjectSettings,
  useWatch,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { type AsyncValue, type ValueListenable, ValueNotifier } from '@elsewise/otherwise';
import { useMutation } from '@tanstack/react-query';
import { useContext, useEffect } from 'react';
import { useApplicationManager } from '@/application-manager';
import { daemonQuery } from '@/daemon/daemons-manager';
import { ProjectSettingsStoreContext } from '@/settings/project-settings-store';

const NONE = new ValueNotifier<ReadonlyMap<WorkspaceId, ProjectSettings>>(new Map());
const NO_PROJECT = new ValueNotifier<AsyncValue<UserProjectSettings>>({ status: 'loading' });

/**
 * Returns the project settings of `workspace`, or `undefined` if it has none yet.
 */
export function useProjectSettings(workspace: WorkspaceId | undefined): ProjectSettings | undefined {
  const store = useContext(ProjectSettingsStoreContext);
  const { daemon, project, workspace: id } = workspace ?? {};
  useEffect(
    () =>
      store === null || daemon === undefined || project === undefined || id === undefined
        ? undefined
        : store.watch({ daemon, project, workspace: id }),
    [store, daemon, project, id],
  );
  // TODO: Read the store from the application once it holds it, which leaves no component without one.
  const settings: ValueListenable<ReadonlyMap<WorkspaceId, ProjectSettings>> = store?.settings ?? NONE;
  return useWatch(settings, (settings) => (workspace === undefined ? undefined : settings.get(workspace)));
}

/**
 * Returns a function that sets the project setting of `workspace` at `path` to `value`, or removes it if `undefined`.
 */
export function useUpdateProjectSettings(
  workspace: WorkspaceId | undefined,
): (path: string[], value: unknown) => Promise<void> {
  const { mutateAsync } = useMutation({
    mutationFn: async ({ path, value }: { path: string[]; value: unknown }, { client }) => {
      if (workspace === undefined) {
        return;
      }

      const daemon = await client.query(daemonQuery(workspace.daemon));
      await daemon.settingsService.updateProjectSettings({
        projectId: workspace.project,
        workspaceId: workspace.workspace,
        updates: [
          {
            path,
            value: value === undefined ? { case: 'unset', value: {} } : { case: 'json', value: JSON.stringify(value) },
          },
        ],
      });
    },
    onError: (error: unknown) => {
      console.error('settings: save failed', error);
    },
  });

  return (path, value) => mutateAsync({ path, value });
}

/**
 * Returns the `project`'s user settings, or `undefined` until they are read.
 */
export function useUserProjectSettings(project: ProjectId | undefined): UserProjectSettings | undefined {
  const { settings } = useApplicationManager();
  return useWatch(project === undefined ? NO_PROJECT : settings.userProject(project), ({ value }) => value);
}

/**
 * Returns a function that merges `changes` into `section` of the user project settings of `project`.
 *
 * A change of `undefined` removes the setting.
 */
export function useUpdateUserProjectSettingsSection<S extends keyof UserProjectSettings>(
  project: ProjectId,
  section: S,
): (changes: Partial<NonNullable<UserProjectSettings[S]>>) => void {
  const { settings } = useApplicationManager();

  return (changes) => {
    const user = settings.userProject(project);
    const merge = () => {
      const current = user.peek().value ?? {};
      const merged = Object.entries({ ...current[section], ...changes }).filter(([, value]) => value !== undefined);
      settings.setUserProject(project, { ...current, [section]: Object.fromEntries(merged) });
    };

    if (user.peek().status === 'data') {
      merge();
    } else {
      // TODO: Log this properly
      user.peekPromise().then(merge, (error: unknown) => {
        console.error('settings: load failed', error);
      });
    }
  };
}
