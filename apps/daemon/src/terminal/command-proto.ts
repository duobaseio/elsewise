import { TerminalCommand } from '@elsewise/daemon-plugin';
import { Code, TransportError } from '@elsewise/transport';
import * as z from 'zod';
import { toNativeAbsolutePath, toProtocolPath } from '../fs/path';
import type { SetProgramResumeRequest } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';

/**
 * The fields of a protobuf message that hold a command.
 */
type ProtoCommand = Pick<SetProgramResumeRequest, 'program' | 'args' | 'env' | 'absolutePath'>;

/**
 * Converts the command to its protobuf fields.
 */
export function toProtoCommand({ program, args = [], env = {}, cwd }: TerminalCommand): ProtoCommand {
  return { program, args: [...args], env, absolutePath: cwd === undefined ? '' : toProtocolPath(cwd) };
}

/**
 * Converts the protobuf fields to their command.
 */
export function fromProtoCommand({ program, args, env, absolutePath }: ProtoCommand): TerminalCommand {
  const cwd = absolutePath === '' ? undefined : toNativeAbsolutePath(absolutePath);
  const result = TerminalCommand.safeParse({ program, args, env, cwd });
  if (!result.success) {
    throw new TransportError(Code.INVALID_ARGUMENT, `the command is invalid: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}
