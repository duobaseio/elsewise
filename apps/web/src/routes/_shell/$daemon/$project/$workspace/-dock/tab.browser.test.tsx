import { DockTabHeader } from '@elsewise/components/components/dock';
import { Popover, PopoverContent } from '@elsewise/components/components/popover';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { APPLICATION_SCOPE } from '@elsewise/core';
import { type CustomPanelSource, useWatch } from '@elsewise/frontend-plugin';
import type { DockviewApi } from 'dockview-react';
import { useRef } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type ApplicationManager, ApplicationManagerContext, useApplicationManager } from '@/application-manager';
import { NameInput } from '@/components/name-input';
import { DaemonsManager } from '@/daemon/daemons-manager';
import { ProjectManager } from '@/projects/project-manager';
import { SettingsManager } from '@/settings/settings-manager';
import { builtInApplication } from '../../../../../../../test/commands';
import { labels } from '../../../../../../../test/context-menu';
import { addFile, FILE, showWorkspace, WORKSPACE, workspaceRouter } from '../../../../../../../test/dock';
import { WorkspaceDock } from '../route';

import 'dockview-react/dist/styles/dockview.css';
import '@/routes/_shell/dockview.css';

const REPORT: CustomPanelSource = {
  id: '@example/report',
  label: 'Report',
  tab: true,
  closable: true,
  header: () => <span>Report header</span>,
  panel: () => <p>Report body</p>,
};

const CLOSE_PANEL = PLATFORM === 'mac' ? '{Meta>}w{/Meta}' : '{Control>}{F4}{/Control}';

// A header with a close button, and a field in a popover while a terminal session is renamed, as a terminal's has.
function RenamedHeader() {
  const { terminals } = useApplicationManager();
  const renaming = useWatch(terminals.renaming, (renaming) => renaming !== null);
  const anchor = useRef<HTMLSpanElement>(null);
  const stop = () => {
    terminals.renaming.set(null);
  };
  return (
    <>
      <DockTabHeader title={<span ref={anchor}>Report header</span>} onClose={() => {}} />
      <Popover open={renaming}>
        <PopoverContent anchor={anchor} finalFocus={false} onContextMenu={(event) => event.stopPropagation()}>
          <NameInput label="Name" name="Report" onCancel={stop} onRename={stop} />
        </PopoverContent>
      </Popover>
    </>
  );
}

// An application whose dock shows the workspace, with the file beside the file tree, and a field outside the dock.
async function mount() {
  const { client, router } = workspaceRouter();
  const application = builtInApplication({
    router,
    projects: new ProjectManager(
      client,
      new DaemonsManager(client),
      router,
      new SettingsManager(APPLICATION_SCOPE, new DaemonsManager(client)),
    ),
  });
  await showWorkspace(router);
  await vi.waitFor(() => expect(application.projects.workspaces.active).not.toBeNull());

  let api: DockviewApi | undefined;
  await render(
    <ApplicationManagerContext value={application}>
      <input aria-label="Outside" />
      <div className="dockview-theme-elsewise" style={{ width: 1100, height: 700 }}>
        <WorkspaceDock
          onDockviewReady={(ready) => {
            addFile(ready);
            application.docks.attach(WORKSPACE, ready);
            api = ready;
          }}
        />
      </div>
    </ApplicationManagerContext>,
  );
  await vi.waitFor(() => expect(application.docks.active).not.toBeNull());
  return {
    application,
    api: api as DockviewApi,
    dock: application.docks.active as NonNullable<typeof application.docks.active>,
  };
}

const marked = () => document.querySelectorAll('.dv-groupview:has([data-tabless])').length;

describe('Tab', () => {
  test('marks group of file tree alone', async () => {
    await mount();

    expect(document.querySelectorAll('.dv-groupview')).toHaveLength(2);
    expect(marked()).toBe(1);
  });

  test('marks group of tabless custom panel', async () => {
    const { application, dock } = await mount();
    application.docks.addPanelSources(APPLICATION_SCOPE, [{ ...REPORT, tab: false }]);

    dock.addPanel(REPORT.id, { edge: 'bottom' });

    await expect.poll(marked).toBe(2);
  });

  test('leaves group of tab custom panel unmarked', async () => {
    const { application, dock } = await mount();
    application.docks.addPanelSources(APPLICATION_SCOPE, [REPORT]);

    dock.addPanel(REPORT.id, { edge: 'bottom' });

    await expect.element(page.getByText('Report header')).toBeVisible();
    expect(marked()).toBe(1);
  });

  test('shows header of panel component', async () => {
    await mount();

    await expect.element(page.getByText('$workspace.tsx')).toBeVisible();
  });

  // Adds a second and a third file after the file, shows the file again, and returns the panels.
  function addFiles(dock: Awaited<ReturnType<typeof mount>>['dock']) {
    const second = dock.addFile('src/second.ts', { tab: 'last', with: FILE });
    const third = dock.addFile('src/third.ts', { tab: 'last', with: FILE });
    dock.activate(FILE);
    if (second === null || third === null) {
      throw new Error('files not added');
    }
    return { second, third };
  }

  test('opens context menu of panel commands', async () => {
    const { dock } = await mount();
    addFiles(dock);

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });

    await expect.element(page.getByRole('menu')).toBeVisible();
    expect(labels()).toEqual([
      'Close',
      'Close others',
      'Close all',
      'Close to the left',
      'Close to the right',
      '-',
      'Split and move',
      '-',
      'Copy path',
      '-',
      'Open in',
    ]);
  });

  test('lists directions in split and move submenu', async () => {
    const { dock } = await mount();
    const { second } = addFiles(dock);

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });
    await userEvent.click(page.getByRole('menuitem', { name: 'Split and move' }));
    await userEvent.click(page.getByRole('menuitem', { name: 'Right' }));

    await vi.waitFor(() => expect(dock.groups.find((group) => group.panels.length === 1)?.panels).toEqual([second]));
  });

  test('omits split and move for lone tab', async () => {
    await mount();

    await userEvent.click(page.getByText('$workspace.tsx'), { button: 'right' });

    await expect.element(page.getByRole('menu')).toBeVisible();
    expect(labels()).not.toContain('Split and move');
  });

  test('omits close to the left for first tab', async () => {
    const { dock } = await mount();
    addFiles(dock);

    await userEvent.click(page.getByText('$workspace.tsx'), { button: 'right' });

    await expect.element(page.getByRole('menu')).toBeVisible();
    expect(labels()).not.toContain('Close to the left');
    expect(labels()).toContain('Close to the right');
  });

  test('closes clicked tab and keeps active panel', async () => {
    const { dock } = await mount();
    const { second, third } = addFiles(dock);

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });
    expect(dock.activePanel).toEqual(FILE);
    await userEvent.click(page.getByRole('menuitem').first());

    await vi.waitFor(() => expect(dock.get(second.id)).toBeNull());
    expect(dock.groups[0]?.panels).toEqual([FILE, third]);
    expect(dock.activePanel).toEqual(FILE);
  });

  test('shows added group', async () => {
    const { application, dock } = await mount();
    addFiles(dock);
    application.commands.add(APPLICATION_SCOPE, [
      { id: '@example/pin', label: 'Pin', scope: 'panel', group: '@elsewise/panel', run: () => true },
    ]);
    application.docks.addContextMenu(APPLICATION_SCOPE, [
      { id: '@example/panels', order: 30, items: [{ command: '@example/pin' }] },
    ]);

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });

    await expect.element(page.getByRole('menuitem', { name: 'Pin' })).toBeVisible();
  });

  test('opens no context menu for file tree', async () => {
    await mount();

    await userEvent.click(page.getByText('Files'), { button: 'right' });
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(page.getByRole('menu').elements()).toHaveLength(0);
  });

  test('opens context menu anywhere on tab', async () => {
    const { dock } = await mount();
    addFiles(dock);
    await expect.element(page.getByText('second.ts')).toBeVisible();

    const header = page.getByText('second.ts').element();
    const trigger = header.closest('[data-slot="context-menu-trigger"]')?.getBoundingClientRect();
    const tab = header.closest('.dv-tab')?.getBoundingClientRect();

    expect(trigger).toEqual(tab);
  });

  test('lists file commands for file', async () => {
    const { dock } = await mount();
    addFiles(dock);

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });

    await expect.element(page.getByRole('menu')).toBeVisible();
    await userEvent.click(page.getByRole('menuitem', { name: 'Copy path' }));
    await expect.element(page.getByRole('menuitem', { name: 'Absolute ⇧⌘C' })).toBeVisible();
    await expect.element(page.getByRole('menuitem', { name: 'From workspace ⌥⇧⌘C' })).toBeVisible();
    expect(labels()).not.toContain('Rename session…');
  });

  test('lists terminal commands for terminal', async () => {
    const { api } = await mount();
    api.addPanel({
      id: 'terminal:1',
      tabComponent: 'terminal',
      component: 'terminal',
      title: 'zsh',
      params: { session: '1' },
      position: { referencePanel: FILE.id },
    });

    await userEvent.click(page.getByText('zsh'), { button: 'right' });

    await expect.element(page.getByRole('menu')).toBeVisible();
    expect(labels()).toContain('Rename session…');
    expect(labels()).not.toContain('Copy path');
  });

  test('leaves focus to field that item shows in header, and off close button after it', async () => {
    const { application, dock } = await mount();
    application.docks.addPanelSources(APPLICATION_SCOPE, [{ ...REPORT, header: RenamedHeader }]);
    application.commands.add(APPLICATION_SCOPE, [
      {
        id: '@example/rename',
        label: 'Rename report',
        scope: 'panel',
        group: '@elsewise/panel',
        run: ({ terminals }: ApplicationManager) => {
          terminals.renaming.set({ ...WORKSPACE, session: 'any' });
          return true;
        },
      },
    ]);
    application.docks.addContextMenu(APPLICATION_SCOPE, [
      { id: '@example/panels', items: [{ command: '@example/rename' }] },
    ]);
    dock.addPanel(REPORT.id, { tab: 'last', with: FILE });

    await userEvent.click(page.getByText('Report header'), { button: 'right' });
    await userEvent.click(page.getByRole('menuitem', { name: 'Rename report' }));
    await new Promise((resolve) => setTimeout(resolve, 300));

    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveFocus();

    await userEvent.keyboard('{Enter}');

    await vi.waitFor(() => expect(page.getByRole('textbox', { name: 'Name' }).elements()).toHaveLength(0));
    expect(document.activeElement).toBe(document.body);
  });

  test('asks panel of clicked tab to take focus', async () => {
    const { application, dock } = await mount();
    const { second } = addFiles(dock);

    await userEvent.click(page.getByText('second.ts'));

    expect(dock.activePanel).toEqual(second);
    expect(application.docks.focusRequest.peek()?.panel).toBe(second.id);
  });

  test('asks panel of clicked tab that is active to take focus', async () => {
    const { application, dock } = await mount();
    addFiles(dock);
    const before = application.docks.focusRequest.peek()?.monotonic ?? 0;

    await userEvent.click(page.getByText('$workspace.tsx'));

    expect(application.docks.focusRequest.peek()?.panel).toBe(FILE.id);
    expect(application.docks.focusRequest.peek()?.monotonic).toBeGreaterThan(before);
  });

  test('closes tabs in a row by key', async () => {
    const { api, dock } = await mount();
    addFiles(dock);
    const contents = () => api.panels.map((panel) => panel.view.content.element.querySelector('div'));
    await vi.waitFor(() => expect(contents()).not.toContain(null));
    for (const content of contents()) {
      content?.append(document.createElement('button'));
    }
    const files = () => dock.panels.filter((panel) => panel.type === 'file');
    await userEvent.click(page.getByText('third.ts'));

    await userEvent.keyboard(CLOSE_PANEL);
    await vi.waitFor(() => expect(files()).toHaveLength(2));
    await userEvent.keyboard(CLOSE_PANEL);

    await vi.waitFor(() => expect(files()).toHaveLength(1));
  });

  // Adds the report, with a tooltip, after the file, and hovers its tab.
  async function hoverReport({ application, dock }: Awaited<ReturnType<typeof mount>>, header = REPORT.header) {
    application.docks.addPanelSources(APPLICATION_SCOPE, [
      { ...REPORT, header, tooltip: () => <span>Report tooltip</span> },
    ]);
    dock.addPanel(REPORT.id, { tab: 'last', with: FILE });
    await userEvent.hover(page.getByText('Report header'));
  }

  test('shows tooltip below tab from its left edge', async () => {
    await hoverReport(await mount());

    await expect.element(page.getByText('Report tooltip')).toBeVisible();
    const tab = page.getByText('Report header').element().closest('.dv-tab') as HTMLElement;
    await vi.waitFor(() => {
      const tooltip = (document.querySelector('[data-slot="tooltip-content"]') as HTMLElement).getBoundingClientRect();
      expect(tooltip.left).toBeCloseTo(tab.getBoundingClientRect().left, 0);
      expect(tooltip.top).toBeGreaterThanOrEqual(tab.getBoundingClientRect().bottom);
    });
  });

  test('shows no tooltip for component without one', async () => {
    const { application, dock } = await mount();
    application.docks.addPanelSources(APPLICATION_SCOPE, [REPORT]);
    dock.addPanel(REPORT.id, { tab: 'last', with: FILE });

    await userEvent.hover(page.getByText('Report header'));
    await new Promise((resolve) => setTimeout(resolve, 1000));

    expect(document.querySelectorAll('[data-slot="tooltip-content"]')).toHaveLength(0);
  });

  test('closes tooltip of clicked tab', async () => {
    await hoverReport(await mount());
    await expect.element(page.getByText('Report tooltip')).toBeVisible();

    await userEvent.click(page.getByText('Report header'));

    await vi.waitFor(() => expect(page.getByText('Report tooltip').elements()).toHaveLength(0));
  });

  test('closes tooltip once context menu opens', async () => {
    await hoverReport(await mount());
    await expect.element(page.getByText('Report tooltip')).toBeVisible();

    await userEvent.click(page.getByText('Report header'), { button: 'right' });

    await expect.element(page.getByRole('menu')).toBeVisible();
    await vi.waitFor(() => expect(page.getByText('Report tooltip').elements()).toHaveLength(0));
  });

  test('shows no tooltip while tab tooltips are off', async () => {
    const mounted = await mount();
    const frontend = mounted.application.settings.frontend.peek();
    mounted.application.settings.updateFrontend(() => ({
      ...frontend,
      workspace: { ...frontend.workspace, tabTooltips: false },
    }));

    await hoverReport(mounted);
    await new Promise((resolve) => setTimeout(resolve, 1000));

    expect(document.querySelectorAll('[data-slot="tooltip-content"]')).toHaveLength(0);
  });

  test('shows no tooltip while source returns none', async () => {
    const { application, dock } = await mount();
    application.docks.addPanelSources(APPLICATION_SCOPE, [{ ...REPORT, tooltip: () => null }]);
    dock.addPanel(REPORT.id, { tab: 'last', with: FILE });

    await userEvent.hover(page.getByText('Report header'));
    await new Promise((resolve) => setTimeout(resolve, 1000));

    expect(document.querySelectorAll('[data-slot="tooltip-content"]')).toHaveLength(0);
  });

  test('closes tooltip once popover of header takes focus', async () => {
    const mounted = await mount();
    await hoverReport(mounted, RenamedHeader);
    await expect.element(page.getByText('Report tooltip')).toBeVisible();

    mounted.application.terminals.renaming.set({ ...WORKSPACE, session: 'any' });

    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await vi.waitFor(() => expect(page.getByText('Report tooltip').elements()).toHaveLength(0));
  });

  test('shows no tooltip when popover of header takes focus', async () => {
    const mounted = await mount();
    mounted.application.docks.addPanelSources(APPLICATION_SCOPE, [
      { ...REPORT, header: RenamedHeader, tooltip: () => <span>Report tooltip</span> },
    ]);
    mounted.dock.addPanel(REPORT.id, { tab: 'last', with: FILE });
    await expect.element(page.getByText('Report header')).toBeVisible();

    mounted.application.terminals.renaming.set({ ...WORKSPACE, session: 'any' });
    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(page.getByText('Report tooltip').elements()).toHaveLength(0);
  });

  test('shows tooltip again after popover of header closes', async () => {
    const mounted = await mount();
    await hoverReport(mounted, RenamedHeader);
    mounted.application.terminals.renaming.set({ ...WORKSPACE, session: 'any' });
    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(page.getByRole('textbox', { name: 'Name' }).elements()).toHaveLength(0));

    await userEvent.hover(page.getByText('Report body'));
    await userEvent.hover(page.getByText('Report header'));

    await expect.element(page.getByText('Report tooltip')).toBeVisible();
  });

  // Adds a field to the content of each file's panel, labelled with the file's name, once the contents are rendered.
  async function addFields(api: DockviewApi) {
    const files = () => api.panels.filter((panel) => panel.id.startsWith('file:'));
    const contents = () => files().map((panel) => panel.view.content.element.querySelector('div'));
    await vi.waitFor(() => expect(contents()).not.toContain(null));
    for (const [index, content] of contents().entries()) {
      const field = document.createElement('input');
      field.setAttribute('aria-label', files()[index]?.title ?? '');
      content?.append(field);
    }
  }

  test('restores focus outside dock once context menu is dismissed', async () => {
    const { dock } = await mount();
    addFiles(dock);
    await userEvent.click(page.getByRole('textbox', { name: 'Outside' }));

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });
    await expect.element(page.getByRole('menu')).toBeVisible();
    await userEvent.keyboard('{Escape}');

    await expect.element(page.getByRole('textbox', { name: 'Outside' })).toHaveFocus();
  });

  test('restores focus in panel once context menu is dismissed', async () => {
    const { api, dock } = await mount();
    addFiles(dock);
    await addFields(api);
    await userEvent.click(page.getByRole('textbox', { name: '$workspace.tsx' }));

    await userEvent.click(page.getByText('second.ts'), { button: 'right' });
    await expect.element(page.getByRole('menu')).toBeVisible();
    await userEvent.keyboard('{Escape}');

    await expect.element(page.getByRole('textbox', { name: '$workspace.tsx' })).toHaveFocus();
  });

  test('leaves focus to new active panel when item closes focused panel', async () => {
    const { api, dock } = await mount();
    addFiles(dock);
    await addFields(api);
    await userEvent.click(page.getByRole('textbox', { name: '$workspace.tsx' }));

    await userEvent.click(page.getByText('$workspace.tsx'), { button: 'right' });
    await userEvent.click(page.getByRole('menuitem').first());

    await vi.waitFor(() => expect(dock.get(FILE.id)).toBeNull());
    await expect.element(page.getByRole('textbox', { name: 'second.ts' })).toHaveFocus();
  });
});
