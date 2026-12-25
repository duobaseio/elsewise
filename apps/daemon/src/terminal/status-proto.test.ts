import { create } from '@bufbuild/protobuf';
import type { ProgramStatus } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { describe, expect, test } from 'vitest';
import { ProgramStatusSchema } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { fromProtoStatus, toProtoStatus } from './status-proto';

describe('toProtoStatus', () => {
  test('rounds progress', () => {
    expect(toProtoStatus({ state: 'working', progress: 66.7 })).toMatchObject({
      state: { value: { progress: { percent: 67 } } },
    });
  });
});

describe('fromProtoStatus', () => {
  const details = { id: 'agents/2', app: 'demo', title: 'Tests', message: 'Running' };

  test.each<ProgramStatus>([
    { state: 'idle' },
    { ...details, state: 'done' },
    { ...details, state: 'working', progress: 40 },
    { ...details, state: 'blocked', waitingFor: 'question', progress: undefined },
  ])('returns $state status toProtoStatus was given', (status) => {
    expect(fromProtoStatus(create(ProgramStatusSchema, toProtoStatus(status)))).toEqual(status);
  });

  test('fails with INVALID_ARGUMENT for status without state', () => {
    expect(() => fromProtoStatus(create(ProgramStatusSchema))).toThrow(
      expect.objectContaining({ code: Code.INVALID_ARGUMENT }),
    );
  });
});
