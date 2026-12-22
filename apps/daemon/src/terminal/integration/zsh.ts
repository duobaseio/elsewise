import type { ShellIntegration } from './integrations';

const ZSHENV = `if (( \${+ELSEWISE_USER_ZDOTDIR} )); then
  export ZDOTDIR="$ELSEWISE_USER_ZDOTDIR"
  unset ELSEWISE_USER_ZDOTDIR
else
  unset ZDOTDIR
fi
{
  [[ ! -r "\${ZDOTDIR-$HOME}/.zshenv" ]] || builtin source "\${ZDOTDIR-$HOME}/.zshenv"
} always {
  if [[ -o interactive ]]; then
    _elsewise_running=
    _elsewise_precmd() {
      builtin local code=$?
      [[ -z "\${_elsewise_running-}" ]] || builtin print -n "\\e]133;D;$code\\a"
      _elsewise_running=
      builtin print -n '\\e]133;A\\a'
    }
    _elsewise_preexec() {
      _elsewise_running=1
      builtin print -n '\\e]133;C\\a'
    }
    builtin typeset -ga precmd_functions preexec_functions
    precmd_functions+=(_elsewise_precmd)
    preexec_functions+=(_elsewise_preexec)
  fi
}
`;

const ARGS = new Set(['-i', '-l', '--login', '--interactive']);

/**
 * The integration for zsh.
 */
export const zsh: ShellIntegration = {
  files: { '.zshenv': ZSHENV },

  load({ program, args, env }, folder) {
    if (process.platform === 'win32' || !args.every((arg) => ARGS.has(arg))) {
      return undefined;
    }
    const integrated: Record<string, string> = { ...env, ZDOTDIR: folder };
    if (env.ZDOTDIR !== undefined) {
      integrated.ELSEWISE_USER_ZDOTDIR = env.ZDOTDIR;
    }
    return { program, args, env: integrated };
  },
};
