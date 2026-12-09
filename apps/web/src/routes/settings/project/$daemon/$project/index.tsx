import { createFileRoute, Navigate } from '@tanstack/react-router';
import { linkTo } from '@/settings/default-panels';
import { useSettingsManager } from '@/settings/settings-manager';

export const Route = createFileRoute('/settings/project/$daemon/$project/')({ component: Project });

function Project() {
  const { daemon, project } = Route.useParams();
  const first = useSettingsManager((settings) => settings.projectPanels.find((panel) => panel.in === undefined));
  return first !== undefined && <Navigate replace {...linkTo(first, { project: { daemon, project } })} />;
}
