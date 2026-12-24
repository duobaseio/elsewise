import { PluginScope } from '@elsewise/core';
import { Code, TransportError } from '@elsewise/transport';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { CallRequest, StreamRequest } from '../gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { DaemonManager } from './daemon-manager';
import type { SettingsManager } from './settings-manager';

const requester = new AbortController();

afterEach(() => {
  vi.restoreAllMocks();
});

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function callRequest(pluginId: string, method: string, payload = ''): CallRequest {
  return { pluginId, method, payload: encoder.encode(payload) } as CallRequest;
}

async function* streamRequests(pluginId: string, method: string, ...payloads: string[]): AsyncGenerator<StreamRequest> {
  yield { kind: { case: 'open', value: { pluginId, method } } } as StreamRequest;
  for (const payload of payloads) {
    yield { kind: { case: 'payload', value: encoder.encode(payload) } } as StreamRequest;
  }
}

async function collect(responses: AsyncIterable<{ payload?: Uint8Array }>): Promise<string[]> {
  const seen: string[] = [];
  for await (const { payload } of responses) {
    seen.push(decoder.decode(payload));
  }
  return seen;
}

describe('call', () => {
  test('returns payload handler returns', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleCall(new PluginScope('@acme/hello'), 'greet', (payload) =>
      encoder.encode(`hello ${decoder.decode(payload)}`),
    );

    const { payload } = await daemon.call(callRequest('@acme/hello', 'greet', 'world'), requester.signal);

    expect(decoder.decode(payload)).toBe('hello world');
  });

  test('keeps first handler for method and logs later one', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const daemon = new DaemonManager({} as SettingsManager);
    const scope = new PluginScope('@acme/hello');
    daemon.handleCall(scope, 'greet', () => encoder.encode('first'));
    daemon.handleCall(scope, 'greet', () => encoder.encode('second'));

    const { payload } = await daemon.call(callRequest('@acme/hello', 'greet'), requester.signal);

    expect(decoder.decode(payload)).toBe('first');
    expect(log.mock.calls).toEqual([['Plugin @acme/hello already handles greet']]);
  });

  test("calls only named plugin's handler", async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleCall(new PluginScope('@acme/hello'), 'greet', () => encoder.encode('hello'));
    daemon.handleCall(new PluginScope('@acme/other'), 'greet', () => encoder.encode('other'));

    const { payload } = await daemon.call(callRequest('@acme/other', 'greet'), requester.signal);

    expect(decoder.decode(payload)).toBe('other');
  });

  test('waits for handler until ready', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const response = daemon.call(callRequest('@acme/hello', 'greet'), requester.signal);

    daemon.handleCall(new PluginScope('@acme/hello'), 'greet', () => encoder.encode('late'));

    expect(decoder.decode((await response).payload)).toBe('late');
  });

  test('skips handler added after waiting call is cancelled', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const cancellation = new AbortController();
    const response = daemon.call(callRequest('@acme/hello', 'greet'), cancellation.signal);
    const handler = vi.fn(() => encoder.encode('late'));

    cancellation.abort();
    daemon.handleCall(new PluginScope('@acme/hello'), 'greet', handler);

    await expect(response).rejects.toMatchObject({ code: Code.CANCELLED });
    expect(handler).not.toHaveBeenCalled();
  });

  test('throws UNIMPLEMENTED for held call without handler once ready', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const response = daemon.call(callRequest('@acme/hello', 'greet'), requester.signal);

    daemon.ready();

    await expect(response).rejects.toMatchObject({ code: Code.UNIMPLEMENTED });
  });

  test('throws UNIMPLEMENTED for stream handler method', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleStream(new PluginScope('@acme/hello'), 'greet', async function* () {});
    daemon.ready();

    await expect(daemon.call(callRequest('@acme/hello', 'greet'), requester.signal)).rejects.toMatchObject({
      code: Code.UNIMPLEMENTED,
    });
  });

  test('throws UNIMPLEMENTED after scope dispose', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const scope = new PluginScope('@acme/hello');
    daemon.handleCall(scope, 'greet', () => encoder.encode('hello'));
    daemon.ready();

    await scope.dispose();

    await expect(daemon.call(callRequest('@acme/hello', 'greet'), requester.signal)).rejects.toMatchObject({
      code: Code.UNIMPLEMENTED,
    });
  });

  test('keeps handler added while earlier handler is being disposed', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const scope = new PluginScope('@acme/hello');
    const child = scope.child();
    daemon.handleCall(child, 'greet', () => encoder.encode('old'));

    const disposing = child.dispose();
    daemon.handleCall(scope, 'greet', () => encoder.encode('new'));
    await disposing;
    daemon.ready();

    const { payload } = await daemon.call(callRequest('@acme/hello', 'greet'), requester.signal);
    expect(decoder.decode(payload)).toBe('new');
  });

  test('ignores and logs handler added to disposed scope', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const daemon = new DaemonManager({} as SettingsManager);
    const scope = new PluginScope('@acme/hello');
    await scope.dispose();
    daemon.handleCall(scope, 'greet', () => encoder.encode('hello'));
    daemon.ready();

    await expect(daemon.call(callRequest('@acme/hello', 'greet'), requester.signal)).rejects.toMatchObject({
      code: Code.UNIMPLEMENTED,
    });
    expect(log.mock.calls).toEqual([['Plugin @acme/hello cannot handle greet: its scope is disposed']]);
  });

  test('throws UNAVAILABLE and aborts signal on scope dispose', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const scope = new PluginScope('@acme/hello');
    const { promise: called, resolve: call } = Promise.withResolvers<AbortSignal>();
    daemon.handleCall(scope, 'greet', (_payload, signal) => {
      call(signal);
      return new Promise(() => {});
    });
    const response = daemon.call(callRequest('@acme/hello', 'greet'), requester.signal);
    const signal = await called;

    await scope.dispose();

    await expect(response).rejects.toMatchObject({ code: Code.UNAVAILABLE });
    expect(signal.aborted).toBe(true);
  });

  test('aborts signal on requester cancel', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const { promise: called, resolve: call } = Promise.withResolvers<AbortSignal>();
    daemon.handleCall(new PluginScope('@acme/hello'), 'greet', (_payload, signal) => {
      call(signal);
      return new Promise(() => {});
    });
    const cancellation = new AbortController();
    void daemon.call(callRequest('@acme/hello', 'greet'), cancellation.signal);
    const signal = await called;

    cancellation.abort();

    expect(signal.aborted).toBe(true);
  });

  test('throws error handler throws', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleCall(new PluginScope('@acme/hello'), 'greet', () => {
      throw new Error('no greeting');
    });

    await expect(daemon.call(callRequest('@acme/hello', 'greet'), requester.signal)).rejects.toThrow('no greeting');
  });
});

describe('stream', () => {
  test('returns each payload handler returns', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleStream(new PluginScope('@acme/hello'), 'echo', async function* (payloads) {
      for await (const payload of payloads) {
        yield encoder.encode(`echo ${decoder.decode(payload)}`);
      }
    });

    const responses = daemon.stream(streamRequests('@acme/hello', 'echo', 'a', 'b'), requester.signal);

    expect(await collect(responses)).toEqual(['echo a', 'echo b']);
  });

  test('throws INVALID_ARGUMENT for first request without open', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const requests = (async function* (): AsyncGenerator<StreamRequest> {
      yield { kind: { case: 'payload', value: new Uint8Array() } } as StreamRequest;
    })();

    await expect(collect(daemon.stream(requests, requester.signal))).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('throws INVALID_ARGUMENT for second open', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleStream(new PluginScope('@acme/hello'), 'echo', async function* (payloads) {
      for await (const payload of payloads) {
        yield payload;
      }
    });
    const requests = (async function* (): AsyncGenerator<StreamRequest> {
      yield* streamRequests('@acme/hello', 'echo');
      yield* streamRequests('@acme/hello', 'echo');
    })();

    await expect(collect(daemon.stream(requests, requester.signal))).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('throws INVALID_ARGUMENT for second open that handler catches', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleStream(new PluginScope('@acme/hello'), 'echo', async function* (payloads) {
      try {
        for await (const payload of payloads) {
          yield payload;
        }
      } catch {
        yield encoder.encode('carried on');
      }
    });
    const requests = (async function* (): AsyncGenerator<StreamRequest> {
      yield* streamRequests('@acme/hello', 'echo');
      yield* streamRequests('@acme/hello', 'echo');
    })();

    await expect(collect(daemon.stream(requests, requester.signal))).rejects.toMatchObject({
      code: Code.INVALID_ARGUMENT,
    });
  });

  test('waits for handler until ready', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const responses = collect(daemon.stream(streamRequests('@acme/hello', 'echo'), requester.signal));

    daemon.handleStream(new PluginScope('@acme/hello'), 'echo', async function* () {
      yield encoder.encode('late');
    });

    expect(await responses).toEqual(['late']);
  });

  test('skips handler added after waiting stream is cancelled', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const cancellation = new AbortController();
    const responses = collect(daemon.stream(streamRequests('@acme/hello', 'echo'), cancellation.signal));
    const handler = vi.fn(async function* () {
      yield encoder.encode('late');
    });

    cancellation.abort();
    daemon.handleStream(new PluginScope('@acme/hello'), 'echo', handler);

    await expect(responses).rejects.toMatchObject({ code: Code.CANCELLED });
    expect(handler).not.toHaveBeenCalled();
  });

  test('throws UNIMPLEMENTED for call handler method', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    daemon.handleCall(new PluginScope('@acme/hello'), 'echo', (payload) => payload);
    daemon.ready();

    await expect(collect(daemon.stream(streamRequests('@acme/hello', 'echo'), requester.signal))).rejects.toMatchObject(
      {
        code: Code.UNIMPLEMENTED,
      },
    );
  });

  test('throws UNAVAILABLE and aborts signal on scope dispose', async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const scope = new PluginScope('@acme/hello');
    const { promise: called, resolve: call } = Promise.withResolvers<AbortSignal>();
    daemon.handleStream(scope, 'echo', async function* (_payloads, signal) {
      yield encoder.encode('first');
      call(signal);
      await new Promise(() => {});
    });
    const responses = daemon.stream(streamRequests('@acme/hello', 'echo'), requester.signal)[Symbol.asyncIterator]();
    expect(decoder.decode((await responses.next()).value?.payload)).toBe('first');
    const next = responses.next();
    const signal = await called;

    await scope.dispose();

    await expect(next).rejects.toBeInstanceOf(TransportError);
    await expect(next).rejects.toMatchObject({ code: Code.UNAVAILABLE });
    expect(signal.aborted).toBe(true);
  });

  test("ends handler's responses on requester cancel", async () => {
    const daemon = new DaemonManager({} as SettingsManager);
    const { promise: ended, resolve: end } = Promise.withResolvers<void>();
    daemon.handleStream(new PluginScope('@acme/hello'), 'echo', async function* () {
      try {
        yield encoder.encode('first');
        yield encoder.encode('second');
      } finally {
        end();
      }
    });
    const responses = daemon.stream(streamRequests('@acme/hello', 'echo'), requester.signal)[Symbol.asyncIterator]();
    await responses.next();

    await responses.return?.(undefined);

    await ended;
  });
});
