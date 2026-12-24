import { type Client, Code, TransportError } from '@elsewise/transport';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { WatchAgentsRequest } from '../gen/elsewise/daemon/agent/v1/agent_service_pb';
import type { PluginHostService } from '../gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';
import { AgentServiceImpl } from './service';

const CLAUDE = { id: '@acme/claude', name: 'Claude Code' };

function host(exit: Promise<never>): Client<typeof PluginHostService> {
  return {
    async *watchAgents() {
      yield { agents: [CLAUDE] };
      await exit;
    },
  } as unknown as Client<typeof PluginHostService>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('watchPluginHost', () => {
  test("sends host's agents, then none once host exits", async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const service = new AgentServiceImpl();
    const watch = service.watchAgents({} as WatchAgentsRequest, { signal: new AbortController().signal });
    await watch.next();
    const { promise: exit, reject } = Promise.withResolvers<never>();

    const next = watch.next();
    const watching = service.watchPluginHost(host(exit));
    expect((await next).value).toEqual({ agents: [CLAUDE] });
    reject(new TransportError(Code.UNAVAILABLE, 'connection closed'));
    await watching;

    expect((await watch.next()).value).toEqual({ agents: [] });
    expect(log).not.toHaveBeenCalled();
  });

  test('logs unexpected error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new TransportError(Code.INTERNAL, 'broken');

    await new AgentServiceImpl().watchPluginHost(host(Promise.reject(error)));

    expect(log.mock.calls).toEqual([["Failed to watch the plugin host's agents", error]]);
  });
});

describe('command', () => {
  test('fails with UNAVAILABLE while plugin host is not running', async () => {
    await expect(new AgentServiceImpl().command({ agentId: CLAUDE.id })).rejects.toMatchObject({
      code: Code.UNAVAILABLE,
    });
  });

  test('fails with UNAVAILABLE for agent that takes too long', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    const service = new AgentServiceImpl();
    const getAgentCommand = () => Promise.reject(new TransportError(Code.CANCELLED, 'cancelled'));
    void service.watchPluginHost({ ...host(new Promise(() => {})), getAgentCommand });

    await expect(service.command({ agentId: CLAUDE.id })).rejects.toMatchObject({
      code: Code.UNAVAILABLE,
      message: 'the agent @acme/claude took too long to return its command',
    });
  });
});

describe('watchAgents', () => {
  test('ends on requester cancel', async () => {
    const requester = new AbortController();
    const watch = new AgentServiceImpl().watchAgents({} as WatchAgentsRequest, { signal: requester.signal });
    await watch.next();

    const next = watch.next();
    requester.abort();

    expect((await next).done).toBe(true);
  });
});
