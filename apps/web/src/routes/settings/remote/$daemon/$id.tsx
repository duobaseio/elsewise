import { DEFAULT_ROUTES } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { Suspense } from 'react';
import { useSettingsManager } from '@/settings/settings-manager';
import { PanelError } from '../../-panel-error';

export const Route = createFileRoute('/settings/remote/$daemon/$id')({
  component: RemotePanel,
  errorComponent: PanelError,
});

function RemotePanel() {
  const { daemon, id } = Route.useParams();
  const panel = useSettingsManager((settings) => settings.remotePanels.find((panel) => panel.id === id));
  if (panel === undefined) {
    return <Navigate replace to={DEFAULT_ROUTES.settings.appearance} />;
  }

  return (
    <Suspense>
      <panel.component id={daemon} />
    </Suspense>
  );
}
