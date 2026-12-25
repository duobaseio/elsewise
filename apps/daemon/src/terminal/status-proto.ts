import type { MessageInitShape } from '@bufbuild/protobuf';
import type { ProgramStatus } from '@elsewise/daemon-plugin';
import { Code, TransportError } from '@elsewise/transport';
import {
  ProgramStatus_Blocked_Type as BlockedType,
  type ProgramStatusSchema,
  type ProgramStatus as ProtoStatus,
} from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';

const BLOCKED_TYPES = {
  permission: BlockedType.PERMISSION,
  question: BlockedType.QUESTION,
  auth: BlockedType.AUTH,
} as const;

/**
 * Converts the status to its protobuf message.
 */
export function toProtoStatus(status: ProgramStatus): MessageInitShape<typeof ProgramStatusSchema> {
  const details = { id: status.id, app: status.app, title: status.title, message: status.message };
  const progress =
    'progress' in status && status.progress !== undefined ? { percent: Math.round(status.progress) } : undefined;
  switch (status.state) {
    case 'working':
      return { ...details, state: { case: 'working', value: { progress } } };
    case 'blocked': {
      const type = status.waitingFor ? BLOCKED_TYPES[status.waitingFor] : BlockedType.UNSPECIFIED;
      return { ...details, state: { case: 'blocked', value: { type, progress } } };
    }
    default:
      return { ...details, state: { case: status.state, value: {} } };
  }
}

/**
 * Converts the protobuf message to its status.
 */
export function fromProtoStatus(status: ProtoStatus | undefined): ProgramStatus {
  if (!status?.state.case) {
    throw new TransportError(Code.INVALID_ARGUMENT, 'the status has no state');
  }
  const { id, app, title, message, state } = status;
  const details = {
    id: id || undefined,
    app: app || undefined,
    title: title || undefined,
    message: message || undefined,
  };
  switch (state.case) {
    case 'working':
      return { ...details, state: state.case, progress: state.value.progress?.percent };
    case 'blocked': {
      const { type, progress } = state.value;
      const waitingFor = (['permission', 'question', 'auth'] as const).find((kind) => BLOCKED_TYPES[kind] === type);
      return { ...details, state: state.case, waitingFor, progress: progress?.percent };
    }
    default:
      return { ...details, state: state.case };
  }
}
