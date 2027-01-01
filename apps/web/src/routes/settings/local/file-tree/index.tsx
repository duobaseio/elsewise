import { Page, Row } from '@elsewise/components/components/settings';
import { Switch } from '@elsewise/components/components/switch';
import { DEFAULT_FRONTEND_SETTINGS, type FrontendSettings, type SettingsSearchTerm } from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { useFrontendSettings } from '@/settings/settings';
import { useUpdateFrontendSettingsSection } from '@/settings/settings-manager';
import { PatternRow } from '../-pattern-row';
import { GitStatusBadgesHelp, IndentGuidesHelp, PathTooltipsHelp } from './-help';

export const Route = createFileRoute('/settings/local/file-tree/')({ component: FileTree });

export const FILE_TREE_TERMS = {
  gitStatusBadges: {
    label: 'Git status badges',
    keywords: ['file tree', 'letters', 'markers', 'decorations', 'modified', 'changed files', 'git'],
  },
  indentGuides: { label: 'Indent guides', keywords: ['file tree', 'indentation', 'lines', 'nesting', 'levels'] },
  pathTooltips: { label: 'Path tooltips', keywords: ['file tree', 'tooltip', 'hover', 'path', 'location', 'hint'] },
  hidden: {
    label: 'Hidden files',
    keywords: ['file tree', 'exclude', 'ignore', 'globs', 'patterns', 'folders'],
  },
} as const satisfies Record<keyof FrontendSettings['fileTree'], SettingsSearchTerm>;

export function FileTree() {
  const fileTree = useFrontendSettings(undefined, (settings) => settings.fileTree);
  const set = useUpdateFrontendSettingsSection('fileTree');
  const defaults = DEFAULT_FRONTEND_SETTINGS.fileTree.hidden;

  return (
    <Page title="File tree">
      <Row
        id="gitStatusBadges"
        label={FILE_TREE_TERMS.gitStatusBadges.label}
        description="Indicate changed files in the file tree with a badge."
        help={<GitStatusBadgesHelp enabled={fileTree.gitStatusBadges}>Requires a git repository.</GitStatusBadgesHelp>}
      >
        <Switch
          aria-label={FILE_TREE_TERMS.gitStatusBadges.label}
          checked={fileTree.gitStatusBadges}
          onCheckedChange={(gitStatusBadges) => set({ gitStatusBadges })}
        />
      </Row>

      <Row
        id="indentGuides"
        label={FILE_TREE_TERMS.indentGuides.label}
        description="Show a vertical line for each folder level in the file tree."
        help={<IndentGuidesHelp enabled={fileTree.indentGuides} />}
      >
        <Switch
          aria-label={FILE_TREE_TERMS.indentGuides.label}
          checked={fileTree.indentGuides}
          onCheckedChange={(indentGuides) => set({ indentGuides })}
        />
      </Row>

      <Row
        id="pathTooltips"
        label={FILE_TREE_TERMS.pathTooltips.label}
        description="Show the path when hovering over a file or folder."
        help={<PathTooltipsHelp enabled={fileTree.pathTooltips} />}
      >
        <Switch
          aria-label={FILE_TREE_TERMS.pathTooltips.label}
          checked={fileTree.pathTooltips}
          onCheckedChange={(pathTooltips) => set({ pathTooltips })}
        />
      </Row>

      <PatternRow
        id="hidden"
        label={FILE_TREE_TERMS.hidden.label}
        description="Hide matching files and folders in the file tree."
        duplicate={(pattern) => `“${pattern}” is already hidden.`}
        patterns={fileTree.hidden}
        onChange={(hidden) => set({ hidden: [...hidden] })}
        onReset={
          fileTree.hidden.length !== defaults.length ||
          fileTree.hidden.some((pattern, index) => pattern !== defaults[index])
            ? () => set({ hidden: [...defaults] })
            : undefined
        }
      />
    </Page>
  );
}
