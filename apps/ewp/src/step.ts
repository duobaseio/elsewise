import { log, spinner } from '@clack/prompts';

/**
 * Shows `message` on stderr while `work` runs, and returns what it resolves to.
 */
export async function step<T>(message: string, work: Promise<T>): Promise<T> {
  if (!process.stderr.isTTY) {
    log.step(message, { output: process.stderr });
    return work;
  }

  // TODO: Remove `fail` and `onCancel` once clack's spinner exits with an error on Ctrl+C.
  const indicator = spinner({ output: process.stderr, onCancel: () => process.exit(1) });
  const fail = () => {
    indicator.cancel('Canceled');
    process.exitCode = 1;
  };
  process.once('exit', fail);
  indicator.start(message);
  try {
    const result = await work;
    indicator.stop(message);
    return result;
  } catch (error) {
    indicator.error(message);
    throw error;
  } finally {
    process.off('exit', fail);
  }
}
