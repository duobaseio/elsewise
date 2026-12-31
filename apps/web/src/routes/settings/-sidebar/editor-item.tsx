import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@elsewise/components/components/combobox';
import { Icon } from '@elsewise/components/components/icon';
import { SidebarMenuSubButton, SidebarMenuSubItem } from '@elsewise/components/components/sidebar';
import type { ProjectId, SettingsPanel } from '@elsewise/frontend-plugin';
import { useNavigate } from '@tanstack/react-router';
import { useApplicationManager } from '@/application-context';
import { useWatch } from '@/hooks';
import { linkTo } from '@/settings/default-panels';
import { LANGUAGES } from '@/settings/languages';
import { useUpdateUserProjectSettingsSection, useUserProjectSettings } from '@/settings/project-settings';
import { useFrontendSettings, useUpdateFrontendSettings } from '@/settings/settings';
import { Item } from './item';

export function EditorItem({ panel }: { panel: SettingsPanel }) {
  const languages = useFrontendSettings(undefined, (settings) => Object.keys(settings.editor.languages));
  const update = useUpdateFrontendSettings();
  const navigate = useNavigate();

  return (
    <Item
      label={panel.label}
      link={linkTo(panel)}
      action={
        <AddLanguage
          languages={languages}
          onAdd={(language) => {
            update((settings) => ({
              ...settings,
              editor: {
                ...settings.editor,
                languages: { ...settings.editor.languages, [language]: {} },
              },
            }));
            void navigate({ ...linkTo(panel, { language }), replace: true });
          }}
        />
      }
      entries={languages
        .map((language) => ({
          key: language,
          label: LANGUAGES[language]?.label ?? language,
          link: linkTo(panel, { language }),
        }))
        .sort((a, b) => a.label.localeCompare(b.label))}
    />
  );
}

export function ProjectEditorItem({ panel, project }: { panel: SettingsPanel; project: ProjectId }) {
  const languages = useUserProjectSettings(project)?.editor?.languages ?? {};
  const set = useUpdateUserProjectSettingsSection(project, 'editor');
  const navigate = useNavigate();

  return (
    <Item
      label={panel.label}
      link={linkTo(panel, { project })}
      action={
        <AddLanguage
          languages={Object.keys(languages)}
          onAdd={(language) => {
            set({ languages: { ...languages, [language]: {} } });
            void navigate({ ...linkTo(panel, { language, project }), replace: true });
          }}
        />
      }
      entries={Object.keys(languages)
        .map((language) => ({
          key: language,
          label: LANGUAGES[language]?.label ?? language,
          link: linkTo(panel, { language, project }),
        }))
        .sort((a, b) => a.label.localeCompare(b.label))}
    />
  );
}

function AddLanguage({ languages, onAdd }: { languages: readonly string[]; onAdd: (language: string) => void }) {
  const known = useWatch(useApplicationManager().editor.languages.languages);
  // Some languages, e.g. JS & JSX, share the same settings page.
  const remaining = [...new Set(known.map((language) => LANGUAGES[language.name]?.name ?? language.name))]
    .filter((name) => !languages.includes(name))
    .sort((a, b) => a.localeCompare(b));

  return (
    <SidebarMenuSubItem>
      <Combobox
        items={remaining}
        onValueChange={(language: string | null) => {
          if (language === null) {
            return;
          }
          onAdd(language);
        }}
        value={null}
      >
        <ComboboxPrimitive.Trigger
          aria-label="Add language"
          // The arrows move between the sidebar's rows rather than open the list.
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventBaseUIHandler();
            }
          }}
          render={
            <SidebarMenuSubButton
              className="w-full cursor-default text-text-2 [&>svg]:size-2.75"
              render={<button type="button" />}
            />
          }
        >
          <Icon name="add" />
          <span>Add language</span>
        </ComboboxPrimitive.Trigger>
        <ComboboxContent align="start" className="w-64">
          <ComboboxInput placeholder="Search languages" />
          <ComboboxEmpty>No languages found</ComboboxEmpty>
          <ComboboxList>
            <ComboboxCollection>
              {(name: string) => (
                <ComboboxItem key={name} value={name}>
                  {LANGUAGES[name]?.label ?? name}
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </SidebarMenuSubItem>
  );
}
