import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@elsewise/components/components/accordion';
import { Button } from '@elsewise/components/components/button';
import { Icon } from '@elsewise/components/components/icon';
import { Input } from '@elsewise/components/components/input';
import { IntInput, Page, Row } from '@elsewise/components/components/settings';
import { Switch } from '@elsewise/components/components/switch';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { cn } from '@elsewise/components/lib/utils';
import {
  type DaemonSettings,
  DEFAULT_DAEMON_SETTINGS,
  DEFAULT_FRONTEND_SETTINGS,
  type FrontendSettings,
  type SettingsSearchTerm,
} from '@elsewise/frontend-plugin';
import { createFileRoute, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-manager';
import { LOCAL_DAEMON_ID, useDaemon } from '@/daemon/daemons-manager';
import { useFrontendSettings } from '@/settings/settings';

export const Route = createFileRoute('/settings/local/advanced/')({ component: Advanced });

/**
 * A section of the frontend's or local daemon's settings, with the whole numbers and switches in it.
 */
type Section = SectionOf<'frontend', FrontendSettings> | SectionOf<'daemon', DaemonSettings>;

type SectionOf<Source extends string, Settings> = {
  [S in keyof Settings]: {
    source: Source;
    key: S;
    label: string;
    settings: readonly (
      | (IntSetting & { key: KeyOf<Settings[S], number> })
      | (SwitchSetting & { key: KeyOf<Settings[S], boolean> })
    )[];
  };
}[keyof Settings];

type Setting = IntSetting | SwitchSetting;

type IntSetting = { type: 'int'; key: string; label: string; keywords: readonly string[]; min: number; max?: number };

type SwitchSetting = { type: 'switch'; key: string; label: string; keywords: readonly string[] };

/**
 * The keys of the values in `Values` that are a `T`.
 */
type KeyOf<Values, T> = { [K in keyof Values]: Values[K] extends T ? K : never }[keyof Values] & string;

const SECTIONS: readonly Section[] = [
  {
    source: 'frontend',
    key: 'editor',
    label: 'Editor',
    settings: [
      {
        type: 'int',
        key: 'lineNumberFontDelta',
        label: 'Line number font delta (px)',
        keywords: ['gutter', 'size', 'smaller', 'larger'],
        min: -4,
        max: 4,
      },
    ],
  },
  {
    source: 'daemon',
    key: 'plugins',
    label: 'Daemon plugins',
    settings: [
      {
        type: 'int',
        key: 'closeTimeout',
        label: 'Close timeout (ms)',
        keywords: ['plugin host', 'shutdown', 'kill', 'quit'],
        min: 1,
      },
      {
        type: 'int',
        key: 'crashLimit',
        label: 'Crash limit',
        keywords: ['plugin host', 'crash', 'restart', 'maximum'],
        min: 1,
      },
      {
        type: 'int',
        key: 'crashWindow',
        label: 'Crash window (ms)',
        keywords: ['plugin host', 'crash', 'restart'],
        min: 1,
      },
      {
        type: 'int',
        key: 'restartDelay',
        label: 'Restart delay (ms)',
        keywords: ['plugin host', 'crash', 'backoff'],
        min: 0,
      },
    ],
  },
  {
    source: 'daemon',
    key: 'fileSystem',
    label: 'File system',
    settings: [
      {
        type: 'int',
        key: 'debounce',
        label: 'Debounce (ms)',
        keywords: ['watcher', 'watch', 'changes', 'delay'],
        min: 0,
      },
      {
        type: 'int',
        key: 'listingLimit',
        label: 'Listing limit',
        keywords: ['directory', 'folder', 'entries', 'maximum'],
        min: 1,
      },
      {
        type: 'int',
        key: 'pollInterval',
        label: 'Poll interval (ms)',
        keywords: ['watcher', 'watch', 'refresh', 'changes'],
        min: 1,
      },
      {
        type: 'int',
        key: 'readLimitBytes',
        label: 'Read limit (bytes)',
        keywords: ['file', 'size', 'large', 'maximum'],
        min: 1,
      },
    ],
  },
  {
    source: 'daemon',
    key: 'git',
    label: 'Git',
    settings: [
      {
        type: 'int',
        key: 'debounce',
        label: 'Debounce (ms)',
        keywords: ['status', 'watch', 'changes', 'delay'],
        min: 0,
      },
      { type: 'int', key: 'logLimit', label: 'Log limit', keywords: ['history', 'commits', 'page', 'maximum'], min: 1 },
      {
        type: 'int',
        key: 'pollInterval',
        label: 'Poll interval (ms)',
        keywords: ['status', 'watch', 'refresh'],
        min: 1,
      },
      {
        type: 'int',
        key: 'readLimitBytes',
        label: 'Read limit (bytes)',
        keywords: ['output', 'size', 'command', 'maximum'],
        min: 1,
      },
    ],
  },
  {
    source: 'daemon',
    key: 'project',
    label: 'Project',
    settings: [
      {
        type: 'int',
        key: 'readLimitBytes',
        label: 'Read limit (bytes)',
        keywords: ['projects', 'output', 'size', 'maximum'],
        min: 1,
      },
    ],
  },
  {
    source: 'daemon',
    key: 'shellEnvironment',
    label: 'Shell environment',
    settings: [
      {
        type: 'int',
        key: 'timeout',
        label: 'Timeout (ms)',
        keywords: ['shell', 'login', 'environment variables', 'path', 'startup'],
        min: 1,
      },
    ],
  },
  {
    source: 'daemon',
    key: 'terminal',
    label: 'Terminal',
    settings: [
      {
        type: 'int',
        key: 'maxQueuedBytes',
        label: 'Max queued output (bytes)',
        keywords: ['shell', 'output', 'queue', 'buffer', 'slow', 'client'],
        min: 0,
      },
      {
        type: 'int',
        key: 'saveDelay',
        label: 'Save delay (ms)',
        keywords: ['shell', 'buffer', 'save', 'restore'],
        min: 0,
      },
    ],
  },
  {
    source: 'frontend',
    key: 'devTools',
    label: 'Dev tools',
    settings: [
      {
        type: 'switch',
        key: 'menu',
        label: 'Floating menu',
        keywords: ['debug', 'developer', 'bug', 'brightness', 'theme', 'density'],
      },
    ],
  },
];

export const ADVANCED_TERMS: Readonly<Record<string, SettingsSearchTerm>> = Object.fromEntries(
  SECTIONS.flatMap((section) =>
    section.settings.map((setting: Setting) => [
      `${section.key}.${setting.key}`,
      { label: fullLabel(section, setting), keywords: setting.keywords },
    ]),
  ),
);

export function Advanced() {
  const local = useDaemon(LOCAL_DAEMON_ID);
  const subscribe = useCallback((listener: () => void) => local.onSettingsChange(listener), [local]);
  const daemon = useSyncExternalStore(subscribe, () => local.settings);
  const frontend = useFrontendSettings(undefined);
  const application = useApplicationManager();

  const [text, setText] = useState('');
  const [collapsed, collapse] = useState<readonly string[]>([]);
  const field = useRef<HTMLInputElement>(null);

  const { highlight } = useSearch({ strict: false });
  const [previous, setPrevious] = useState(highlight);
  if (previous !== highlight) {
    setPrevious(highlight);
    const section = SECTIONS.find(({ key }) => highlight?.startsWith(`${key}.`));
    if (section !== undefined) {
      setText('');
      collapse(collapsed.filter((key) => key !== section.key));
    }
  }

  const query = text.trim().toLowerCase();
  const sections = SECTIONS.flatMap((section) => {
    const settings: readonly Setting[] = section.label.toLowerCase().includes(query)
      ? section.settings
      : section.settings.filter((setting: Setting) => setting.label.toLowerCase().includes(query));
    return settings.length > 0 ? [{ ...section, settings }] : [];
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'f' && (PLATFORM === 'mac' ? event.metaKey : event.ctrlKey)) {
        event.preventDefault();
        field.current?.focus();
        field.current?.select();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const block = results.current;
    const main = block?.closest('main');
    if (!block || !main || query === '') {
      return;
    }
    const top = block.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
    if (main.scrollTop > top) {
      main.scrollTop = top;
    }
  }, [query]);

  return (
    <Page title="Advanced ">
      <div className="flex min-h-[100cqh] flex-col gap-8 [overflow-anchor:none]" ref={results}>
        <div className="sticky top-0 z-10 -mx-2 -mt-2 flex items-center gap-2 bg-background px-2 py-2">
          <div className="relative flex-1">
            <Icon
              className="pointer-events-none absolute inset-y-0 left-2 my-auto size-3.5 text-text-3"
              name="search"
            />
            <Input
              aria-label="Search advanced settings"
              className="pr-7 pl-6.5"
              size="sm"
              onChange={(event) => setText(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && text !== '') {
                  event.preventDefault();
                  setText('');
                }
              }}
              placeholder="Search advanced settings"
              ref={field}
              value={text}
            />
            {text !== '' && (
              <Button
                aria-label="Clear search"
                className="absolute inset-y-0 right-1 my-auto size-5 text-text-3"
                onClick={() => {
                  setText('');
                  field.current?.focus();
                }}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <Icon className="size-3.5" name="close" />
              </Button>
            )}
          </div>
        </div>

        {sections.length === 0 ? (
          <p className="sticky top-[calc(var(--input-height-sm)+16px)] -mt-8 pt-8 text-center text-text-2">
            No settings found
          </p>
        ) : (
          <Accordion
            className="border-t"
            multiple
            onValueChange={(open) =>
              collapse([
                ...collapsed.filter((key) => !sections.some((section) => section.key === key)),
                ...sections.flatMap(({ key }) => (open.includes(key) ? [] : [key])),
              ])
            }
            value={sections.flatMap(({ key }) => (collapsed.includes(key) ? [] : [key]))}
          >
            {sections.map((section) => (
              <AccordionItem key={section.key} value={section.key}>
                <AccordionTrigger
                  render={(props) => (
                    <h2
                      {...props}
                      className={cn(
                        props.className,
                        'sticky top-[calc(var(--input-height-sm)+16px)] z-[5] -mx-2 bg-background px-2',
                      )}
                    />
                  )}
                >
                  {section.label}
                </AccordionTrigger>
                <AccordionContent className="flex flex-col gap-4 pb-6">
                  {section.settings.map((setting) => {
                    const id = `${section.key}.${setting.key}`;
                    const values: Readonly<Record<string, unknown>> =
                      section.source === 'frontend' ? frontend[section.key] : daemon[section.key];
                    const defaults: Readonly<Record<string, unknown>> =
                      section.source === 'frontend'
                        ? DEFAULT_FRONTEND_SETTINGS[section.key]
                        : DEFAULT_DAEMON_SETTINGS[section.key];
                    const value = values[setting.key];
                    const fallback = defaults[setting.key];
                    const save = (value: number | boolean) => {
                      if (section.source === 'frontend') {
                        application.settings.updateFrontend((settings) => ({
                          ...settings,
                          [section.key]: { ...settings[section.key], [setting.key]: value },
                        }));
                        return;
                      }
                      local
                        .updateSettings([{ path: [section.key, setting.key], value }])
                        .catch((error: unknown) => console.error('settings: save failed on daemon local', error));
                    };
                    return (
                      (typeof fallback === 'number' || typeof fallback === 'boolean') && (
                        <Row
                          className="items-center"
                          id={id}
                          key={id}
                          label={setting.label}
                          onReset={value === fallback ? undefined : () => save(fallback)}
                        >
                          {setting.type === 'int' && typeof value === 'number' && (
                            <IntInput
                              label={fullLabel(section, setting)}
                              max={setting.max}
                              min={setting.min}
                              onChange={save}
                              value={value}
                            />
                          )}
                          {setting.type === 'switch' && typeof value === 'boolean' && (
                            <Switch aria-label={fullLabel(section, setting)} checked={value} onCheckedChange={save} />
                          )}
                        </Row>
                      )
                    );
                  })}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </div>
    </Page>
  );
}

function fullLabel(section: { label: string }, setting: Setting): string {
  return `${section.label} ${setting.label.charAt(0).toLowerCase()}${setting.label.slice(1)}`;
}
