import { Button } from '@elsewise/components/components/button';
import { SplitPage } from '@elsewise/components/components/settings';
import { DEFAULT_ROUTES, type EditorLanguageSettings } from '@elsewise/frontend-plugin';
import { createFileRoute, Navigate, redirect, useNavigate } from '@tanstack/react-router';
import { useApplicationManager } from '@/application-manager';
import { LANGUAGES } from '@/settings/languages';
import { useFrontendSettings } from '@/settings/settings';
import { useSettingsManager } from '@/settings/settings-manager';
import { LanguageRows } from './-language-rows';
import { Preview } from './-preview';
import { EDITOR_TERMS } from './index';

export const Route = createFileRoute('/settings/local/editor/$language')({
  // Redirect aliases, e.g. JSX, to the canonical page, e.g. JS.
  beforeLoad: ({ params: { language } }) => {
    const name = LANGUAGES[language]?.name;
    if (name !== undefined && name !== language) {
      throw redirect({ to: '/settings/local/editor/$language', params: { language: name }, replace: true });
    }
  },
  component: LanguageRoute,
});

function LanguageRoute() {
  const { language } = Route.useParams();
  const added = useFrontendSettings(undefined, (settings) => language in settings.editor.languages);
  return added ? <Language language={language} /> : <Navigate replace to={DEFAULT_ROUTES.settings.editor} />;
}

export function Language({ language }: { language: string }) {
  const editor = useFrontendSettings(undefined, (settings) => settings.editor);
  const application = useApplicationManager();
  const navigate = useNavigate();

  const overrides = editor.languages[language] ?? {};
  const values: EditorLanguageSettings = {
    tabSize: overrides.tabSize ?? editor.tabSize,
    indentUnit: overrides.indentUnit ?? editor.indentUnit,
    lineSeparator: overrides.lineSeparator ?? editor.lineSeparator,
    visualGuides: overrides.visualGuides ?? editor.visualGuides,
  };

  const setOverrides = (next: Partial<EditorLanguageSettings> | undefined) => {
    application.settings.updateFrontend((settings) => {
      const { [language]: _, ...rest } = settings.editor.languages;
      return {
        ...settings,
        editor: {
          ...settings.editor,
          languages: next === undefined ? rest : { ...rest, [language]: next },
        },
      };
    });
  };

  const untouched = Object.keys(overrides).length === 0;

  const added = useSettingsManager((settings) => settings.previews[language]);
  const preview =
    added === undefined
      ? LANGUAGES[language]
      : { name: language, label: LANGUAGES[language]?.label ?? language, path: added.path, preview: added.code };

  return (
    <SplitPage
      preview={<Preview language={preview} settings={{ ...editor, ...values }} />}
      title={preview?.label ?? language}
    >
      <LanguageRows
        onChange={(patch) => setOverrides({ ...overrides, ...patch })}
        onReset={(key) => {
          const { [key]: _, ...rest } = overrides;
          setOverrides(rest);
        }}
        overrides={overrides}
        terms={EDITOR_TERMS}
        values={values}
      />

      <div className="flex justify-end gap-2">
        <Button disabled={untouched} onClick={() => setOverrides({})} size="sm" variant="outline">
          Reset
        </Button>
        <Button
          onClick={() => {
            setOverrides(undefined);
            void navigate({ to: DEFAULT_ROUTES.settings.editor, replace: true });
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
