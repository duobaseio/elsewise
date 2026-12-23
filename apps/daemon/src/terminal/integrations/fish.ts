import type { ShellIntegration } from './integrations';
import { unixCommandLine } from './unix';

/**
 * The integration for fish.
 *
 * Fish sends OSC 133 by default from version 4.
 */
export const fish: ShellIntegration = {
  files: {},
  load: (command) => command,
  commandLine: unixCommandLine,
};
