import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
} from '@elsewise/components/components/combobox';
import type { FileIconThemeId, SystemIconThemeId, ThemeId } from '@elsewise/frontend-plugin';
import { isEqual } from '@elsewise/otherwise';
import { Fragment, useMemo } from 'react';
import { useWatch } from '@/hooks';
import { usePluginStore } from '@/plugins/plugin-store';

type Group<T> = { label: string | null; value: string; items: readonly Item<T>[] };

type Item<T> = { key: string; label: string; value: T | null };

const INHERITED: Group<never> = {
  label: null,
  value: 'inherited',
  items: [{ key: 'inherited', label: 'Same as interface', value: null }],
};

export interface ThemeSelectProps<T extends ThemeId | FileIconThemeId | SystemIconThemeId> {
  label: string;
  themes: ReadonlyMap<T, { readonly name: string }>;
  inheritable?: false;
  theme: T;
  onChange: (theme: T) => void;
  className?: string;
}

export interface InheritableThemeSelectProps<T extends ThemeId | FileIconThemeId | SystemIconThemeId> {
  label: string;
  themes: ReadonlyMap<T, { readonly name: string }>;
  inheritable: true;
  theme: T | null;
  onChange: (theme: T | null) => void;
  className?: string;
}

/**
 * A searchable select of `themes`, grouped by where they come from.
 *
 * An inheritable select also offers to follow the interface's theme, which is `null`.
 */
export function ThemeSelect<T extends ThemeId | FileIconThemeId | SystemIconThemeId>(
  props: ThemeSelectProps<T> | InheritableThemeSelectProps<T>,
) {
  const { label, themes, theme, className } = props;
  const inheritable = props.inheritable ?? false;
  const plugins = useWatch(usePluginStore().plugins);
  const groups = useMemo<readonly Group<T>[]>(() => {
    const groups = new Map<string, { label: string | null; value: string; items: Item<T>[] }>();
    for (const [id, { name }] of themes) {
      const key = id.source === 'plugin' ? `plugin/${id.plugin}` : id.source;
      let group = groups.get(key);
      if (group === undefined) {
        let label: string | null = null;
        if (id.source === 'plugin') {
          const plugin = plugins.find((other) => other.id === id.plugin);
          label = plugin !== undefined && plugin.status !== 'invalid' ? plugin.manifest.name : id.plugin;
        }
        group = { label, value: key, items: [] };
        groups.set(key, group);
      }
      group.items.push({ key: `${key}/${id.id}`, label: name, value: id });
    }
    return inheritable ? [INHERITED, ...groups.values()] : [...groups.values()];
  }, [themes, plugins, inheritable]);
  const selected = useMemo(() => {
    const items = groups.flatMap((group) => group.items);
    return (
      items.find((item) => isEqual(item.value, theme)) ??
      items.find(({ value }) =>
        inheritable ? value === null : value?.source === 'elsewise' && value.id === 'elsewise',
      ) ??
      null
    );
  }, [groups, theme, inheritable]);

  return (
    <Combobox
      autoHighlight
      isItemEqualToValue={(item: Item<T>, value: Item<T>) => isEqual(item.value, value.value)}
      items={groups}
      onValueChange={(item: Item<T> | null) => {
        if (item === null) {
          return;
        }
        if (props.inheritable) {
          props.onChange(item.value);
        } else if (item.value !== null) {
          props.onChange(item.value);
        }
      }}
      value={selected}
    >
      <ComboboxTrigger aria-label={label} autoWidth className={className} size="sm">
        <ComboboxValue />
      </ComboboxTrigger>
      {/* Theme names come from plugins and users, so the popup grows to fit the longest instead of the trigger. */}
      <ComboboxContent align="end" className="w-auto max-w-(--available-width) min-w-(--anchor-width)">
        <ComboboxInput placeholder="Search themes" />
        <ComboboxEmpty>No themes found</ComboboxEmpty>
        <ComboboxList>
          {(group: Group<T>, index: number) => (
            <Fragment key={group.value}>
              {index > 0 && <ComboboxSeparator />}
              <ComboboxGroup items={group.items}>
                {group.label !== null && <ComboboxLabel>{group.label}</ComboboxLabel>}
                <ComboboxCollection>
                  {(item: Item<T>) => (
                    <ComboboxItem key={item.key} value={item}>
                      {item.label}
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            </Fragment>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
