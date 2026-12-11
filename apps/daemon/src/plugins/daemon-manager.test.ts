import { PluginScope } from '@elsewise/core';
import { DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { type Channel, type Client, Code, TransportError } from '@elsewise/transport';
import { describe, expect, test, vi } from 'vitest';
import { channelPair } from '../../test/channels';
import type { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { DaemonManager } from './daemon-manager';
import { SettingsManager } from './settings-manager';

const encode = (value: string) => new TextEncoder().encode(value);

function setUp(): { daemon: DaemonManager; frontend: Channel } {
  const [frontend, host] = channelPair();
  const settings = new SettingsManager(DEFAULT_DAEMON_SETTINGS, {} as Client<typeof SettingsService>);
  const daemon = new DaemonManager(settings);
  host.handlePrefix('@', (stream) => daemon.serve(stream));
  return { daemon, frontend };
}

async function call(frontend: Channel, method: string, ...requests: string[]): Promise<string[]> {
  const stream = frontend.open(method);
  for (const request of requests) {
    await stream.send(encode(request));
  }
  stream.close();

  const responses: string[] = [];
  for await (const response of stream.responses) {
    responses.push(new TextDecoder().decode(response));
  }
  return responses;
}

describe('handle', () => {
  test('handles id under scope id', async () => {
    const { daemon, frontend } = setUp();
    daemon.handle(new PluginScope('@test/a'), 'echo', async (stream) => {
      for await (const request of stream.requests) {
        await stream.send(request);
      }
    });

    expect(await call(frontend, '@test/a/echo', 'one', 'two')).toEqual(['one', 'two']);
  });

  test('ends other plugin stream as unimplemented', async () => {
    const { daemon, frontend } = setUp();
    daemon.handle(new PluginScope('@test/a'), 'echo', async () => {});
    daemon.ready();

    await expect(call(frontend, '@test/b/echo')).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
  });

  test('ends stream with handler error', async () => {
    const { daemon, frontend } = setUp();
    daemon.handle(new PluginScope('@test/a'), 'find', async () => {
      throw new TransportError(Code.NOT_FOUND, 'no such symbol');
    });

    await expect(call(frontend, '@test/a/find')).rejects.toMatchObject({
      code: Code.NOT_FOUND,
      message: 'no such symbol',
    });
  });

  test('keeps first handler', async () => {
    const { daemon, frontend } = setUp();
    const scope = new PluginScope('@test/a');
    daemon.handle(scope, 'name', async (stream) => {
      await stream.send(encode('first'));
    });
    daemon.handle(scope, 'name', async (stream) => {
      await stream.send(encode('second'));
    });

    expect(await call(frontend, '@test/a/name')).toEqual(['first']);
  });

  test('stops handling on scope dispose', async () => {
    const { daemon, frontend } = setUp();
    const scope = new PluginScope('@test/a');
    daemon.handle(scope, 'echo', async () => {});
    daemon.ready();

    await scope.dispose();

    await expect(call(frontend, '@test/a/echo')).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
  });

  test('ends open stream on scope dispose', async () => {
    const { daemon, frontend } = setUp();
    const scope = new PluginScope('@test/a');
    daemon.handle(scope, 'wait', async (stream) => {
      await stream.send(encode('open'));
      await new Promise(() => {});
    });
    const stream = frontend.open('@test/a/wait');
    const responses = stream.responses[Symbol.asyncIterator]();
    await responses.next();

    await scope.dispose();

    await expect(responses.next()).rejects.toMatchObject({ code: Code.UNAVAILABLE });
  });

  test('omits handler for disposed scope', async () => {
    const { daemon, frontend } = setUp();
    const scope = new PluginScope('@test/a');
    await scope.dispose();
    daemon.ready();

    daemon.handle(scope, 'echo', async () => {});

    await expect(call(frontend, '@test/a/echo')).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
  });
});

describe('serve', () => {
  test('holds stream until handler is added', async () => {
    const { daemon, frontend } = setUp();
    const responses = call(frontend, '@test/a/echo', 'one');
    await new Promise((resolve) => setTimeout(resolve, 20));

    daemon.handle(new PluginScope('@test/a'), 'echo', async (stream) => {
      for await (const request of stream.requests) {
        await stream.send(request);
      }
    });

    expect(await responses).toEqual(['one']);
  });

  test('holds stream while other handler is added', async () => {
    const { daemon, frontend } = setUp();
    const responses = call(frontend, '@test/a/echo', 'one');
    await new Promise((resolve) => setTimeout(resolve, 20));
    daemon.handle(new PluginScope('@test/b'), 'echo', async () => {});
    await new Promise((resolve) => setTimeout(resolve, 20));

    daemon.handle(new PluginScope('@test/a'), 'echo', async (stream) => {
      for await (const request of stream.requests) {
        await stream.send(request);
      }
    });

    expect(await responses).toEqual(['one']);
  });

  test('omits handler for stream cancelled while held', async () => {
    const { daemon, frontend } = setUp();
    const stream = frontend.open('@test/a/echo');
    await new Promise((resolve) => setTimeout(resolve, 20));
    stream.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const handler = vi.fn(async () => {});

    daemon.handle(new PluginScope('@test/a'), 'echo', handler);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(handler).not.toHaveBeenCalled();
  });

  test('ends held stream as unimplemented once ready', async () => {
    const { daemon, frontend } = setUp();
    const responses = call(frontend, '@test/a/echo');
    responses.catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 20));

    daemon.ready();

    await expect(responses).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
  });
});
