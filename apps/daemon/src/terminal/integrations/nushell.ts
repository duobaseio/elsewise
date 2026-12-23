import type { ShellIntegration } from './integrations';

/**
 * The integration for Nushell.
 *
 * Nushell sends OSC 133 by default.
 */
export const nushell: ShellIntegration = {
  files: {},
  load: (command) => command,

  commandLine(words) {
    const line = words.map((word) => (/^[\w-]+$/.test(word) ? word : `"${escapeWord(word)}"`)).join(' ');
    return line.startsWith('"') ? `^${line}` : line;
  },
};

function escapeWord(word: string): string {
  return word.replace(/["\\]/g, '\\$&').replaceAll('!', '\\u{21}');
}
