import { Button } from '@elsewise/components/components/button';
import { Icon } from '@elsewise/components/components/icon';
import { HighlightProvider } from '@elsewise/components/components/settings';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarProvider,
} from '@elsewise/components/components/sidebar';
import { DEFAULT_ROUTES } from '@elsewise/frontend-plugin';
import { createFileRoute, Outlet, useLocation, useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { Header } from '@/components/header';
import { DEFAULT_PANELS, DEFAULT_PROJECT_PANELS, linkTo } from '@/settings/default-panels';
import { EditorItem, ProjectEditorItem } from './-sidebar/editor-item';
import { Item } from './-sidebar/item';
import { ScopeSelect, useSettingsScope } from './-sidebar/scope-select';
import { Search } from './-sidebar/search';
import { PAGE } from './index';

export const Route = createFileRoute('/settings')({
  component: Settings,
  validateSearch: (search: Record<string, unknown>): { highlight?: string } => ({
    highlight: typeof search.highlight === 'string' ? search.highlight : undefined,
  }),
});

const MODIFIERS = ['Shift', 'Meta', 'Control', 'Alt'];

function Settings() {
  const router = useRouter();
  const navigate = Route.useNavigate();
  const { daemon, project, panels } = useSettingsScope();

  const { highlight } = Route.useSearch();
  const page = useLocation({
    select: ({ pathname, search: { highlight: _, ...search } }) => pathname + router.options.stringifySearch(search),
  });

  useEffect(() => {
    if (page.startsWith('/settings/')) {
      try {
        localStorage.setItem(PAGE, page);
      } catch (error) {
        console.warn('settings: could not save the last page', error);
      }
    }
  }, [page]);

  // Highlights until user does something.
  useEffect(() => {
    if (highlight === undefined) {
      return;
    }
    const clear = () => navigate({ to: '.', replace: true, search: { highlight: undefined } });
    const onKeyDown = (event: KeyboardEvent) => {
      if (!MODIFIERS.includes(event.key)) {
        clear();
      }
    };
    window.addEventListener('pointerdown', clear);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', clear);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [highlight, navigate]);

  return (
    <SidebarProvider className="h-dvh bg-background text-foreground">
      <Sidebar className="shrink-0 border-border border-r" collapsible="none">
        <Header className="px-2" trafficLights>
          <Button
            className="ml-auto cursor-default text-text-3 [-webkit-app-region:no-drag]"
            onClick={() =>
              router.history.canGoBack() ? router.history.back() : router.navigate({ to: DEFAULT_ROUTES.home })
            }
            size="sm"
            variant="ghost"
          >
            <Icon data-icon="inline-start" name="back" />
            Back
          </Button>
        </Header>
        <ScopeSelect />
        <Search />

        <SidebarContent selectionFollowsFocus>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu className="gap-px">
                {panels
                  .filter((panel) => panel.in === undefined)
                  .map((panel) =>
                    panel.id === DEFAULT_PANELS.editor.id ? (
                      <EditorItem key={panel.id} panel={panel} />
                    ) : panel.id === DEFAULT_PROJECT_PANELS.editor.id && project !== undefined ? (
                      <ProjectEditorItem key={panel.id} panel={panel} project={project} />
                    ) : (
                      <Item
                        entries={panels
                          .filter((other) => other.in === panel.id)
                          .map((other) => ({
                            key: other.id,
                            label: other.label,
                            link: linkTo(other, { daemon, project }),
                          }))}
                        key={panel.id}
                        label={panel.label}
                        link={linkTo(panel, { daemon, project })}
                      />
                    ),
                  )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>

      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="min-h-0 flex-1 overflow-y-auto [container-type:size]">
          <HighlightProvider id={highlight}>
            <Outlet />
          </HighlightProvider>
        </main>
      </div>
    </SidebarProvider>
  );
}
