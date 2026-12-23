// Requires a lowercase letter: zsh expands an unquoted global alias anywhere in a line, and most are named without one,
// e.g. `G` and Oh My Zsh's `...`.
const PROGRAM = /^(?=.*[a-z])[\w./:-]+$/;

// Other arguments are quoted: zsh asks to correct them with `correct_all`, and fish expands an abbreviation among them.
const OPTION = /^--?[a-z][\w-]*$/;

/**
 * Returns the line that runs the words in zsh, bash or fish.
 */
export function unixCommandLine(words: string[]): string {
  return words
    .map((word, index) =>
      (index === 0 ? PROGRAM : OPTION).test(word) ? word : `'${word.replace(/['\\]/g, "'\\$&'")}'`,
    )
    .join(' ');
}
