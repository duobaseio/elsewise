import { PluginScope } from '@elsewise/core';
import type { Agent } from '@elsewise/daemon-plugin';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AgentManager } from './agent-manager';

const icon = { light: '<svg/>' };
const terminal = { command: () => ({ program: 'agent' }) };

let agents: AgentManager;
let scope: PluginScope;

beforeEach(() => {
  agents = new AgentManager();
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
