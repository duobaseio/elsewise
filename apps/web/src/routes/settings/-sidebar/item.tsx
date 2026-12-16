import { Collapsible, CollapsibleContent } from '@elsewise/components/components/collapsible';
import {
  SidebarMenuButton,
  SidebarMenuChevron,
  SidebarMenuItem,
  SidebarMenuRow,
  SidebarMenuRowLabel,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@elsewise/components/components/sidebar';
import { Link, useMatchRoute } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import type { linkTo } from '@/settings/default-panels';

interface Entry {
  readonly key: string;
  readonly label: string;
  readonly link: ReturnType<typeof linkTo>;
}

export function Item({
  label,
  link,
  action,
  entries,
}: {
  label: string;
  link: ReturnType<typeof linkTo>;
  action?: ReactNode;
  entries: readonly Entry[];
}) {
  const matchRoute = useMatchRoute();
  const active = Boolean(matchRoute(link));
  const activeInside = entries.some((entry) => matchRoute(entry.link));
  const [open, setOpen] = useState(active || activeInside);

  // Opening a page inside, e.g. from a search result, shows it.
  useEffect(() => {
    if (activeInside) {
      setOpen(true);
    }
  }, [activeInside]);

  if (entries.length === 0 && action === undefined) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          className="cursor-default"
          isActive={active}
          render={<Link draggable={false} replace {...link} />}
        >
          {label}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <Collapsible onOpenChange={setOpen} open={open} render={<SidebarMenuItem />}>
      <SidebarMenuRow isActive={active}>
        <SidebarMenuRowLabel
          aria-expanded={open}
          className="select-none"
          data-active={active ? '' : undefined}
          onDoubleClick={() => setOpen((open) => !open)}
          render={<Link draggable={false} replace {...link} />}
        >
          {label}
        </SidebarMenuRowLabel>
        <SidebarMenuChevron />
      </SidebarMenuRow>
      <CollapsibleContent>
        <SidebarMenuSub>
          {entries.map((entry) => (
            <SidebarMenuSubItem key={entry.key}>
              <SidebarMenuSubButton
                className="cursor-default"
                isActive={Boolean(matchRoute(entry.link))}
                render={<Link draggable={false} replace {...entry.link} />}
                size="sm"
              >
                <span>{entry.label}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
          {action}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}
