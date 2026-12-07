import { history, historyKeymap, indentWithTab, standardKeymap } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import type { FrontendSettings } from '@elsewise/frontend-plugin';
import { useEffect, useMemo, useRef } from 'react';
import { LANGUAGE, SETTINGS, THEME, useCompartment, useFontRebuild, useLanguage } from '@/editor/layouts/layout';
import { useThemeExtension } from '@/editor/theme';
import { visualGuides } from '@/editor/visual-guides';

export interface PreviewLayoutProps {
  /**
   * The preview's path, for its language to be found by, e.g. `main.rs`.
   */
  readonly relativePath: string;
  readonly code: string;
  readonly settings: FrontendSettings['editor'];
}

export function PreviewLayout({ relativePath, code, settings }: PreviewLayoutProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);

  const theme = useThemeExtension();
  const { language } = useLanguage(relativePath);
  const support = useMemo<Extension>(() => language?.support ?? [], [language]);
  const { tabSize, indentUnit: indent, lineNumbers: showLineNumbers, lineWrapping, visualGuides: guides } = settings;
  const applied = useMemo<Extension>(
    () => [
      EditorState.tabSize.of(tabSize),
      indentUnit.of(indent),
      showLineNumbers ? lineNumbers() : [],
      lineWrapping ? EditorView.lineWrapping : [],
      visualGuides(guides),
    ],
    [tabSize, indent, showLineNumbers, lineWrapping, guides],
  );

  useCompartment(view, THEME, theme);
  useCompartment(view, SETTINGS, applied);
  useCompartment(view, LANGUAGE, support);
  useFontRebuild(view);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the extensions are only read on build.
  useEffect(() => {
    if (host.current === null) {
      return;
    }

    const editor = new EditorView({
      state: EditorState.create({
        doc: code,
        extensions: [
          THEME.of(theme),
          SETTINGS.of(applied),
          LANGUAGE.of(support),
          history(),
          keymap.of([...standardKeymap, ...historyKeymap, indentWithTab]),
        ],
      }),
      parent: host.current,
    });
    view.current = editor;

    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [code]);

  return <div className="h-full" ref={host} />;
}
