import { Button } from '@elsewise/components/components/button';
import { Icon } from '@elsewise/components/components/icon';
import { Kbd } from '@elsewise/components/components/kbd';
import { SidebarContent } from '@elsewise/components/components/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@elsewise/components/components/tooltip';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { type ISplitviewPanelProps, Orientation, SplitviewReact, type SplitviewReadyEvent } from 'dockview-react';
import { useApplicationManager } from '@/application-context';
import { useKeymap } from '@/command/command-manager';
import { Header } from '@/components/header';
import { OPEN_SETTINGS } from '@/settings/settings';
import { Projects } from './-projects/projects';

import 'dockview-react/dist/styles/dockview.css';
import './dockview.css';

export const Route = createFileRoute('/_shell')({ component: Shell });

type PanelKind = keyof typeof PANELS;
const PANELS = { sidebar: SidebarPanel, main: MainPanel };

function Shell() {
  const onReady = (event: SplitviewReadyEvent) => {
    event.api.addPanel({
      id: 'main',
      component: 'main' satisfies PanelKind,
      minimumSize: 10,
    });
    event.api.addPanel({
      id: 'sidebar',
      component: 'sidebar' satisfies PanelKind,
      index: 0,
      minimumSize: 80,
      size: 350,
    });
  };

  return (
    <div className="dockview-theme-elsewise h-dvh bg-background text-foreground">
      <SplitviewReact
        components={PANELS}
        onReady={onReady}
        orientation={Orientation.HORIZONTAL}
        proportionalLayout={false}
      />
    </div>
  );
}

function SidebarPanel(_props: ISplitviewPanelProps) {
  const { commands } = useApplicationManager();
  const key = useKeymap(({ commands }) => commands.get(OPEN_SETTINGS.id)?.[0]);

  return (
    <div className="flex h-full select-none flex-col bg-surface">
      <Header trafficLights />
      <SidebarContent>
        <Projects />
      </SidebarContent>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={OPEN_SETTINGS.label}
              className="mt-auto mr-1.25 mb-1.25 ml-auto size-9.5 text-text-3 in-data-[density=compact]:mr-2 in-data-[density=compact]:mb-2 in-data-[density=compact]:size-8"
              onClick={() => commands.run(OPEN_SETTINGS.id)}
              size="icon"
              variant="ghost"
            />
          }
        >
          <Icon className="size-5" name="settings" />
        </TooltipTrigger>
        <TooltipContent side="top" align="center">
          {OPEN_SETTINGS.label}
          {key !== undefined && <Kbd binding={key} />}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function MainPanel(_props: ISplitviewPanelProps) {
  return (
    <div className="flex h-full flex-col">
      <Header className="border-border border-b" />
      <div className="min-h-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
