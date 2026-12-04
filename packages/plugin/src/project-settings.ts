import * as z from 'zod';
import { type DeepReadonly, defined } from './plugin';

export type ProjectSettings = DeepReadonly<z.infer<typeof ProjectSettings>>;
export type EditorLanguageSettings = DeepReadonly<z.infer<typeof EditorLanguageSettings>>;
export type LineSeparator = z.infer<typeof LineSeparator>;

/**
 * A project's settings in its `.elsewise` folder, which is committed to the repository.
 *
 * They take precedence over the equivalent frontend and daemon settings.
 */
export const ProjectSettings = z.lazy(() =>
  z
    .object({
      editor: z
        .object({
          tabSize: EditorLanguageSettings.shape.tabSize.optional().catch(undefined),
          indentUnit: EditorLanguageSettings.shape.indentUnit.optional().catch(undefined),
          lineSeparator: EditorLanguageSettings.shape.lineSeparator.optional().catch(undefined),
          visualGuides: EditorLanguageSettings.shape.visualGuides.optional().catch(undefined),
          /**
           * Overrides by language, keyed by CodeMirror's name for it, e.g. `TypeScript`.
           */
          languages: z
            .record(
              z.string(),
              z
                .object({
                  tabSize: EditorLanguageSettings.shape.tabSize.optional().catch(undefined),
                  indentUnit: EditorLanguageSettings.shape.indentUnit.optional().catch(undefined),
                  lineSeparator: EditorLanguageSettings.shape.lineSeparator.optional().catch(undefined),
                  visualGuides: EditorLanguageSettings.shape.visualGuides.optional().catch(undefined),
                })
                .transform(defined)
                .catch({}),
            )
            .optional()
            .catch(undefined),
        })
        .transform(defined)
        .optional()
        .catch(undefined),
      fileTree: z
        .object({
          /**
           * The globs of the entries the file tree hides, matched against their paths relative to the workspace.
           */
          hidden: z
            .array(z.string().min(1))
            .transform((globs) => [...new Set(globs)])
            .optional()
            .catch(undefined),
        })
        .transform(defined)
        .optional()
        .catch(undefined),
      workspace: z
        .object({
          /**
           * The default branch prefix for new workspaces.
           */
          defaultBranchPrefix: z.string().optional().catch(undefined),
        })
        .transform(defined)
        .optional()
        .catch(undefined),
      fileSystem: z
        .object({
          /**
           * The gitignore-style patterns of the files and folders excluded from indexing.
           */
          exclusions: z.array(z.string().min(1)).optional().catch(undefined),
        })
        .transform(defined)
        .optional()
        .catch(undefined),
    })
    .transform(defined),
);

export const EditorLanguageSettings = z.object({
  tabSize: z.int().min(1),
  /**
   * The whitespace inserted per indent level, e.g. two spaces or `\t`.
   */
  indentUnit: z.string().regex(/^(?: +|\t)$/),
  /**
   * The line separator for saved files, or `null` to keep each file's own.
   */
  lineSeparator: z.lazy(() => LineSeparator).nullable(),
  /**
   * The columns to draw a vertical guide at, e.g. `[80, 120]`.
   */
  visualGuides: z.array(z.int().min(1).max(500)),
});

export const LineSeparator = z.enum(['\n', '\r\n']);
