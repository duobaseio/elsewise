import * as z from 'zod';
import { CliError } from './error';

const Schema = z.object({
  apiUrl: z
    .url({ protocol: /^https?$/, error: 'Must be an http or https URL.' })
    .default('https://api.elsewise.dev')
    .transform((value) => new URL(value).origin),
  token: z.string().optional(),
});

/**
 * The environment variables the command line reads, each named after its key (e.g. `apiUrl` is `ELSEWISE_API_URL`).
 */
export type Env = Readonly<z.infer<typeof Schema>>;

/**
 * Validates the environment variables and returns them.
 *
 * @throws {CliError} Stating every bad variable.
 */
export function env(variables: NodeJS.ProcessEnv = process.env): Env {
  const result = Schema.safeParse({
    apiUrl: variables.ELSEWISE_API_URL || undefined,
    token: variables.ELSEWISE_TOKEN || undefined,
  });
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  ${variableOf(issue.path)}: ${issue.message}`);
    throw new CliError(`Invalid environment:\n${problems.join('\n')}\nSee .env.example.`);
  }
  return result.data;
}

function variableOf(path: PropertyKey[]): string {
  const name = path.join('_').replace(/[A-Z]/g, (letter) => `_${letter}`);
  return `ELSEWISE_${name.toUpperCase()}`;
}
