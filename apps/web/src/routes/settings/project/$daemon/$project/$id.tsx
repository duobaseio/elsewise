import { createFileRoute, Navigate } from '@tanstack/react-router';
import { Suspense } from 'react';
import { useSettingsPanels } from '@/settings/settings-panel-manager';
import { PanelError } from '../../../-panel-error';

export const Route = createFileRoute('/settings/project/$daemon/$project/$id')({
  component: ProjectPanel,
  errorComponent: PanelError,
});

function ProjectPanel() {
  const { daemon, project, id } = Route.useParams();
  const panel = useSettingsPanels((settings) => settings.projectPanels.find((panel) => panel.id === id));
  if (panel === undefined) {
    return <Navigate params={{ daemon, project }} replace to="/settings/project/$daemon/$project" />;
  }

  return (
    <Suspense>
      <panel.component id={{ daemon, project }} />
    </Suspense>
  );
}
