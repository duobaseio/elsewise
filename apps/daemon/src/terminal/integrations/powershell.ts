import type { ShellIntegration } from './integrations';
import { pwsh } from './pwsh';

/**
 * The integration for Windows PowerShell.
 */
export const powershell: ShellIntegration = {
  ...pwsh,
  commandLine: ([program = '', ...args]) => pwsh.commandLine([program, ...args.map(escapeQuotes)]),
};

function escapeQuotes(arg: string): string {
  const spaced = /\s/.test(arg);
  const quote = spaced && !/^[^"]*("[^"]*"[^"]*)*\s/.test(arg) ? '""' : '\\"';
  const escaped = arg === '' ? '""' : arg.replace(/(\\*)"/g, `$1$1${quote}`);
  return spaced ? escaped.replace(/\\+$/, '$&$&') : escaped;
}
