import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@elsewise/components/components/combobox';
import { Icon } from '@elsewise/components/components/icon';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { cn } from '@elsewise/components/lib/utils';
import {
  DEFAULT_ROUTES,
  type LocalSettingsPanel,
  type ProjectId,
  type ProjectSettingsPanel,
  type RemoteSettingsPanel,
  useWatch,
} from '@elsewise/frontend-plugin';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useApplicationManager } from '@/application-manager';
import { LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { projectsQuery } from '@/projects/project-manager';

interface ScopeItem {
  readonly key: string;
  readonly label: string;
  readonly project?: ProjectId;
}

const LOCAL: ScopeItem = {
  key: 'local',
  label: { mac: 'This Mac', windows: 'This PC', linux: 'This machine' }[PLATFORM],
};

/**
 * Selects which settings are shown, this machine, a remote daemon, or a project.
 */
export function ScopeSelect() {
  const navigate = useNavigate();
  const { project } = useSettingsScope();
  const projects = useQuery(projectsQuery(LOCAL_DAEMON_ID)).data ?? [];
  const items: ScopeItem[] = projects.map((other) => ({
    key: `project:${LOCAL_DAEMON_ID}:${other.id}`,
    label: other.name,
    project: { daemon: LOCAL_DAEMON_ID, project: other.id },
  }));
  const selected =
    project === undefined
      ? LOCAL
      : (items.find((item) => item.project?.daemon === project.daemon && item.project?.project === project.project) ?? {
          key: `project:${project.daemon}:${project.project}`,
          label: project.project,
          project,
        });

  return (
    <Combobox
      isItemEqualToValue={(item: ScopeItem, value: ScopeItem) => item.key === value.key}
      items={[
        { value: 'local', items: [LOCAL] },
        { value: 'projects', items },
      ]}
      itemToStringLabel={(item: ScopeItem) => item.label}
      onValueChange={(item: ScopeItem | null) => {
        if (item === null) {
          return;
        }

        void navigate(
          item.project === undefined
            ? { to: DEFAULT_ROUTES.settings.appearance, replace: true }
            : {
                to: '/settings/project/$daemon/$project',
                params: item.project,
                search: { target: 'user', workspace: undefined },
                replace: true,
              },
        );
      }}
      value={selected}
    >
      <div className="px-2 pt-1 pb-1.5">
        <ComboboxPrimitive.Trigger
          aria-label="Settings for"
          className="flex w-full cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-layer-hover focus-visible:bg-layer-hover data-popup-open:bg-layer-hover"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-2xs text-text-3 uppercase">Settings for</span>
            <span className="truncate font-display text-display-sm">{selected.label}</span>
          </span>
          <Icon className="size-4 shrink-0 text-text-3" name="expand" />
        </ComboboxPrimitive.Trigger>
      </div>
      <ComboboxContent align="start">
        <ComboboxInput placeholder="Search" />
        <ComboboxEmpty>No results</ComboboxEmpty>
        <ComboboxList>
          {(group: { value: string; items: ScopeItem[] }) => (
            <ComboboxGroup
              className={cn(group.value === 'projects' && 'my-0.5 ml-3 border-layer-selected border-l pl-1.5')}
              items={group.items}
              key={group.value}
            >
              <ComboboxCollection>
                {(item: ScopeItem) => (
                  <ComboboxItem key={item.key} value={item}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function useSettingsScope(): {
  readonly daemon: string | undefined;
  readonly project: ProjectId | undefined;
  readonly panels: readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[];
} {
  const { daemon, project: projectId } = useParams({ strict: false });
  const project = daemon === undefined || projectId === undefined ? undefined : { daemon, project: projectId };
  const { settings } = useApplicationManager();
  const panels = useWatch<readonly (LocalSettingsPanel | RemoteSettingsPanel | ProjectSettingsPanel)[]>(
    project !== undefined
      ? settings.projectPanels
      : daemon === undefined
        ? settings.localPanels
        : settings.remotePanels,
  );
  return { daemon, project, panels };
}
