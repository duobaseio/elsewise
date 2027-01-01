import { create } from '@bufbuild/protobuf';
import { APPLICATION_SCOPE } from '@elsewise/core';
import type { WorkspaceId } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import type { Terminal } from '@xterm/xterm';
import type { DockviewApi } from 'dockview-react';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import {
  CreateTerminalResponseSchema,
  DeleteTerminalsResponseSchema,
  GetTerminalsResponseSchema,
  UpdateTerminalResponseSchema,
} from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { userProjectSettingsQuery } from '@/settings/project-settings-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { TerminalManager } from '@/terminal/terminal-manager';
import { builtInApplication } from '../../../../../../../test/commands';
import { stubComponents } from '../../../../../../../test/dock-stubs';
import { SETTINGS, terminals } from '../../../../../../../test/terminal';
import { FileHeader } from '../-file/file-header';
import { FileTreeHeader } from '../-file-tree/file-tree-header';
import { WorkspaceDock } from '../route';
import { TerminalHeader } from './terminal-header';
import { TerminalPanel } from './terminal-panel';

import 'dockview-react/dist/styles/dockview.css';

const SINGAPORE: WorkspaceId = { daemon: LOCAL_DAEMON_ID, project: 'elsewise', workspace: 'singapore' };

// The daemon of Singapore, which creates tokyo-1 running `program`.
function setUp(program = '') {
  const terminal = { workspaceId: 'singapore', id: 'tokyo-1', name: 'Terminal', program };
  const deleteTerminals = vi.fn(async () => create(DeleteTerminalsResponseSchema));
  const getTerminals = vi.fn(async () => create(GetTerminalsResponseSchema, { terminals: [terminal] }));
  const fake = terminals({
    createTerminal: async () => create(CreateTerminalResponseSchema, { terminal }),
    getTerminals,
    deleteTerminals,
    updateTerminal: async ({ name }) => create(UpdateTerminalResponseSchema, { terminal: { ...terminal, name } }),
  });
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  client.setQueryData(
    daemonQuery(LOCAL_DAEMON_ID).queryKey,
    new DaemonManager(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      { watchSettings: async function* () {} } as never,
      fake.client,
    ),
  );
  client.setQueryData(frontendSettingsQuery.queryKey, SETTINGS);
  return { ...fake, client, daemons, deleteTerminals, getTerminals, manager: new TerminalManager(client, daemons) };
}

// Renders the dock of Singapore with real terminal panels, restoring `layout` if given.
async function mount({ client, manager }: ReturnType<typeof setUp>, layout?: unknown) {
  let api: DockviewApi | undefined;
  const root = createRootRoute();
  const shell = createRoute({ getParentRoute: () => root, id: '_shell' });
  const workspace = createRoute({
    getParentRoute: () => shell,
    path: '$daemon/$project/$workspace',
    component: () => (
      <div style={{ width: 1100, height: 700 }}>
        <WorkspaceDock
          layout={layout}
          onDockviewReady={(ready) => {
            api = ready;
          }}
        />
      </div>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([workspace])]),
    history: createMemoryHistory({ initialEntries: [`/${LOCAL_DAEMON_ID}/elsewise/singapore`] }),
  });
  const application = builtInApplication({
    router,
    terminals: manager,
    panelComponents: stubComponents({
      fileTree: { header: FileTreeHeader },
      file: { header: FileHeader },
      terminal: { header: TerminalHeader, panel: TerminalPanel },
    }),
  });
  const screen = await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={application}>
          <RouterProvider router={router} />
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.poll(() => api).toBeDefined();
  return { api: api as DockviewApi, application, unmount: () => screen.unmount() };
}

// Adds tokyo-1 to Singapore and shows it.
async function add(setup: ReturnType<typeof setUp>, api: DockviewApi) {
  const session = await setup.manager.store.add(SINGAPORE);
  api.addPanel({
    id: 'terminal:tokyo-1',
    component: 'terminal',
    tabComponent: 'terminal',
    title: session.name,
    params: { session: session.id.session },
  });
  return session.id;
}

// Adds tokyo-1 to Singapore, shows it, and waits for it to attach.
async function show(setup: ReturnType<typeof setUp>, api: DockviewApi) {
  const id = await add(setup, api);
  await expect.poll(() => setup.sent.length).toBeGreaterThan(0);
  return id;
}

// Makes the daemon lookups from now on return what `daemon` does.
function lookUpDaemon(setup: ReturnType<typeof setUp>, daemon: () => Promise<DaemonManager>) {
  return vi.spyOn(setup.daemons, 'get').mockImplementation(daemon);
}

// Returns the text on `xterm`'s screen.
function text(xterm: Terminal | undefined): string {
  const buffer = xterm?.buffer.active;
  return Array.from({ length: buffer?.length ?? 0 }, (_, row) => buffer?.getLine(row)?.translateToString(true)).join(
    '\n',
  );
}

test('attaches shown terminal', async () => {
  const setup = setUp();
  const { api } = await mount(setup);

  await show(setup, api);

  expect(api.getPanel('terminal:tokyo-1')?.title).toBe('Terminal');
  expect(setup.sent[0]).toMatchObject({ event: { case: 'open', value: { terminalId: 'tokyo-1' } } });
});

test("attaches with user's terminal settings for project", async () => {
  const setup = setUp();
  setup.client.setQueryData(userProjectSettingsQuery(SINGAPORE).queryKey, {
    terminal: { environment: { EDITOR: 'vim' } },
  });
  const { api } = await mount(setup);

  await show(setup, api);

  expect(setup.sent[0]).toMatchObject({
    event: { case: 'open', value: { env: { EDITOR: 'vim' } } },
  });
});

test('titles tab with renamed session', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await show(setup, api);

  await setup.manager.rename(id, 'Build');

  await expect.element(page.getByText('Build')).toBeVisible();
  expect(api.getPanel('terminal:tokyo-1')?.title).toBe('Build');
});

test('renames session from field and focuses terminal', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await show(setup, api);

  setup.manager.renaming.set(id);
  await userEvent.fill(page.getByRole('textbox', { name: 'Session name' }), 'Build');
  await userEvent.keyboard('{Enter}');

  await expect.element(page.getByText('Build')).toBeVisible();
  await vi.waitFor(() => expect(page.getByRole('textbox', { name: 'Session name' }).elements()).toHaveLength(0));
  expect(document.activeElement?.classList.contains('xterm-helper-textarea')).toBe(true);
});

test('leaves close button unfocused once session of hidden terminal is renamed', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await show(setup, api);
  api.addPanel({ id: 'file:a.ts', component: 'file', tabComponent: 'file', title: 'a.ts', params: { path: 'a.ts' } });
  await expect.element(page.getByText('a.ts')).toBeVisible();
  // The context menu that starts the rename leaves the focus on the tab's first button.
  page.getByRole('button', { name: 'Close Terminal' }).element().focus();

  setup.manager.renaming.set(id);
  await userEvent.fill(page.getByRole('textbox', { name: 'Session name' }), 'Build');
  await userEvent.keyboard('{Enter}');

  await vi.waitFor(() => expect(page.getByRole('textbox', { name: 'Session name' }).elements()).toHaveLength(0));
  expect(document.activeElement).toBe(document.body);
});

test('opens rename popover below tab from its left edge', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await show(setup, api);

  setup.manager.renaming.set(id);
  await expect.element(page.getByRole('textbox', { name: 'Session name' })).toHaveFocus();

  const tab = document.querySelector('.dv-tab[data-tab-panel-id="terminal:tokyo-1"]') as HTMLElement;
  await vi.waitFor(() => {
    const popover = (document.querySelector('[data-slot="popover-content"]') as HTMLElement).getBoundingClientRect();
    expect(popover.left).toBeCloseTo(tab.getBoundingClientRect().left, 0);
    expect(popover.top).toBeGreaterThanOrEqual(tab.getBoundingClientRect().bottom);
  });
});

test('focuses terminal when its panel is asked', async () => {
  const setup = setUp();
  const { api, application } = await mount(setup);
  await show(setup, api);

  application.docks.requestPanelFocus('terminal:tokyo-1');

  await vi.waitFor(() => expect(document.activeElement?.classList.contains('xterm-helper-textarea')).toBe(true));
});

test('keeps terminal across remount', async () => {
  const setup = setUp();
  const first = await mount(setup);
  const id = await show(setup, first.api);
  const xterm = setup.manager.get(id)?.terminal;
  const layout = first.api.toJSON();
  await first.unmount();

  await mount(setup, layout);

  await expect.poll(() => xterm?.element?.isConnected).toBe(true);
  expect(setup.manager.get(id)?.terminal).toBe(xterm);
  expect(setup.sent.filter((request) => request.event?.case === 'open')).toHaveLength(1);
  expect(setup.deleteTerminals).not.toHaveBeenCalled();
});

test('closes shell on exit', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  await show(setup, api);

  setup.respond({ case: 'exit', value: { cause: { case: 'code', value: 0 } } });

  await expect.poll(() => api.getPanel('terminal:tokyo-1')).toBeUndefined();
  expect(setup.deleteTerminals).toHaveBeenCalledExactlyOnceWith({ terminalIds: ['tokyo-1'] });
});

test('keeps program open on exit', async () => {
  const setup = setUp('npm');
  const { api } = await mount(setup);
  const id = await show(setup, api);

  setup.respond({ case: 'exit', value: { cause: { case: 'code', value: 0 } } });

  await expect.poll(() => setup.manager.get(id)?.session.exit).toEqual({ code: 0 });
  expect(api.getPanel('terminal:tokyo-1')).toBeDefined();
  expect(setup.deleteTerminals).not.toHaveBeenCalled();
});

test('adds addons once shown', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const activate = vi.fn();
  setup.manager.addAddons(APPLICATION_SCOPE, [() => ({ activate, dispose() {} })]);

  const id = await show(setup, api);

  await expect.poll(() => activate).toHaveBeenCalledExactlyOnceWith(setup.manager.get(id)?.terminal);
});

test('disposes addons once disposed', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  await show(setup, api);
  const dispose = vi.fn();
  const scope = APPLICATION_SCOPE.child();
  setup.manager.addAddons(scope, [() => ({ activate() {}, dispose })]);

  scope.dispose();

  expect(dispose).toHaveBeenCalledOnce();
});

test('keeps addon while another scope adds it', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  await show(setup, api);
  const dispose = vi.fn();
  const factory = () => ({ activate() {}, dispose });
  const first = APPLICATION_SCOPE.child();
  const second = APPLICATION_SCOPE.child();
  setup.manager.addAddons(first, [factory]);
  setup.manager.addAddons(second, [factory]);

  first.dispose();

  expect(dispose).not.toHaveBeenCalled();

  second.dispose();

  expect(dispose).toHaveBeenCalledOnce();
});

test('attaches despite throwing addon', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const setup = setUp();
  const { api } = await mount(setup);
  setup.manager.addAddons(APPLICATION_SCOPE, [
    () => {
      throw new Error('broken');
    },
  ]);

  await show(setup, api);

  expect(setup.sent[0]).toMatchObject({ event: { case: 'open' } });
});

test('adds remaining addons past throwing addon', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const setup = setUp();
  const { api } = await mount(setup);
  await show(setup, api);
  const activate = vi.fn();

  setup.manager.addAddons(APPLICATION_SCOPE, [
    () => {
      throw new Error('broken');
    },
    () => ({ activate, dispose() {} }),
  ]);

  expect(activate).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledOnce();
});

test('shows failure to reach daemon', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const session = await setup.manager.store.add(SINGAPORE);
  lookUpDaemon(setup, () => Promise.reject(new Error('The daemon is unreachable.')));

  api.addPanel({
    id: 'terminal:tokyo-1',
    component: 'terminal',
    tabComponent: 'terminal',
    title: session.name,
    params: { session: session.id.session },
  });

  await expect.poll(() => text(setup.manager.get(session.id)?.terminal)).toContain('The daemon is unreachable.');
});

test('shows failure to open', async () => {
  const setup = setUp();
  setup.getTerminals.mockRejectedValueOnce(new Error('connect ECONNREFUSED daemon.sock'));
  const { api } = await mount(setup);

  api.addPanel({ id: 'terminal:tokyo-1', component: 'terminal', params: { session: 'tokyo-1' } });

  await expect.element(page.getByRole('heading', { name: "Couldn't open the terminal" })).toBeVisible();
  await expect.element(page.getByText('connect ECONNREFUSED daemon.sock')).toBeVisible();
  expect(api.getPanel('terminal:tokyo-1')).toBeDefined();
});

test('opens on retry', async () => {
  const setup = setUp();
  setup.getTerminals.mockRejectedValueOnce(new Error('connect ECONNREFUSED daemon.sock'));
  const { api } = await mount(setup);
  api.addPanel({ id: 'terminal:tokyo-1', component: 'terminal', params: { session: 'tokyo-1' } });

  await page.getByRole('button', { name: 'Try again' }).click();

  await expect.poll(() => setup.sent.length).toBeGreaterThan(0);
  await expect.element(page.getByRole('heading', { name: "Couldn't open the terminal" })).not.toBeInTheDocument();
});

test('skips attaching terminal deleted while attaching', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await add(setup, api);
  const real = await setup.daemons.get(LOCAL_DAEMON_ID);
  const { promise: held, resolve } = Promise.withResolvers<DaemonManager>();
  let lookups = 0;
  lookUpDaemon(setup, () => (++lookups === 1 ? held : Promise.resolve(real)));
  await expect.poll(() => lookups).toBe(1);

  await setup.manager.delete(id);
  resolve(real);

  await new Promise((settled) => setTimeout(settled));
  expect(setup.sent).toEqual([]);
});

test('reports running once shell prints', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await show(setup, api);

  expect(setup.manager.get(id)?.session.state).toBe('stopped');

  setup.respond({ case: 'output', value: new TextEncoder().encode('$ ') });

  await expect.poll(() => setup.manager.get(id)?.session.state).toBe('running');
});

test('reports exit of replayed program without running', async () => {
  const setup = setUp('npm');
  const { api } = await mount(setup);
  const states: string[] = [];
  setup.manager.onSessionChange.listenUnscoped((view) => void states.push(view.session.state));
  const id = await show(setup, api);

  setup.respond(
    { case: 'buffer', value: new TextEncoder().encode('ok') },
    { case: 'exit', value: { cause: { case: 'code', value: 0 } } },
  );

  await expect.poll(() => setup.manager.get(id)?.session.state).toBe('exited');
  expect(states).toEqual(['exited']);
});

test('keeps state when stream fails', async () => {
  const setup = setUp();
  const { api } = await mount(setup);
  const id = await show(setup, api);

  setup.fail(new Error('the terminal does not exist'));

  await expect.poll(() => text(setup.manager.get(id)?.terminal)).toContain('the terminal does not exist');
  expect(setup.manager.get(id)?.session.state).toBe('stopped');
});
