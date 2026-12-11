import { useSortable } from '@dnd-kit/react/sortable';
import type { DockviewPanelApi } from 'dockview-react';
import { useContext, useState } from 'react';
import { ApplicationManagerContext } from '@/application-context';
import { CENTERED } from '@/components/drag';
import { DragMonotonicContext } from './draggable-dock';

/**
 * Makes the panel draggable by its tab or by the entire strip if tabless. Does nothing outside an active dock.
 */
export function DraggableTab({ api }: { api: DockviewPanelApi }) {
  const monotonic = useContext(DragMonotonicContext);
  if (monotonic === null) {
    return null;
  }

  // Dockview replaces the tab element on every move across a group/tab index inside a group.
  return <DraggableTabRegistration api={api} key={monotonic} />;
}

function DraggableTabRegistration({ api }: { api: DockviewPanelApi }) {
  const [marker, setMarker] = useState<HTMLElement | null>(null);
  const tab = useContext(ApplicationManagerContext)?.docks.active?.get(api.id)?.tab ?? true;

  useSortable({
    id: api.id,
    index: api.group.panels.findIndex((panel) => panel.id === api.id),
    group: api.group.id,
    type: tab ? 'tab' : 'tabless',
    accept: tab ? 'tab' : () => false,
    collisionDetector: CENTERED,
    element: marker?.closest(tab ? '.dv-tab' : '.dv-tabs-and-actions-container'),
  });
  return <span hidden ref={setMarker} />;
}
