import os from 'node:os';
import { create } from '@bufbuild/protobuf';
import { PluginScope } from '@elsewise/core';
import type { Agent } from '@elsewise/daemon-plugin';
import { type Client, Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { toProtocolPath } from '../fs/path';
import { GetAgentCommandRequestSchema } from '../gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';
import {
  GetTerminalsResponseSchema,
  type TerminalService,
} from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { AgentManager } from './agent-manager';

const icon = { light: '<svg/>' };
const terminal = { command: () => ({ program: 'agent' }) };

let agents: AgentManager;
let scope: PluginScope;

beforeEach(() => {
  agents = new AgentManager({} as Client<typeof TerminalService>);
  scope = new PluginScope('@acme/agents');
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function list() {
  const { value } = await agents.watchAgents(new AbortController().signal).next();
  return value?.agents;
}

describe('add', () => {
  test("lists agents by id, which starts with plugin's id", async () => {
    const themed = { light: '<svg id="light"/>', dark: '<svg id="dark"/>' };

    agents.add(scope, [
      { id: 'codex', name: 'Codex', icon: themed, terminal },
      { id: 'claude', name: 'Claude Code', icon, terminal },
      { name: 'Default', icon, terminal },
    ]);

    expect(await list()).toEqual([
      { id: '@acme/agents', name: 'Default', icon },
      { id: '@acme/agents/claude', name: 'Claude Code', icon },
      { id: '@acme/agents/codex', name: 'Codex', icon: themed },
    ]);
  });

  test('ignores and logs agent whose id is taken', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const agent: Agent = { name: 'First', icon, terminal };

    agents.add(scope, [agent, { name: 'Second', icon, terminal }]);

    expect(await list()).toEqual([{ id: '@acme/agents', name: 'First', icon }]);
    expect(log.mock.calls).toEqual([['Plugin @acme/agents has already added the agent @acme/agents']]);
  });

  test('replaces agent whose scope is disposed', async () => {
    const agent: Agent = { name: 'Claude Code', icon, terminal };
    const child = scope.child();
    agents.add(child, [agent]);

    const disposed = child.dispose();
    agents.add(scope, [agent]);
    await disposed;

    expect(await list()).toEqual([{ id: '@acme/agents', name: 'Claude Code', icon }]);
  });

  test('removes agents on scope dispose', async () => {
    agents.add(scope, [{ name: 'Claude Code', icon, terminal }]);

    await scope.dispose();

    expect(await list()).toEqual([]);
  });
});

describe('sessions', () => {
  const codex = { agent: '@acme/agents/codex', workspace: 'w1', terminal: 't2', statuses: [] };
  const claude = {
    agent: '@acme/agents/claude',
    workspace: 'w2',
    terminal: 't3',
    statuses: [{ title: 'Tests', state: 'done' }],
  };

  beforeEach(() => {
    const response = create(GetTerminalsResponseSchema, {
      terminals: [
        { id: 't1', workspaceId: 'w1' },
        { id: 't2', workspaceId: 'w1', agentId: '@acme/agents/codex' },
        {
          id: 't3',
          workspaceId: 'w2',
          agentId: '@acme/agents/claude',
          statuses: [{ title: 'Tests', state: { case: 'done', value: {} } }],
        },
      ],
    });
    agents = new AgentManager({ getTerminals: async () => response } as unknown as Client<typeof TerminalService>);
  });

  test('returns sessions of every agent', async () => {
    expect(await agents.sessions()).toEqual([codex, claude]);
  });

  test('returns only sessions of given agent', async () => {
    expect(await agents.sessions('@acme/agents/claude')).toEqual([claude]);
  });
});

describe('getAgentCommand', () => {
  const run = { terminalId: 't1', projectId: 'p1', workspaceId: 'w1', absolutePath: toProtocolPath(os.tmpdir()) };

  test("returns agent's command for terminal", async () => {
    const returns = { program: 'claude', args: ['--verbose'], env: { TOKEN: 'secret' } };
    const command = vi.fn(() => ({ ...returns, cwd: os.homedir() }));
    agents.add(scope, [{ id: 'claude', name: 'Claude Code', icon, terminal: { command } }]);

    const returned = await agents.getAgentCommand(
      create(GetAgentCommandRequestSchema, { ...run, agentId: '@acme/agents/claude' }),
      new AbortController().signal,
    );

    expect(returned).toEqual({ ...returns, absolutePath: toProtocolPath(os.homedir()) });
    expect(command.mock.calls).toEqual([[{ terminal: 't1', project: 'p1', workspace: 'w1', cwd: os.tmpdir() }]]);
  });

  test('waits for agent until ready', async () => {
    const request = create(GetAgentCommandRequestSchema, { ...run, agentId: '@acme/agents/claude' });
    const returned = agents.getAgentCommand(request, new AbortController().signal);

    agents.add(scope, [{ id: 'claude', name: 'Claude Code', icon, terminal }]);

    expect(await returned).toMatchObject({ program: 'agent' });
  });

  test('skips agent added after waiting command is aborted', async () => {
    const requester = new AbortController();
    const command = vi.fn(terminal.command);
    const request = create(GetAgentCommandRequestSchema, { ...run, agentId: '@acme/agents/claude' });
    const returned = agents.getAgentCommand(request, requester.signal);

    requester.abort();
    agents.add(scope, [{ id: 'claude', name: 'Claude Code', icon, terminal: { command } }]);

    await expect(returned).rejects.toMatchObject({ code: Code.CANCELLED });
    expect(command).not.toHaveBeenCalled();
  });

  test('fails with NOT_FOUND for agent that does not exist once ready', async () => {
    const request = create(GetAgentCommandRequestSchema, { ...run, agentId: '@acme/agents/claude' });
    const returned = agents.getAgentCommand(request, new AbortController().signal);

    agents.ready();

    await expect(returned).rejects.toMatchObject({ code: Code.NOT_FOUND });
  });
});

describe('watchAgents', () => {
  test('sends agents and each change', async () => {
    const watch = agents.watchAgents(new AbortController().signal);
    expect((await watch.next()).value).toEqual({ agents: [] });

    const next = watch.next();
    agents.add(scope, [{ name: 'Claude Code', icon, terminal }]);

    expect((await next).value).toEqual({ agents: [{ id: '@acme/agents', name: 'Claude Code', icon }] });
  });

  test('ends on requester cancel', async () => {
    const requester = new AbortController();
    const watch = agents.watchAgents(requester.signal);
    await watch.next();

    const next = watch.next();
    requester.abort();

    expect((await next).done).toBe(true);
  });
});
