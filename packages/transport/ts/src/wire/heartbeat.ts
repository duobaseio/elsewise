import { create, toBinary } from '@bufbuild/protobuf';
import { EnvelopeSchema } from '../gen/elsewise/transport/v1/envelope_pb';

export const PING = heartbeat('ping');
export const PONG = heartbeat('pong');

function heartbeat(body: 'ping' | 'pong'): Uint8Array<ArrayBuffer> {
  return toBinary(
    EnvelopeSchema,
    create(EnvelopeSchema, { kind: { case: 'heartbeat', value: { body: { case: body, value: {} } } } }),
  );
}

export function equals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}
