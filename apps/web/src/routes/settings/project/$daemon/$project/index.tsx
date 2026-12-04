import { createFileRoute, Navigate } from '@tanstack/react-router';
import { useSettingsPanels } from '@/settings/settings-panel-manager';

export const Route = createFileRoute('/settings/project/$daemon/$project/')({ component: Project });

function Project() {
  const { daemon, project } = Route.useParams();
  const first = useSettingsPanels((settings) => settings.projectPanels.find((panel) => panel.in === undefined));
  if (first !== undefined) {
    return <Navigate params={{ daemon, project, id: first.id }} replace to="/settings/project/$daemon/$project/$id" />;
  }

  return (
    <div className="flex h-full items-center justify-center text-sm text-text-3">This project has no settings yet.</div>
  );
}
