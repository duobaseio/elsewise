import { Page } from '@elsewise/components/components/settings';
import type { SettingsSearchTerm } from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { EnvironmentRow } from '@/routes/settings/local/-environment-row';
import { TERMINAL_TERMS } from '@/routes/settings/local/terminal';
import { useUpdateUserProjectSettingsSection, useUserProjectSettings } from '@/settings/project-settings';
import { TargetRow, useTarget } from '../-target-select';

export const Route = createFileRoute('/settings/project/$daemon/$project/terminal/')({
  component: ProjectTerminal,
});

export const PROJECT_TERMINAL_TERMS = {
  environment: TERMINAL_TERMS.environment,
} as const satisfies Record<string, SettingsSearchTerm>;

export function ProjectTerminal() {
  const id = Route.useParams();
  const { workspace } = useTarget(id);
  const environment = useUserProjectSettings(id)?.terminal?.environment ?? {};
  const set = useUpdateUserProjectSettingsSection(id, 'terminal');

  return (
    <Page title="Terminal" scope={<TargetRow project={id} />} disabled={workspace !== undefined}>
      <EnvironmentRow
        id="environment"
        label={PROJECT_TERMINAL_TERMS.environment.label}
        description="A new terminal's environment variables."
        environment={environment}
        onChange={(environment) =>
          set({ environment: Object.keys(environment).length === 0 ? undefined : environment })
        }
      />
    </Page>
  );
}
