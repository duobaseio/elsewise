import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { Button } from '@elsewise/components/components/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
} from '@elsewise/components/components/combobox';
import { Icon } from '@elsewise/components/components/icon';
import { Input } from '@elsewise/components/components/input';
import { PLATFORM } from '@elsewise/components/lib/platform';
import { useNavigate } from '@tanstack/react-router';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { linkTo } from '@/settings/default-panels';
import { LANGUAGES } from '@/settings/languages';
import { useUserProjectSettings } from '@/settings/project-settings';
import { type SettingsSearchHit, search } from '@/settings/search';
import { useFrontendSettings } from '@/settings/settings';
import { useSettingsScope } from './scope-select';

export function Search() {
  const navigate = useNavigate();
  const { daemon, project, panels } = useSettingsScope();

  const local = useFrontendSettings(undefined, (settings) => Object.keys(settings.editor.languages));
  const user = useUserProjectSettings(project);
  const languages = useMemo(
    () => (project === undefined ? local : Object.keys(user?.editor?.languages ?? {})),
    [project, local, user],
  );

  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const debounced = useDebounced(query, 150);
  const hits = useMemo(() => search(debounced, panels, languages), [debounced, panels, languages]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A page with its own search, like Keymap, handles Mod-f first.
      if (event.defaultPrevented) {
        return;
      }

      if (event.key === 'f' && (PLATFORM === 'mac' ? event.metaKey : event.ctrlKey)) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <Combobox
      autoHighlight
      filter={null}
      inputValue={query}
      items={hits}
      itemToStringLabel={() => ''}
      onInputValueChange={(value) => {
        setQuery(value);
        setOpen(value.trim() !== '');
      }}
      onOpenChange={setOpen}
      onValueChange={(hit: SettingsSearchHit | null) => {
        if (hit === null) {
          return;
        }
        setQuery('');
        setOpen(false);
        void navigate({
          ...linkTo(hit.panel, { language: hit.language, daemon, project }),
          replace: true,
          search: { highlight: hit.id },
        });
      }}
      open={open && debounced.trim() !== ''}
      value={null}
    >
      <div className="relative px-2 pt-2 pb-2">
        <Icon className="pointer-events-none absolute top-2 left-4 h-7 w-3.5 text-text-3" name="search" />
        <ComboboxPrimitive.Input
          placeholder="Search"
          ref={input}
          render={<Input className="h-7 rounded-[min(var(--radius-md),10px)] bg-background pr-7 pl-6.5 text-sm" />}
        />
        {query !== '' && (
          <Button
            aria-label="Clear search"
            className="absolute top-3 right-3 size-5 text-text-3"
            onClick={() => {
              setQuery('');
              setOpen(false);
            }}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <Icon className="size-3.5" name="close" />
          </Button>
        )}
      </div>
      <ComboboxContent align="start">
        <ComboboxEmpty>No settings found</ComboboxEmpty>
        <ComboboxList>
          {(hit: SettingsSearchHit) => (
            <ComboboxItem
              className="pt-1.25 pr-1.5"
              key={`${hit.panel.id}.${hit.language ?? ''}.${hit.id}`}
              value={hit}
            >
              <div className="flex flex-col leading-tight">
                <span>{hit.term.label}</span>
                <span className="flex items-center gap-0.5 text-text-2 text-xs leading-tight">
                  {panels
                    .filter((panel) => panel.id === hit.panel.in)
                    .map((panel) => (
                      <Fragment key={panel.id}>
                        {panel.label}
                        <Icon className="size-2.5" name="submenu" />
                      </Fragment>
                    ))}
                  {hit.panel.label}
                  {hit.language !== undefined && (
                    <>
                      <Icon className="size-2.5" name="submenu" />
                      {LANGUAGES[hit.language]?.label ?? hit.language}
                    </>
                  )}
                </span>
              </div>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
