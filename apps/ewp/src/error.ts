import { inspect } from 'node:util';
import { ISSUES } from './links';

/**
 * A failure reported to the user by its message alone without a stack trace.
 */
export class CliError extends Error {
  override name = 'CliError';
}

/**
 * Returns what to print for an error that ended the command. Only a bug in `ewp` is printed with its stack trace.
 */
export function messageOf(error: unknown): string {
  if (error instanceof CliError || isSystemError(error)) {
    return error.message;
  }
  return `This is a bug in ewp. Please report it at ${ISSUES}\n\n${inspect(error)}`;
}

function isSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'syscall' in error;
}
