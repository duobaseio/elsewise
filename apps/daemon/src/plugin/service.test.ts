import { Code } from '@elsewise/transport';
import { describe, expect, test } from 'vitest';
import type { CallRequest, StreamRequest } from '../gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { PluginServiceImpl } from './service';

const context = { signal: new AbortController().signal };

describe('PluginServiceImpl', () => {
  test('fails call with UNAVAILABLE without plugin host', () => {
    const service = new PluginServiceImpl(() => undefined);

    expect(() => service.call({} as CallRequest, context)).toThrow(expect.objectContaining({ code: Code.UNAVAILABLE }));
  });

  test('fails stream with UNAVAILABLE without plugin host', async () => {
    const service = new PluginServiceImpl(() => undefined);
    const requests = (async function* (): AsyncGenerator<StreamRequest> {})();

    await expect(service.stream(requests, context).next()).rejects.toMatchObject({ code: Code.UNAVAILABLE });
  });
});
