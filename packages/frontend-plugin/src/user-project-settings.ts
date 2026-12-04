import { type DeepReadonly, defined, Shell } from '@elsewise/plugin';
import * as z from 'zod';
import { EditorLanguageSettings } from './frontend-settings';

export type UserProjectSettings = DeepReadonly<z.infer<typeof UserProjectSettings>>;

/**
 * A project's settings stored outside the project's `.elsewise` folder and is not committed to the repository.
 *
 * They take precedence over the equivalent frontend, daemon or project settings.
 */
export const UserProjectSettings = z
  .object({
    editor: z
      .object({
        tabSize: EditorLanguageSettings.shape.tabSize.optional().catch(undefined),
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
    terminal: z
      .object({
        /**
         * The terminal's environment variables.
         */
        environment: z
          .record(z.string().regex(/^[^=]+$/), z.string())
          .optional()
          .catch(undefined),
        /**
         * The command line of the shell a terminal runs, or `null` for the default shell.
         */
        shell: Shell.nullable().optional().catch(undefined),
      })
      .transform(defined)
      .optional()
      .catch(undefined),
  })
  .transform(defined);
