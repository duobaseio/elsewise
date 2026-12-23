import path from 'node:path';
import type { ShellIntegration } from './integrations';
import { unixCommandLine } from './unix';

const BASHRC = `if [ -n "\${ELSEWISE_BASH_LOGIN-}" ]; then
  unset ELSEWISE_BASH_LOGIN
  [ ! -r /etc/profile ] || . /etc/profile
  if [ -r "$HOME/.bash_profile" ]; then
    . "$HOME/.bash_profile"
  elif [ -r "$HOME/.bash_login" ]; then
    . "$HOME/.bash_login"
  elif [ -r "$HOME/.profile" ]; then
    . "$HOME/.profile"
  fi
else
  [ ! -r "$HOME/.bashrc" ] || . "$HOME/.bashrc"
fi
builtin bind 'set convert-meta off'
_elsewise_end='\\[\\e]133;B\\a\\]'
_elsewise_prompt() {
  [ -z "\${_elsewise_running-}" ] || builtin printf '\\033]133;D;%s\\007' "$_elsewise_code"
  _elsewise_running=
  builtin printf '\\033]133;A\\007'
  [ -z "\${PS1-}" ] || PS1="\${PS1%"$_elsewise_end"}"
  return "$_elsewise_code"
}
_elsewise_command='_elsewise_code=$?; if builtin declare -F _elsewise_prompt >/dev/null; then _elsewise_prompt; '
_elsewise_command+='else (builtin exit "$_elsewise_code"); fi && :'
PROMPT_COMMAND="$_elsewise_command\${PROMPT_COMMAND:+;$PROMPT_COMMAND}"
unset _elsewise_command
_elsewise_prompt_end() {
  [[ "\${PS1-}" == *"$_elsewise_end" ]] || PS1+="$_elsewise_end"
  PROMPT_COMMAND=\${PROMPT_COMMAND/$'\\n'_elsewise_prompt_end/}
  builtin local index
  for index in "\${!PROMPT_COMMAND[@]}"; do
    [ "\${PROMPT_COMMAND[index]}" != _elsewise_prompt_end ] || unset "PROMPT_COMMAND[index]"
  done
}
if [ -n "\${__bp_imported-}" ]; then
  precmd_functions+=(_elsewise_prompt_end)
else
  PROMPT_COMMAND+=$'\\n'_elsewise_prompt_end
  [ -z "\${PROMPT_COMMAND[1]+set}" ] || PROMPT_COMMAND+=(_elsewise_prompt_end)
fi
if builtin shopt -q promptvars &&
  { [ "\${BASH_VERSINFO[0]}" -gt 4 ] || { [ "\${BASH_VERSINFO[0]}" -eq 4 ] && [ "\${BASH_VERSINFO[1]}" -ge 4 ]; }; }; then
  PS0='\${_elsewise_none[_elsewise_running=1]-}\\e]133;C\\a'"\${PS0-}"
fi
`;

const ARGS = /^(-[il]+|--login)$/;

/**
 * The integration for bash.
 */
export const bash: ShellIntegration = {
  files: { bashrc: BASHRC },

  load({ program, args, env }, folder) {
    if (process.platform === 'win32' || !args.every((arg) => ARGS.test(arg))) {
      return undefined;
    }
    const integrated = { ...env };
    if (args.some((arg) => arg.includes('l'))) {
      integrated.ELSEWISE_BASH_LOGIN = '1';
    }
    return { program, args: ['--rcfile', path.join(folder, 'bashrc')], env: integrated };
  },

  commandLine: unixCommandLine,
};
