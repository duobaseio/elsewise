import * as z from 'zod';
import { type DeepReadonly, defined } from './plugin';

export type ProjectSettings = DeepReadonly<z.infer<typeof ProjectSettings>>;

/**
 * A project's settings in its `.elsewise` folder, which is committed to the repository.
 *
 * They take precedence over the equivalent frontend and daemon settings.
 */
export const ProjectSettings = z
  .object({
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
  .transform(defined);
