import { DEFAULT_ROUTES, useWatch } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { Suspense } from 'react';
import { useApplicationManager } from '@/application-manager';
import { PanelError } from '../-panel-error';

export const Route = createFileRoute('/settings/local/$id')({ component: LocalPanel, errorComponent: PanelError });

function LocalPanel() {
  const { id } = Route.useParams();
  const panel = useWatch(useApplicationManager().settings.localPanels, (panels) =>
    panels.find((panel) => panel.id === id),
  );
  if (panel === undefined) {
    return <Navigate replace to={DEFAULT_ROUTES.settings.appearance} />;
  }

  return (
    <Suspense>
      <panel.component />
    </Suspense>
  );
}
