import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { type DaemonSettings, DEFAULT_FRONTEND_SETTINGS, type FrontendSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ITerminalAddon, Terminal as XTerm } from '@xterm/xterm';
import { expect, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-manager';
import { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import { WatchSettingsResponseSchema } from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';
import {
  type AttachTerminalRequestSchema,
  type AttachTerminalResponse,
  AttachTerminalResponseSchema,
  CreateTerminalResponseSchema,
  TerminalService,
} from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { PluginStore, PluginStoreContext } from '@/plugins/plugin-store';
import { frontendSettingsQuery } from '@/settings/settings';
import { Terminal } from '@/terminal/terminal';
import { TerminalManager } from '@/terminal/terminal-manager';
import { appearanceManager } from './appearance';
import { builtInApplication } from './commands';

export const SETTINGS: FrontendSettings = {
  ...DEFAULT_FRONTEND_SETTINGS,
  appearance: { ...DEFAULT_FRONTEND_SETTINGS.appearance, brightness: 'light' },
};

export function session() {
  const fake = {
    write: vi.fn<(data: string) => void>(),
    resize: vi.fn<(cols: number, rows: number) => void>(),
    terminal: null as XTerm | null,
    activate(terminal: XTerm) {
      fake.terminal = terminal;
      terminal.onData(fake.write);
      terminal.onResize(({ cols, rows }) => fake.resize(cols, rows));
    },
    dispose() {},
  };
  return fake;
}

export async function mount(fake: ITerminalAddon, settings = SETTINGS, preview = false) {
  const client = new QueryClient();
  client.setQueryData(frontendSettingsQuery.queryKey, settings);
  const createTerminal = async () =>
    create(CreateTerminalResponseSchema, { terminal: { id: 'tokyo-1', name: 'Terminal' } });
  // Terminals attach when first shown, to a shell that sends nothing.
  const attachTerminal = () => ({
    send: async () => {},
    close() {},
    cancel() {},
    responses: (async function* () {})(),
  });
  // The local daemon's settings arrive as `sendDaemonSettings` sends them.
  let sendDaemonSettings: ((settings: DaemonSettings) => void) | undefined;
  const watchSettings = async function* () {
    while (true) {
      const { promise, resolve } = Promise.withResolvers<DaemonSettings>();
      sendDaemonSettings = resolve;
      yield create(WatchSettingsResponseSchema, { settings: JSON.stringify(await promise) });
    }
  };
  const daemons = new DaemonsManager(client);
  client.setQueryData(
    daemonQuery(LOCAL_DAEMON_ID).queryKey,
    new DaemonManager(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      { watchSettings } as never,
      { createTerminal, attachTerminal } as never,
    ),
  );
  const terminals = new TerminalManager(client, daemons);
  const application = builtInApplication({ appearance: appearanceManager({ client }), daemons, terminals });
  const commands = application.commands;
  const { id } = await terminals.store.add({ daemon: LOCAL_DAEMON_ID, project: 'elsewise', workspace: 'singapore' });
  const view = await terminals.open(id);
  if (view === null) {
    throw new Error('tokyo-1 is not open');
  }
  const xterm = view.terminal;
  xterm.loadAddon(fake);
  const screen = await render(
    <QueryClientProvider client={client}>
      <PluginStoreContext value={new PluginStore()}>
        <ApplicationManagerContext value={application}>
          <div data-testid="frame" style={{ height: 300, width: 600 }}>
            <Terminal xterm={xterm} session={preview ? undefined : view.session.id} />
          </div>
        </ApplicationManagerContext>
      </PluginStoreContext>
    </QueryClientProvider>,
  );
  await expect.poll(() => xterm.element).toBeDefined();
  return {
    client,
    commands,
    screen,
    sendDaemonSettings: (settings: DaemonSettings) => sendDaemonSettings?.(settings),
    terminals,
    view,
    xterm,
  };
}

// Right-clicks the terminal, holding `key` if given. Leaves the selection to the test unless `selectsWord`, when the
// click selects the word at `position`, as it does by default on macOS.
export async function rightClick(
  xterm: XTerm,
  {
    key,
    selectsWord = false,
    position,
  }: { key?: 'Shift' | 'Alt'; selectsWord?: boolean; position?: { x: number; y: number } } = {},
) {
  xterm.options.rightClickSelectsWord = selectsWord;
  const screen = xterm.element?.querySelector('.xterm-screen') as HTMLElement;
  if (key !== undefined) {
    await userEvent.keyboard(`{${key}>}`);
  }
  await userEvent.click(page.elementLocator(screen), { button: 'right', position });
  if (key !== undefined) {
    await userEvent.keyboard(`{/${key}}`);
  }
}

// A daemon's terminals, whose attach records what the client sends and responds with what `respond` is given, or fails
// with what `fail` is given.
export function terminals(overrides: Partial<DaemonManager['terminals']> = {}) {
  const sent: MessageInitShape<typeof AttachTerminalRequestSchema>[] = [];
  const pending: AttachTerminalResponse[] = [];
  let failure: Error | undefined;
  let cancelled = false;
  let wake: (() => void) | undefined;
  const attachTerminal = () => ({
    send: async (request: MessageInitShape<typeof AttachTerminalRequestSchema>) => void sent.push(request),
    close() {},
    cancel() {
      cancelled = true;
      wake?.();
    },
    responses: (async function* () {
      while (!cancelled) {
        if (failure !== undefined) {
          throw failure;
        }
        const next = pending.shift();
        if (next !== undefined) {
          yield next;
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    })(),
  });
  const client = {
    ...Object.fromEntries(
      TerminalService.methods.map((method) => [
        method.localName,
        () => {
          throw new Error('not faked');
        },
      ]),
    ),
    attachTerminal,
    ...overrides,
  } as unknown as DaemonManager['terminals'];
  return {
    client,
    sent,
    cancelled: () => cancelled,
    respond(...events: MessageInitShape<typeof AttachTerminalResponseSchema>['event'][]) {
      pending.push(...events.map((event) => create(AttachTerminalResponseSchema, { event })));
      wake?.();
    },
    fail(error: Error) {
      failure = error;
      wake?.();
    },
  };
}
