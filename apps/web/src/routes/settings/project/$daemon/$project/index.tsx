import { useWatch } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { useApplicationManager } from '@/application-manager';
import { linkTo } from '@/settings/default-panels';

export const Route = createFileRoute('/settings/project/$daemon/$project/')({ component: Project });

function Project() {
  const { daemon, project } = Route.useParams();
  const first = useWatch(useApplicationManager().settings.projectPanels, (panels) =>
    panels.find((panel) => panel.in === undefined),
  );
  return first !== undefined && <Navigate replace {...linkTo(first, { project: { daemon, project } })} />;
}
