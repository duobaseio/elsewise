import { Input } from '@elsewise/components/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@elsewise/components/components/select';
import { Separator } from '@elsewise/components/components/separator';
import { Page, Row } from '@elsewise/components/components/settings';
import { Switch } from '@elsewise/components/components/switch';
import { useDraft } from '@elsewise/components/lib/draft';
import {
  type CloseActivation,
  DEFAULT_DAEMON_SETTINGS,
  type FrontendSettings,
  type SettingsSearchTerm,
} from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useSyncExternalStore } from 'react';
import { LOCAL_DAEMON_ID, useDaemon } from '@/daemon/daemons-manager';
import { useFrontendSettings } from '@/settings/settings';
import { useUpdateFrontendSettingsSection } from '@/settings/settings-manager';
import { PatternRow } from '../-pattern-row';
import { TabTooltipsHelp, UniqueTabNamesHelp } from './-help';

export const Route = createFileRoute('/settings/local/workspace/')({ component: Workspace });

export const WORKSPACE_TERMS = {
  defaultBranchPrefix: {
    label: 'Default branch prefix',
    keywords: ['branch', 'prefix', 'git', 'worktree', 'new', 'name'],
  },
  exclusions: {
    label: 'Excluded files',
    keywords: ['exclude', 'ignore', 'index', 'watch', 'changes', 'globs', 'patterns', 'folders', 'node_modules'],
  },
  closeActivation: {
    label: 'Tab after close',
    keywords: ['close', 'tab', 'neighbour', 'left', 'right', 'recent', 'activate', 'focus'],
  },
  tabTooltips: {
    label: 'Tab tooltips',
    keywords: ['tooltip', 'hover', 'tab', 'path', 'name', 'hint'],
  },
  uniqueTabNames: {
    label: 'Unique tab names',
    keywords: ['folder', 'directory', 'path', 'tab', 'name', 'same', 'duplicate', 'prefix'],
  },
  unsavedBadges: {
    label: 'Unsaved badges',
    keywords: ['unsaved', 'dirty', 'dot', 'tab', 'changes', 'indicator'],
  },
} as const satisfies Record<keyof FrontendSettings['workspace'] | 'exclusions', SettingsSearchTerm>;

const CLOSE_ACTIVATIONS: Record<CloseActivation, string> = {
  left: 'Tab on the left',
  right: 'Tab on the right',
  recent: 'Most recent tab',
};

export function Workspace() {
  const workspace = useFrontendSettings(undefined, (settings) => settings.workspace);
  const set = useUpdateFrontendSettingsSection('workspace');
  const [defaultBranchPrefix, setDefaultBranchPrefix] = useDraft(workspace.defaultBranchPrefix);

  const local = useDaemon(LOCAL_DAEMON_ID);
  const subscribe = useCallback((listener: () => void) => local.onSettingsChange(listener), [local]);
  const fileSystem = useSyncExternalStore(subscribe, () => local.settings.fileSystem);
  const [exclusions, setExclusions] = useDraft(fileSystem.exclusions, { initial: (patterns) => patterns });
  const saveExclusions = (patterns: readonly string[]) => {
    setExclusions(patterns);
    void local.updateSettings([{ path: ['fileSystem', 'exclusions'], value: patterns }]).catch((error: unknown) => {
      console.error('settings: save failed on daemon local', error);
      setExclusions(local.settings.fileSystem.exclusions);
    });
  };
  const defaults = DEFAULT_DAEMON_SETTINGS.fileSystem.exclusions;

  return (
    <Page title="Workspace">
      <Row
        id="defaultBranchPrefix"
        label={WORKSPACE_TERMS.defaultBranchPrefix.label}
        description="The default branch prefix for new workspaces."
      >
        <Input
          aria-label={WORKSPACE_TERMS.defaultBranchPrefix.label}
          className="w-40"
          size="sm"
          onChange={(event) => {
            setDefaultBranchPrefix(event.target.value);
            set({ defaultBranchPrefix: event.target.value });
          }}
          placeholder="None"
          spellCheck={false}
          value={defaultBranchPrefix}
        />
      </Row>

      <PatternRow
        id="exclusions"
        label={WORKSPACE_TERMS.exclusions.label}
        description="Exclude matching files and folders from being indexed."
        duplicate={(pattern) => `“${pattern}” is already excluded.`}
        patterns={exclusions}
        onChange={saveExclusions}
        onReset={
          exclusions.length !== defaults.length || exclusions.some((pattern, index) => pattern !== defaults[index])
            ? () => saveExclusions(defaults)
            : undefined
        }
      />

      <Separator />

      <Row
        id="closeActivation"
        label={WORKSPACE_TERMS.closeActivation.label}
        description="The tab shown after closing the current tab."
      >
        <Select
          items={CLOSE_ACTIVATIONS}
          onValueChange={(closeActivation) => {
            if (closeActivation) {
              set({ closeActivation });
            }
          }}
          value={workspace.closeActivation}
        >
          <SelectTrigger aria-label={WORKSPACE_TERMS.closeActivation.label} autoWidth size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(CLOSE_ACTIVATIONS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      <Row
        id="tabTooltips"
        label={WORKSPACE_TERMS.tabTooltips.label}
        description="Show a tooltip when hovering over a tab."
        help={<TabTooltipsHelp enabled={workspace.tabTooltips} />}
      >
        <Switch
          aria-label={WORKSPACE_TERMS.tabTooltips.label}
          checked={workspace.tabTooltips}
          onCheckedChange={(tabTooltips) => set({ tabTooltips })}
        />
      </Row>

      <Separator />

      <Row
        id="uniqueTabNames"
        label={WORKSPACE_TERMS.uniqueTabNames.label}
        description="Distinguish file tabs that share a name by their folders."
        help={<UniqueTabNamesHelp enabled={workspace.uniqueTabNames} />}
      >
        <Switch
          aria-label={WORKSPACE_TERMS.uniqueTabNames.label}
          checked={workspace.uniqueTabNames}
          onCheckedChange={(uniqueTabNames) => set({ uniqueTabNames })}
        />
      </Row>

      <Row
        id="unsavedBadges"
        label={WORKSPACE_TERMS.unsavedBadges.label}
        description="Indicate unsaved file tabs with a badge."
      >
        <Switch
          aria-label={WORKSPACE_TERMS.unsavedBadges.label}
          checked={workspace.unsavedBadges}
          onCheckedChange={(unsavedBadges) => set({ unsavedBadges })}
        />
      </Row>
    </Page>
  );
}
