import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
} from '@elsewise/components/components/combobox';
import { Row } from '@elsewise/components/components/settings';
import type { ProjectId, WorkspaceId } from '@elsewise/frontend-plugin';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Fragment } from 'react';
import { workspacesQuery } from '@/projects/workspace-manager';

interface TargetGroup {
  readonly label: string | null;
  readonly value: string;
  readonly items: readonly TargetItem[];
}

interface TargetItem {
  readonly label: string;
  readonly value: string | undefined;
}

const USER: TargetItem = { label: 'User', value: undefined };

/**
 * A row that selects whether a `project` settings page updates the user or workspace settings.
 */
export function TargetRow({ project }: { project: ProjectId }) {
  const { workspace, workspaces, select } = useTarget(project);
  const items: TargetItem[] = workspaces.map((other) => ({ label: other.name, value: other.id }));
  const groups: TargetGroup[] = [{ label: null, value: 'user', items: [USER] }];
  if (items.length > 0) {
    groups.push({ label: 'Workspaces', value: 'workspaces', items });
  }

  return (
    <Row
      id="scope"
      label="Scope"
      description="The project settings that are shown."
      help={
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-3 py-2">
          <dt>User</dt>
          <dd className="text-text-2">Stored on this machine.</dd>
          <dt>Workspace</dt>
          <dd className="text-text-2">
            Committed as <code className="font-mono">.elsewise/settings.json</code>.
          </dd>
        </dl>
      }
    >
      <Combobox
        autoHighlight
        isItemEqualToValue={(item: TargetItem, value: TargetItem) => item.value === value.value}
        items={groups}
        onValueChange={(item: TargetItem | null) => {
          if (item !== null) {
            select(item.value);
          }
        }}
        value={items.find((item) => item.value === workspace?.workspace) ?? USER}
      >
        <ComboboxTrigger aria-label="Scope" className="w-40" size="sm">
          <ComboboxValue />
        </ComboboxTrigger>
        <ComboboxContent align="end" className="w-auto max-w-72 min-w-(--anchor-width)">
          <ComboboxInput placeholder="Search workspaces" />
          <ComboboxEmpty>No workspaces found</ComboboxEmpty>
          <ComboboxList>
            {(group: TargetGroup, index: number) => (
              <Fragment key={group.value}>
                {index > 0 && <ComboboxSeparator />}
                <ComboboxGroup items={group.items}>
                  {group.label !== null && <ComboboxLabel>{group.label}</ComboboxLabel>}
                  <ComboboxCollection>
                    {(item: TargetItem) => (
                      <ComboboxItem key={item.value ?? ''} value={item}>
                        {item.label}
                      </ComboboxItem>
                    )}
                  </ComboboxCollection>
                </ComboboxGroup>
              </Fragment>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Row>
  );
}

/**
 * Returns whether a `project` settings page updates the user or workspace settings.
 */
export function useTarget(project: ProjectId): {
  /**
   * The workspace whose project settings are edited, or `undefined` for the user project settings.
   */
  readonly workspace: WorkspaceId | undefined;

  /**
   * The project's workspaces with the main one first.
   */
  readonly workspaces: readonly { readonly id: string; readonly name: string }[];

  /**
   * Selects the workspace with `id`, or the user project settings if `undefined`, as what the pages edit.
   */
  readonly select: (id: string | undefined) => void;
} {
  const navigate = useNavigate();
  const { target, workspace } = useSearch({ from: '/settings/project/$daemon/$project' });
  const workspaces = useSuspenseQuery(workspacesQuery(project.daemon, project.project)).data;
  const edited =
    target === 'workspace' ? (workspaces.find((other) => other.id === workspace) ?? workspaces[0]) : undefined;

  return {
    workspace: edited === undefined ? undefined : { ...project, workspace: edited.id },
    workspaces,
    select: (id) =>
      void navigate({
        to: '.',
        replace: true,
        search: { target: id === undefined ? 'user' : 'workspace', workspace: id },
      }),
  };
}
