import { Input } from '@elsewise/components/components/input';
import { Page, Row } from '@elsewise/components/components/settings';
import { useDraft } from '@elsewise/components/lib/draft';
import type { SettingsSearchTerm } from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useSyncExternalStore } from 'react';
import { useDaemon } from '@/daemon/daemons-manager';
import { PatternRow } from '@/routes/settings/local/-pattern-row';
import { WORKSPACE_TERMS } from '@/routes/settings/local/workspace';
import {
  useProjectSettings,
  useUpdateProjectSettings,
  useUpdateUserProjectSettingsSection,
  useUserProjectSettings,
} from '@/settings/project-settings';
import { useFrontendSettings } from '@/settings/settings';
import { TargetRow, useTarget } from '../-target-select';

export const Route = createFileRoute('/settings/project/$daemon/$project/workspace/')({
  component: ProjectWorkspace,
});

export const PROJECT_WORKSPACE_TERMS = {
  defaultBranchPrefix: WORKSPACE_TERMS.defaultBranchPrefix,
  exclusions: WORKSPACE_TERMS.exclusions,
} as const satisfies Record<string, SettingsSearchTerm>;

export function ProjectWorkspace() {
  const id = Route.useParams();
  const { workspace } = useTarget(id);
  const frontend = useFrontendSettings(undefined, (settings) => settings.workspace.defaultBranchPrefix);
  const user = useUserProjectSettings(id);
  const project = useProjectSettings(workspace);
  const setUser = useUpdateUserProjectSettingsSection(id, 'workspace');
  const setProject = useUpdateProjectSettings(workspace);

  const savedPrefix =
    workspace === undefined ? user?.workspace?.defaultBranchPrefix : project?.workspace?.defaultBranchPrefix;
  const [prefix, setPrefix] = useDraft(savedPrefix ?? frontend);
  const savePrefix = (value: string | undefined) => {
    if (workspace === undefined) {
      setUser({ defaultBranchPrefix: value });
    } else {
      void setProject(['workspace', 'defaultBranchPrefix'], value).catch(() => setPrefix(savedPrefix ?? frontend));
    }
  };

  const daemon = useDaemon(id.daemon);
  const subscribe = useCallback((listener: () => void) => daemon.onSettingsChange(listener), [daemon]);
  const inherited = useSyncExternalStore(subscribe, () => daemon.settings.fileSystem.exclusions);
  const savedExclusions = project?.fileSystem?.exclusions;
  const [exclusions, setExclusions] = useDraft(savedExclusions, { initial: (patterns) => patterns });
  const saveExclusions = (patterns: readonly string[] | undefined) => {
    setExclusions(patterns);
    void setProject(['fileSystem', 'exclusions'], patterns).catch(() => setExclusions(savedExclusions));
  };

  return (
    <Page title="Workspace" scope={<TargetRow project={id} />}>
      <Row
        id="defaultBranchPrefix"
        label={PROJECT_WORKSPACE_TERMS.defaultBranchPrefix.label}
        description="The default branch prefix for new workspaces."
        inherited={savedPrefix === undefined}
        onReset={savedPrefix === undefined ? undefined : () => savePrefix(undefined)}
      >
        <Input
          aria-label={PROJECT_WORKSPACE_TERMS.defaultBranchPrefix.label}
          className="h-7 w-40 rounded-[min(var(--radius-md),12px)] text-sm"
          onBlur={() => {
            if (prefix !== (savedPrefix ?? frontend)) {
              savePrefix(prefix);
            }
          }}
          onChange={(event) => setPrefix(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            }
          }}
          placeholder="None"
          spellCheck={false}
          value={prefix}
        />
      </Row>

      <PatternRow
        id="exclusions"
        label={PROJECT_WORKSPACE_TERMS.exclusions.label}
        description="Exclude matching files and folders from being indexed."
        duplicate={(pattern) => `“${pattern}” is already excluded.`}
        patterns={exclusions ?? inherited}
        inherited={exclusions === undefined}
        disabled={workspace === undefined}
        onChange={saveExclusions}
        onReset={exclusions === undefined ? undefined : () => saveExclusions(undefined)}
      />
    </Page>
  );
}
