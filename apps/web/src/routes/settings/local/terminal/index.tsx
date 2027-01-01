import { Input } from '@elsewise/components/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@elsewise/components/components/select';
import { Separator } from '@elsewise/components/components/separator';
import { IntInput, Row, SplitPage } from '@elsewise/components/components/settings';
import { Switch } from '@elsewise/components/components/switch';
import { useDraft } from '@elsewise/components/lib/draft';
import { PLATFORM } from '@elsewise/components/lib/platform';
import {
  type CursorStyle,
  DEFAULT_DAEMON_SETTINGS,
  type FrontendSettings,
  type SettingsSearchTerm,
  Shell,
  TERMINAL_FONT_SIZES,
  useWatch,
} from '@elsewise/frontend-plugin';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Terminal as XTerm } from '@xterm/xterm';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-manager';
import { daemonQuery, LOCAL_DAEMON_ID, useDaemon } from '@/daemon/daemons-manager';
import { DEFAULT_MONO_FONTS, monoFontStack } from '@/settings/fonts';
import { useFrontendSettings } from '@/settings/settings';
import { useUpdateFrontendSettingsSection } from '@/settings/settings-manager';
import { Terminal as TerminalView } from '@/terminal/terminal';
import { EnvironmentRow } from '../-environment-row';
import { FontRows } from '../-font-rows';
import { ThemeSelect } from '../-theme';

export const Route = createFileRoute('/settings/local/terminal/')({ component: Terminal });

export const TERMINAL_TERMS = {
  theme: { label: 'Theme', keywords: ['colors', 'color scheme', 'ansi', 'palette', 'light', 'dark'] },
  font: { label: 'Font', keywords: ['font family', 'typeface', 'monospace', 'font size', 'terminal font'] },
  lineHeight: { label: 'Line height', keywords: ['line spacing', 'leading', 'row height', 'terminal font'] },
  ligatures: { label: 'Ligatures', keywords: ['font', 'glyphs', 'monospace', 'terminal font'] },
  cursorStyle: { label: 'Cursor style', keywords: ['caret', 'block', 'underline', 'bar', 'beam'] },
  cursorBlink: { label: 'Cursor blinking', keywords: ['caret', 'blink', 'flash'] },
  defaultName: { label: 'Default name', keywords: ['title', 'tab', 'label', 'new', 'rename'] },
  shell: { label: 'Shell', keywords: ['command', 'arguments', 'bash', 'zsh', 'fish', 'powershell', 'login'] },
  environment: { label: 'Environment', keywords: ['variables', 'env', 'path', 'export'] },
  closeConfirmation: { label: 'Close confirmation', keywords: ['ask', 'prompt', 'warn', 'exit', 'kill', 'tab'] },
  copyOnSelect: { label: 'Copy on select', keywords: ['clipboard', 'selection', 'auto copy'] },
  ...(PLATFORM === 'mac' && {
    macOptionClickForcesSelection: {
      label: 'Option-click to select',
      keywords: ['alt', 'mouse', 'selection', 'tmux', 'vim'],
    },
    macOptionIsMeta: { label: 'Option as Meta', keywords: ['alt', 'keyboard', 'emacs', 'readline'] },
  }),
  scrollback: { label: 'Scrollback', keywords: ['history', 'lines', 'buffer', 'scroll'] },
} as const satisfies Partial<
  Record<
    | keyof FrontendSettings['terminal']
    | 'lineHeight'
    | 'ligatures'
    | 'defaultName'
    | 'shell'
    | 'environment'
    | 'scrollback',
    SettingsSearchTerm
  >
>;

const CURSOR_STYLES: Record<CursorStyle, string> = { block: 'Block', underline: 'Underline', bar: 'Bar' };

const PROMPT = '\x1b[32m➜\x1b[0m \x1b[36melsewise\x1b[0m \x1b[35mgit:(main)\x1b[0m ';

const TRANSCRIPT = [
  `${PROMPT}ls`,
  '\x1b[1;34mapps\x1b[0m  \x1b[1;34mdaemon\x1b[0m  \x1b[1;34mproto\x1b[0m  Makefile  README.md',
  '',
  `${PROMPT}git remote get-url origin`,
  'https://github.com/duobaseio/elsewise',
  '',
  `${PROMPT}git status --short`,
  ' \x1b[33mM\x1b[0m apps/web/src/styles.css',
  '\x1b[31m??\x1b[0m apps/web/src/terminal/',
  '',
  `${PROMPT}make check`,
  'cargo check --workspace  \x1b[32mok\x1b[0m',
  'pnpm --filter web test   \x1b[32m104 passed\x1b[0m, \x1b[33m2 skipped\x1b[0m',
  '\x1b[1;33mwarning\x1b[0m: unused import `foo`  \x1b[2mdaemon/src/main.rs:12\x1b[0m',
  '\x1b[1;31merror\x1b[0m: mismatched types  \x1b[2mdaemon/src/main.rs:40\x1b[0m',
  '',
  PROMPT,
].join('\r\n');

export function Terminal() {
  const terminal = useFrontendSettings(undefined, (settings) => settings.terminal);
  const themes = useWatch(useApplicationManager().appearance.themes);
  const set = useUpdateFrontendSettingsSection('terminal');

  const local = useDaemon(LOCAL_DAEMON_ID);
  const subscribeLocal = useCallback((listener: () => void) => local.onSettingsChange(listener), [local]);

  const scrollback = useSyncExternalStore(subscribeLocal, () => local.settings.terminal.scrollback);
  const saveScrollback = (value: number) =>
    void local
      .updateSettings([{ path: ['terminal', 'scrollback'], value }])
      .catch((error: unknown) => console.error('settings: save failed on daemon local', error));

  const savedDefaultName = useSyncExternalStore(subscribeLocal, () => local.settings.terminal.defaultName);
  const [defaultName, setDefaultName] = useDraft(savedDefaultName, {
    parse: (draft) => draft.trim() || DEFAULT_DAEMON_SETTINGS.terminal.defaultName,
  });
  const saveDefaultName = (value: string) =>
    void local
      .updateSettings([{ path: ['terminal', 'defaultName'], value }])
      .catch((error: unknown) => console.error('settings: save failed on daemon local', error));

  const shell = useShell(LOCAL_DAEMON_ID);

  const savedEnvironment = useSyncExternalStore(subscribeLocal, () => local.settings.terminal.environment);
  const [environment, setEnvironment] = useDraft(savedEnvironment, { initial: (environment) => environment });

  const [preview, setPreview] = useState<XTerm | null>(null);

  useEffect(() => {
    const xterm = new XTerm({ allowProposedApi: true });
    xterm.write(TRANSCRIPT);
    setPreview(xterm);
    // Disposes after the preview's own cleanup, which React runs after this one.
    return () => void setTimeout(() => xterm.dispose());
  }, []);

  return (
    <SplitPage preview={preview && <TerminalView xterm={preview} />} title="Terminal">
      <Row
        id="theme"
        label={TERMINAL_TERMS.theme.label}
        description="The terminal's colors."
        help="A theme without a light or dark variant uses the default theme's variant."
      >
        <ThemeSelect
          inheritable
          label={TERMINAL_TERMS.theme.label}
          themes={themes}
          theme={terminal.theme}
          onChange={(theme) => set({ theme })}
        />
      </Row>

      <Separator />

      <FontRows
        defaults={DEFAULT_MONO_FONTS}
        description="The terminal's font."
        font={terminal.font}
        lineHeightDescription="A multiple of the font height, between 1 and 2.5."
        onChange={(font) => set({ font })}
        sizes={TERMINAL_FONT_SIZES}
        stack={monoFontStack}
        terms={TERMINAL_TERMS}
      />

      <Separator />

      <Row id="cursorStyle" label={TERMINAL_TERMS.cursorStyle.label} description="The terminal's cursor shape.">
        <Select
          items={CURSOR_STYLES}
          onValueChange={(cursorStyle) => {
            if (cursorStyle) {
              set({ cursorStyle });
            }
          }}
          value={terminal.cursorStyle}
        >
          <SelectTrigger aria-label={TERMINAL_TERMS.cursorStyle.label} autoWidth size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(CURSOR_STYLES).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      <Row
        id="cursorBlink"
        label={TERMINAL_TERMS.cursorBlink.label}
        description="Whether the cursor blinks while the terminal is focused."
      >
        <Switch
          aria-label={TERMINAL_TERMS.cursorBlink.label}
          checked={terminal.cursorBlink}
          onCheckedChange={(cursorBlink) => set({ cursorBlink })}
        />
      </Row>

      <Separator />

      <Row
        id="defaultName"
        label={TERMINAL_TERMS.defaultName.label}
        description="The default name for new terminals."
        onReset={
          savedDefaultName === DEFAULT_DAEMON_SETTINGS.terminal.defaultName
            ? undefined
            : () => saveDefaultName(DEFAULT_DAEMON_SETTINGS.terminal.defaultName)
        }
      >
        <Input
          aria-label={TERMINAL_TERMS.defaultName.label}
          className="w-40"
          size="sm"
          onBlur={() => setDefaultName(savedDefaultName)}
          onChange={(event) => {
            setDefaultName(event.target.value);
            const name = event.target.value.trim() || DEFAULT_DAEMON_SETTINGS.terminal.defaultName;
            if (name !== savedDefaultName) {
              saveDefaultName(name);
            }
          }}
          placeholder={DEFAULT_DAEMON_SETTINGS.terminal.defaultName}
          spellCheck={false}
          value={defaultName}
        />
      </Row>

      <Row
        id="shell"
        label={TERMINAL_TERMS.shell.label}
        description="The command run by new terminals. Defaults to the system's shell."
        onReset={shell.reset}
      >
        <Input
          aria-invalid={shell.invalid}
          aria-label={TERMINAL_TERMS.shell.label}
          className="w-64"
          size="sm"
          onBlur={shell.commit}
          onChange={(event) => shell.setCommand(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              shell.commit();
            } else if (event.key === 'Escape') {
              shell.restore();
            }
          }}
          placeholder={shell.defaultCommand}
          spellCheck={false}
          value={shell.command}
        />
      </Row>

      <EnvironmentRow
        id="environment"
        label={TERMINAL_TERMS.environment.label}
        description="A new terminal's environment variables."
        environment={environment}
        onChange={(environment) => {
          setEnvironment(environment);
          void local
            .updateSettings([{ path: ['terminal', 'environment'], value: environment }])
            .catch((error: unknown) => {
              console.error('settings: save failed on daemon local', error);
              setEnvironment(local.settings.terminal.environment);
            });
        }}
      />

      <Separator />

      <Row
        id="closeConfirmation"
        label={TERMINAL_TERMS.closeConfirmation.label}
        description="Display a confirmation dialog before closing a terminal."
        help="Applies only to new terminals."
      >
        <Switch
          aria-label={TERMINAL_TERMS.closeConfirmation.label}
          checked={terminal.closeConfirmation}
          onCheckedChange={(closeConfirmation) => set({ closeConfirmation })}
        />
      </Row>

      <Row
        id="copyOnSelect"
        label={TERMINAL_TERMS.copyOnSelect.label}
        description="Copy text to clipboard on selection."
      >
        <Switch
          aria-label={TERMINAL_TERMS.copyOnSelect.label}
          checked={terminal.copyOnSelect}
          onCheckedChange={(copyOnSelect) => set({ copyOnSelect })}
        />
      </Row>

      {TERMINAL_TERMS.macOptionClickForcesSelection && (
        <Row
          id="macOptionClickForcesSelection"
          label={TERMINAL_TERMS.macOptionClickForcesSelection.label}
          description="Hold Option to select text and open the context menu in programs that use the mouse, e.g. tmux."
        >
          <Switch
            aria-label={TERMINAL_TERMS.macOptionClickForcesSelection.label}
            checked={terminal.macOptionClickForcesSelection}
            onCheckedChange={(macOptionClickForcesSelection) => set({ macOptionClickForcesSelection })}
          />
        </Row>
      )}

      {TERMINAL_TERMS.macOptionIsMeta && (
        <Row
          id="macOptionIsMeta"
          label={TERMINAL_TERMS.macOptionIsMeta.label}
          description="Use Option as the Meta key instead of typing special characters."
        >
          <Switch
            aria-label={TERMINAL_TERMS.macOptionIsMeta.label}
            checked={terminal.macOptionIsMeta}
            onCheckedChange={(macOptionIsMeta) => set({ macOptionIsMeta })}
          />
        </Row>
      )}

      <Row
        id="scrollback"
        label={TERMINAL_TERMS.scrollback.label}
        description="The maximum number of lines the terminal keeps in its buffer, between 1,000 and 100,000."
        onReset={
          scrollback === DEFAULT_DAEMON_SETTINGS.terminal.scrollback
            ? undefined
            : () => saveScrollback(DEFAULT_DAEMON_SETTINGS.terminal.scrollback)
        }
      >
        <IntInput
          label={TERMINAL_TERMS.scrollback.label}
          max={100000}
          min={1000}
          onChange={saveScrollback}
          value={scrollback}
        />
      </Row>
    </SplitPage>
  );
}

function useShell(id: string) {
  const daemon = useDaemon(id);
  const subscribe = useCallback((listener: () => void) => daemon.onSettingsChange(listener), [daemon]);
  const saved = useSyncExternalStore(subscribe, () => daemon.settings.terminal.shell);
  const { data: defaultCommand = '' } = useQuery({
    queryKey: ['daemons', id, 'default-shell'],
    queryFn: async ({ client }) => (await (await client.query(daemonQuery(id))).terminals.getDefaultShell({})).command,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const savedCommand = saved ?? defaultCommand;
  const [command, setCommand] = useDraft(savedCommand);
  const trimmed = command.trim();
  const shell = trimmed === '' || trimmed === defaultCommand ? null : Shell.safeParse(trimmed).data;
  const save = (value: string | null) =>
    void daemon
      .updateSettings([{ path: ['terminal', 'shell'], value }])
      .catch((error: unknown) => console.error(`settings: save failed on daemon ${id}`, error));

  return {
    command,
    setCommand,
    defaultCommand,
    invalid: shell === undefined,
    commit: () => {
      if (shell === undefined) {
        return;
      }
      if (shell === saved) {
        setCommand(savedCommand);
      } else {
        save(shell);
      }
    },
    restore: () => setCommand(savedCommand),
    reset: saved === null ? undefined : () => save(null),
  };
}
