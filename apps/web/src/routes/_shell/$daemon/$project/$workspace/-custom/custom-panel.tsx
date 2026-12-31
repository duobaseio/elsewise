import { type CustomPanelHandle, type Panel, useRefresh, useWatch } from '@elsewise/frontend-plugin';
import type { IDockviewPanelHeaderProps, IDockviewPanelProps } from 'dockview-react';
import { type ReactNode, useRef } from 'react';
import { useApplicationManager } from '@/application-context';
import type { ApplicationManager } from '@/application-manager';
import type { DockManager } from '@/dock/dock-manager';
import { isCustomPanel } from '@/dock/dock-store';
import { PluginBoundary } from '@/plugins/plugin-boundary';
import { usePanelFocus } from '../-dock/panel';

/**
 * A custom panel's header, which renders the header of the panel's source once that source is added.
 */
export function CustomHeader(props: Pick<IDockviewPanelHeaderProps, 'api'>) {
  const custom = useCustomPanel(props.api.id);

  return (
    custom && (
      <PluginBoundary name={`Header of panel source ${custom.source.id}`}>
        <custom.source.header application={custom.application} dock={custom.dock} panel={custom.panel} />
      </PluginBoundary>
    )
  );
}

export function customTooltip(application: ApplicationManager, dock: DockManager, panel: Panel): ReactNode | null {
  const source = application.docks.panelSources.peek().find((other) => other.id === panel.type);
  if (source?.tooltip === undefined || !isCustomPanel(panel)) {
    return null;
  }

  try {
    const tooltip = source.tooltip(application, dock, panel);
    return tooltip === null ? null : (
      <PluginBoundary name={`Tooltip of panel source ${source.id}`}>{tooltip}</PluginBoundary>
    );
  } catch (error) {
    console.error(`Tooltip of panel source ${source.id} failed`, error);
    return null;
  }
}

export function CustomPanelContent(props: IDockviewPanelProps) {
  const custom = useCustomPanel(props.api.id);
  const handle = useRef<CustomPanelHandle>(null);
  usePanelFocus(custom === null ? null : () => handle.current?.focus());

  return (
    custom && (
      <PluginBoundary name={`Panel of panel source ${custom.source.id}`}>
        <custom.source.panel application={custom.application} dock={custom.dock} panel={custom.panel} ref={handle} />
      </PluginBoundary>
    )
  );
}

function useCustomPanel(id: string) {
  const application = useApplicationManager();
  const { docks } = application;
  const dock = useRefresh(docks.onChange, () => docks.active);
  const panel = useRefresh(docks.onChange, () => docks.active?.get(id) ?? null);
  const source = useWatch(docks.panelSources, (sources) => sources.find((other) => other.id === panel?.type) ?? null);

  return dock === null || panel === null || !isCustomPanel(panel) || source === null
    ? null
    : { application, dock, panel, source };
}
