import { DEFAULT_ROUTES, useWatch } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { Suspense } from 'react';
import { useApplicationManager } from '@/application-manager';
import { PanelError } from '../../-panel-error';

export const Route = createFileRoute('/settings/remote/$daemon/$id')({
  component: RemotePanel,
  errorComponent: PanelError,
});

function RemotePanel() {
  const { daemon, id } = Route.useParams();
  const panel = useWatch(useApplicationManager().settings.remotePanels, (panels) =>
    panels.find((panel) => panel.id === id),
  );
  if (panel === undefined) {
    return <Navigate replace to={DEFAULT_ROUTES.settings.appearance} />;
  }

  return (
    <Suspense>
      <panel.component id={daemon} />
    </Suspense>
  );
}
