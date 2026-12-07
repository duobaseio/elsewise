import { Page } from '@elsewise/components/components/settings';
import { useDraft } from '@elsewise/components/lib/draft';
import type { SettingsSearchTerm } from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { PatternRow } from '@/routes/settings/local/-pattern-row';
import { FILE_TREE_TERMS } from '@/routes/settings/local/file-tree';
import {
  useProjectSettings,
  useUpdateProjectSettings,
  useUpdateUserProjectSettingsSection,
  useUserProjectSettings,
} from '@/settings/project-settings';
import { useFrontendSettings } from '@/settings/settings';
import { TargetRow, useTarget } from '../-target-select';

export const Route = createFileRoute('/settings/project/$daemon/$project/file-tree/')({
  component: ProjectFileTree,
});

export const PROJECT_FILE_TREE_TERMS = {
  hidden: FILE_TREE_TERMS.hidden,
} as const satisfies Record<string, SettingsSearchTerm>;

export function ProjectFileTree() {
  const id = Route.useParams();
  const { workspace } = useTarget(id);
  const frontend = useFrontendSettings(undefined, (settings) => settings.fileTree.hidden);
  const user = useUserProjectSettings(id);
  const project = useProjectSettings(workspace);
  const setUser = useUpdateUserProjectSettingsSection(id, 'fileTree');
  const setProject = useUpdateProjectSettings(workspace);

  const saved = workspace === undefined ? user?.fileTree?.hidden : project?.fileTree?.hidden;
  const [hidden, setHidden] = useDraft(saved, { initial: (patterns) => patterns });
  const set = (patterns: readonly string[] | undefined) => {
    setHidden(patterns);
    if (workspace === undefined) {
      setUser({ hidden: patterns === undefined ? undefined : [...patterns] });
    } else {
      void setProject(['fileTree', 'hidden'], patterns).catch(() => setHidden(saved));
    }
  };

  return (
    <Page title="File tree" scope={<TargetRow project={id} />}>
      <PatternRow
        id="hidden"
        label={PROJECT_FILE_TREE_TERMS.hidden.label}
        description="Hide matching files and folders in the file tree."
        duplicate={(pattern) => `“${pattern}” is already hidden.`}
        patterns={hidden ?? frontend}
        inherited={hidden === undefined}
        onChange={set}
        onReset={hidden === undefined ? undefined : () => set(undefined)}
      />
    </Page>
  );
}
