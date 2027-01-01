import { useWatch } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { Suspense } from 'react';
import { useApplicationManager } from '@/application-manager';
import { PanelError } from '../../../-panel-error';
import { TargetRow, useTarget } from './-target-select';

export const Route = createFileRoute('/settings/project/$daemon/$project/$id')({
  component: ProjectPanel,
  errorComponent: PanelError,
});

function ProjectPanel() {
  const { daemon, project, id } = Route.useParams();
  const { workspace } = useTarget({ daemon, project });
  const panel = useWatch(useApplicationManager().settings.projectPanels, (panels) =>
    panels.find((panel) => panel.id === id),
  );
  if (panel === undefined) {
    return <Navigate params={{ daemon, project }} replace to="/settings/project/$daemon/$project" />;
  }

  return (
    <Suspense>
      <panel.component
        id={{ daemon, project }}
        workspace={workspace}
        scope={<TargetRow project={{ daemon, project }} />}
      />
    </Suspense>
  );
}
