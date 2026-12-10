/**
 * A failure reported to the user by its message alone without a stack trace.
 */
export class CliError extends Error {
  override name = 'CliError';
}
