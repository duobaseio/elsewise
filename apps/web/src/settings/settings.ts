import {
  type ApplicationCommand,
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_COMMANDS,
  DEFAULT_FRONTEND_SETTINGS,
  DEFAULT_KEYS,
  DEFAULT_ROUTES,
  type EditorLanguageSettings,
  type FrontendSettings,
  type ProjectSettings,
  type UserProjectSettings,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { LANGUAGES } from '@/settings/languages';
import { useProjectSettings, useUserProjectSettings } from '@/settings/project-settings';

export const OPEN_SETTINGS: ApplicationCommand = {
  scope: 'application',
  id: DEFAULT_COMMANDS.application.settings.open,
  group: DEFAULT_COMMAND_GROUPS.application.id,
  label: 'Settings',
  defaultKeys: DEFAULT_KEYS.application.settings.open,
  run: ({ router }) => {
    if (!router.state.location.pathname.startsWith('/settings')) {
      void router.navigate({ to: DEFAULT_ROUTES.settings.last });
    }

    return true;
  },
};

// TODO: All these should go through the settings manager.

/**
 * The application's settings.
 */
export const frontendSettingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: async (): Promise<FrontendSettings> =>
    (await window.bridge?.settings?.frontend()) ?? DEFAULT_FRONTEND_SETTINGS,
  staleTime: 'static',
  gcTime: Number.POSITIVE_INFINITY,
});

/**
 * Returns the resolved frontend settings for the given workspace.
 */
export function useFrontendSettings(workspace: WorkspaceId | undefined): FrontendSettings;
export function useFrontendSettings<T>(
  workspace: WorkspaceId | undefined,
  select: (settings: FrontendSettings) => T,
): T;
export function useFrontendSettings<T>(
  workspace: WorkspaceId | undefined,
  select?: (settings: FrontendSettings) => T,
): FrontendSettings | T {
  const projectSettings = useProjectSettings(workspace);
  const userSettings = useUserProjectSettings(workspace);

  return useSuspenseQuery({
    ...frontendSettingsQuery,
    select: (frontend) => {
      const settings = resolveFrontendSettings(frontend, projectSettings, userSettings);
      return select === undefined ? settings : select(settings);
    },
  }).data;
}

/**
 * Returns `frontend` with each setting that `project` or `user` has in its place, `user` first.
 *
 * A list replaces the one below it, and a language's values are merged into the language's own.
 */
export function resolveFrontendSettings(
  frontend: FrontendSettings,
  project: ProjectSettings | undefined,
  user: UserProjectSettings | undefined,
): FrontendSettings {
  if (project === undefined && user === undefined) {
    return frontend;
  }

  const languages = { ...frontend.editor.languages };
  for (const [name, values] of Object.entries(user?.editor?.languages ?? {})) {
    languages[name] = { ...languages[name], ...values };
  }

  return {
    ...frontend,
    editor: {
      ...frontend.editor,
      tabSize: user?.editor?.tabSize ?? frontend.editor.tabSize,
      visualGuides: user?.editor?.visualGuides ?? frontend.editor.visualGuides,
      languages,
    },
    fileTree: {
      ...frontend.fileTree,
      hidden: user?.fileTree?.hidden ?? project?.fileTree?.hidden ?? frontend.fileTree.hidden,
    },
    workspace: {
      ...frontend.workspace,
      defaultBranchPrefix:
        user?.workspace?.defaultBranchPrefix ??
        project?.workspace?.defaultBranchPrefix ??
        frontend.workspace.defaultBranchPrefix,
    },
  };
}

/**
 * Returns the override for `key` in `language`, or the editor's setting otherwise, as `workspace` has them.
 *
 * `language` is CodeMirror's name for the language, e.g. `TypeScript`.
 */
export function useEditorSettings<K extends keyof EditorLanguageSettings>(
  workspace: WorkspaceId | undefined,
  language: string | undefined,
  key: K,
): EditorLanguageSettings[K] {
  const name = language === undefined ? undefined : (LANGUAGES[language]?.name ?? language);
  return useFrontendSettings(workspace, ({ editor }) => {
    const defaults: EditorLanguageSettings = editor;
    const overrides: Partial<EditorLanguageSettings> | undefined =
      name === undefined ? undefined : editor.languages[name];
    return overrides?.[key] ?? defaults[key];
  });
}

/**
 * Returns a function that applies `update` to the settings.
 */
export function useUpdateFrontendSettings(): (update: (settings: FrontendSettings) => FrontendSettings) => void {
  const client = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: async (next: FrontendSettings) => window.bridge?.settings?.setFrontend(next),
    onError: (error: unknown) => {
      console.error('settings: save failed', error);
    },
  });

  return (update) => {
    const next = client.setQueryData(frontendSettingsQuery.queryKey, (current) => current && update(current));
    if (next) {
      mutate(next);
    }
  };
}

/**
 * Returns a function that merges `changes` into the settings' `section`.
 */
export function useUpdateFrontendSettingsSection<S extends keyof FrontendSettings>(
  section: S,
): (changes: Partial<FrontendSettings[S]>) => void {
  const update = useUpdateFrontendSettings();
  return (changes) => update((settings) => ({ ...settings, [section]: { ...settings[section], ...changes } }));
}

const SYSTEM_DARK = '(prefers-color-scheme: dark)';

/**
 * Returns the brightness.
 */
export function useBrightness(): 'light' | 'dark' {
  const brightness = useFrontendSettings(undefined, (settings) => settings.appearance.brightness);
  const systemDark = useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(SYSTEM_DARK);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => matchMedia(SYSTEM_DARK).matches,
  );

  return brightness === 'system' ? (systemDark ? 'dark' : 'light') : brightness;
}
