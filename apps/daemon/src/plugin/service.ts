import type { MessageInitShape } from '@bufbuild/protobuf';
import { type Client, Code, type HandlerContext, type ServiceImpl, TransportError } from '@elsewise/transport';
import type {
  CallRequest,
  CallResponse,
  PluginService,
  StreamRequest,
  StreamResponseSchema,
} from '../gen/elsewise/daemon/plugin/v1/plugin_service_pb';

/**
 * Passes the calls and streams of the plugins' frontend parts on to the plugin host, which the daemon parts run in.
 */
export class PluginServiceImpl implements ServiceImpl<typeof PluginService> {
  readonly #host: () => Client<typeof PluginService> | undefined;

  constructor(host: () => Client<typeof PluginService> | undefined) {
    this.#host = host;
  }

  call(request: CallRequest, { signal }: HandlerContext): Promise<CallResponse> {
    return this.#client().call(request, { signal });
  }

  async *stream(
    requests: AsyncIterable<StreamRequest>,
    { signal }: HandlerContext,
  ): AsyncGenerator<MessageInitShape<typeof StreamResponseSchema>> {
    const call = this.#client().stream({ signal });
    void (async () => {
      for await (const request of requests) {
        await call.send(request);
      }
      call.close();
    })().catch(() => call.cancel());

    yield* call.responses;
  }

  #client(): Client<typeof PluginService> {
    const host = this.#host();
    if (host === undefined) {
      throw new TransportError(Code.UNAVAILABLE, 'The plugin host is not running');
    }
    return host;
  }
}
