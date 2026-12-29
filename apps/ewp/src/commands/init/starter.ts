import fs from 'node:fs';
import path from 'node:path';

const PRODUCTION = typeof ELSEWISE_PRODUCTION !== 'undefined' && ELSEWISE_PRODUCTION;

/**
 * The starter's folder.
 */
export const STARTER = path.join(import.meta.dirname, PRODUCTION ? 'starter' : '../../../../../plugins/starter');

const LEFT_OUT = ['AGENTS.md', 'README.md', 'dist', 'node_modules', 'pnpm-lock.yaml'];

/**
 * Copies the files of the starter in `from` that a new plugin takes to `to`.
 */
export function copyStarter(from: string, to: string): void {
  const entries = fs.globSync('**/*', {
    cwd: from,
    withFileTypes: true,
    exclude: ({ name }) => LEFT_OUT.includes(name),
  });
  for (const { parentPath, name } of entries.filter((entry) => entry.isFile())) {
    const source = path.join(parentPath, name);
    const file = path.join(to, path.relative(from, source));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, fs.readFileSync(source));
  }
}

declare const ELSEWISE_PRODUCTION: boolean | undefined;
