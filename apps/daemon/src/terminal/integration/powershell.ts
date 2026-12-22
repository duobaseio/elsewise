import type { ShellIntegration } from './integrations';

// TODO: Remove the Get-PSReadLineOption call once PSReadLine runs a command typed while it is still loading.
// https://github.com/PowerShell/PSReadLine/pull/3983
const SCRIPT = `& {
  if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { return }
  Set-StrictMode -Off
  $global:_elsewise = @{ Prompt = $function:prompt; ReadLine = $function:PSConsoleHostReadLine }
  function global:prompt {
    $_elsewise_ok = $?
    Set-StrictMode -Off
    if ($global:_elsewise.Running) {
      $_elsewise_stale = $global:LASTEXITCODE -eq $global:_elsewise.ExitCode -and
        $global:Error[0] -ne $global:_elsewise.Error
      $_elsewise_code = if ($_elsewise_ok) { 0 }
        elseif ($global:LASTEXITCODE -and -not $_elsewise_stale) { $global:LASTEXITCODE }
        else { 1 }
      [Console]::Write('{0}]133;D;{1}{2}', [char]27, $_elsewise_code, [char]7)
    }
    $global:_elsewise.Running = $false
    if (-not $global:_elsewise.Started) { Clear-History -Count 1 -Newest }
    $global:_elsewise.Started = $true
    [Console]::Write('{0}]133;A{1}', [char]27, [char]7)
    if (-not $_elsewise_ok) { Write-Error 'failed' -ErrorAction Ignore }
    & $global:_elsewise.Prompt
  }
  if ($global:_elsewise.ReadLine) {
    $null = Get-PSReadLineOption
    function global:PSConsoleHostReadLine {
      $_elsewise_line = & $global:_elsewise.ReadLine
      if ($_elsewise_line) {
        Set-StrictMode -Off
        $global:_elsewise.ExitCode = $global:LASTEXITCODE
        $global:_elsewise.Error = $global:Error[0]
        $global:_elsewise.Running = $true
        [Console]::Write('{0}]133;C{1}', [char]27, [char]7)
      }
      $_elsewise_line
    }
  }
}`;

const ARGS = /^-(l|login|nologo|noprofile)$/i;

/**
 * The integration for PowerShell, both `pwsh` and Windows PowerShell.
 */
export const powershell: ShellIntegration = {
  files: {},

  load({ program, args, env }) {
    if (!args.every((arg) => ARGS.test(arg))) {
      return undefined;
    }
    return { program, args: [...args, '-NoExit', '-Command', SCRIPT], env };
  },
};
