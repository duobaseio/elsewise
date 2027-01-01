import { Button } from '@elsewise/components/components/button';
import { SplitPage } from '@elsewise/components/components/settings';
import { type EditorLanguageSettings, useWatch } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate, redirect, useNavigate } from '@tanstack/react-router';
import { useApplicationManager } from '@/application-manager';
import { EDITOR_TERMS } from '@/routes/settings/local/editor';
import { LanguageRows } from '@/routes/settings/local/editor/-language-rows';
import { Preview } from '@/routes/settings/local/editor/-preview';
import { DEFAULT_PROJECT_PANELS, linkTo } from '@/settings/default-panels';
import { LANGUAGES } from '@/settings/languages';
import { useUpdateUserProjectSettingsSection, useUserProjectSettings } from '@/settings/project-settings';
import { useFrontendSettings } from '@/settings/settings';
import { TargetRow, useTarget } from '../-target-select';

export const Route = createFileRoute('/settings/project/$daemon/$project/editor/$language')({
  // Redirect aliases, e.g. JSX, to the canonical page, e.g. JS.
  beforeLoad: ({ params: { daemon, project, language } }) => {
    const name = LANGUAGES[language]?.name;
    if (name !== undefined && name !== language) {
      throw redirect({
        to: '/settings/project/$daemon/$project/editor/$language',
        params: { daemon, project, language: name },
        replace: true,
      });
    }
  },
  component: ProjectLanguage,
});

export function ProjectLanguage() {
  const { daemon, project, language } = Route.useParams();
  const navigate = useNavigate();

  const id = { daemon, project };
  const editor = useFrontendSettings(undefined, (settings) => settings.editor);

  const user = useUserProjectSettings(id);
  const { languages = {}, tabSize, visualGuides } = user?.editor ?? {};
  const set = useUpdateUserProjectSettingsSection(id, 'editor');
  const overrides = languages[language] ?? {};
  const setOverrides = (next: typeof overrides | undefined) => {
    const { [language]: _, ...rest } = languages;
    set({ languages: next === undefined ? rest : { ...rest, [language]: next } });
  };
  const machine = editor.languages[language] ?? {};
  const values: EditorLanguageSettings = {
    tabSize: overrides.tabSize ?? machine.tabSize ?? tabSize ?? editor.tabSize,
    indentUnit: machine.indentUnit ?? editor.indentUnit,
    lineSeparator: machine.lineSeparator ?? editor.lineSeparator,
    visualGuides: overrides.visualGuides ?? machine.visualGuides ?? visualGuides ?? editor.visualGuides,
  };

  const added = useWatch(useApplicationManager().settings.previews, (previews) => previews[language]);
  const preview =
    added === undefined
      ? LANGUAGES[language]
      : { name: language, label: LANGUAGES[language]?.label ?? language, path: added.path, preview: added.code };

  const { workspace } = useTarget(id);

  if (user !== undefined && !(language in languages)) {
    return <Navigate {...linkTo(DEFAULT_PROJECT_PANELS.editor, { project: id })} replace />;
  }

  return (
    <SplitPage
      preview={<Preview language={preview} settings={{ ...editor, ...values }} />}
      title={preview?.label ?? language}
      scope={<TargetRow project={id} />}
      disabled={workspace !== undefined}
    >
      <LanguageRows
        shown={['tabSize', 'visualGuides']}
        onChange={({ tabSize, visualGuides }) =>
          setOverrides({
            ...overrides,
            ...(tabSize === undefined ? {} : { tabSize }),
            ...(visualGuides === undefined ? {} : { visualGuides }),
          })
        }
        onReset={(key) => {
          const { [key]: _, ...rest }: Partial<EditorLanguageSettings> = overrides;
          setOverrides(rest);
        }}
        overrides={overrides}
        terms={EDITOR_TERMS}
        values={values}
      />

      <div className="flex justify-end gap-2">
        <Button
          disabled={Object.keys(overrides).length === 0}
          onClick={() => setOverrides({})}
          size="sm"
          variant="outline"
        >
          Reset
        </Button>
        <Button
          onClick={() => {
            setOverrides(undefined);
            void navigate({ ...linkTo(DEFAULT_PROJECT_PANELS.editor, { project: id }), replace: true });
          }}
          size="sm"
          variant="destructive"
        >
          Remove language
        </Button>
      </div>
    </SplitPage>
  );
}
