import type { LocalSettingsPanel, ProjectId, SettingsPanel } from '@elsewise/frontend-plugin';
import { ADVANCED_TERMS, Advanced } from '@/routes/settings/local/advanced';
import { APPEARANCE_TERMS, Appearance } from '@/routes/settings/local/appearance';
import { EDITOR_TERMS, Editor } from '@/routes/settings/local/editor';
import { FILE_TREE_TERMS, FileTree } from '@/routes/settings/local/file-tree';
import { KEYMAP_TERMS, Keymap } from '@/routes/settings/local/keymap';
import { TERMINAL_TERMS, Terminal } from '@/routes/settings/local/terminal';
import { WORKSPACE_TERMS, Workspace } from '@/routes/settings/local/workspace';
import type { FileRouteTypes } from '@/routeTree.gen';

export const DEFAULT_PANELS = {
  appearance: {
    scope: 'local',
    id: '@elsewise/settings/appearance',
    label: 'Appearance',
    route: '/settings/local/appearance',
    terms: APPEARANCE_TERMS,
    component: Appearance,
  },
  keymap: {
    scope: 'local',
    id: '@elsewise/settings/keymap',
    label: 'Keymap',
    route: '/settings/local/keymap',
    terms: KEYMAP_TERMS,
    component: Keymap,
  },
  workspace: {
    scope: 'local',
    id: '@elsewise/settings/workspace',
    label: 'Workspace',
    route: '/settings/local/workspace',
    terms: WORKSPACE_TERMS,
    component: Workspace,
  },
  editor: {
    scope: 'local',
    id: '@elsewise/settings/editor',
    label: 'Editor',
    route: '/settings/local/editor',
    terms: EDITOR_TERMS,
    component: Editor,
  },
  fileTree: {
    scope: 'local',
    id: '@elsewise/settings/file-tree',
    label: 'File tree',
    route: '/settings/local/file-tree',
    terms: FILE_TREE_TERMS,
    component: FileTree,
  },
  terminal: {
    scope: 'local',
    id: '@elsewise/settings/terminal',
    label: 'Terminal',
    route: '/settings/local/terminal',
    terms: TERMINAL_TERMS,
    component: Terminal,
  },
  advanced: {
    scope: 'local',
    id: '@elsewise/settings/advanced',
    label: 'Advanced',
    route: '/settings/local/advanced',
    terms: ADVANCED_TERMS,
    component: Advanced,
  },
} as const satisfies Record<string, LocalSettingsPanel & { route: FileRouteTypes['to'] }>;

/**
 * Returns the link to `panel` on `daemon` if it is a remote panel, for `project` if it is a project panel, or to
 * `language`'s page under the editor.
 */
export function linkTo(
  panel: SettingsPanel,
  { language, daemon, project }: { language?: string; daemon?: string; project?: ProjectId } = {},
):
  | { to: FileRouteTypes['to']; params?: undefined }
  | { to: '/settings/local/$id'; params: { id: string } }
  | { to: '/settings/remote/$daemon/$id'; params: { daemon: string; id: string } }
  | { to: '/settings/project/$daemon/$project/$id'; params: { daemon: string; project: string; id: string } }
  | { to: '/settings/local/editor/$language'; params: { language: string } } {
  if (language !== undefined) {
    return { to: '/settings/local/editor/$language', params: { language } };
  }
  if (panel.scope === 'remote' && daemon !== undefined) {
    return { to: '/settings/remote/$daemon/$id', params: { daemon, id: panel.id } };
  }
  if (panel.scope === 'project' && project !== undefined) {
    return { to: '/settings/project/$daemon/$project/$id', params: { ...project, id: panel.id } };
  }

  const route = Object.values(DEFAULT_PANELS).find((other) => other.id === panel.id)?.route;
  return route === undefined ? { to: '/settings/local/$id', params: { id: panel.id } } : { to: route };
}
