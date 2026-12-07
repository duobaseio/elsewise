import { SplitPage } from '@elsewise/components/components/settings';
import type { SettingsSearchTerm } from '@elsewise/frontend-plugin';
import { createFileRoute } from '@tanstack/react-router';
import { EDITOR_TERMS } from '@/routes/settings/local/editor';
import { LanguageRows } from '@/routes/settings/local/editor/-language-rows';
import { Preview } from '@/routes/settings/local/editor/-preview';
import { LANGUAGES } from '@/settings/languages';
import { useUpdateUserProjectSettingsSection, useUserProjectSettings } from '@/settings/project-settings';
import { useFrontendSettings } from '@/settings/settings';
import { TargetRow, useTarget } from '../-target-select';

export const Route = createFileRoute('/settings/project/$daemon/$project/editor/')({ component: ProjectEditor });

export const PROJECT_EDITOR_TERMS = {
  tabSize: EDITOR_TERMS.tabSize,
  visualGuides: EDITOR_TERMS.visualGuides,
} as const satisfies Record<string, SettingsSearchTerm>;

export function ProjectEditor() {
  const id = Route.useParams();
  const { workspace } = useTarget(id);
  const editor = useFrontendSettings(undefined, (settings) => settings.editor);
  const { languages: _, ...overrides } = useUserProjectSettings(id)?.editor ?? {};
  const set = useUpdateUserProjectSettingsSection(id, 'editor');
  const values = {
    ...editor,
    tabSize: overrides.tabSize ?? editor.tabSize,
    visualGuides: overrides.visualGuides ?? editor.visualGuides,
  };

  return (
    <SplitPage
      preview={<Preview language={LANGUAGES.Rust} settings={values} />}
      title="Editor"
      scope={<TargetRow project={id} />}
      disabled={workspace !== undefined}
    >
      <LanguageRows
        shown={['tabSize', 'visualGuides']}
        onChange={set}
        onReset={(key) => set({ [key]: undefined })}
        overrides={overrides}
        terms={EDITOR_TERMS}
        values={values}
      />
    </SplitPage>
  );
}
