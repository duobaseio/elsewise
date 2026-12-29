import fs from 'node:fs';
import path from 'node:path';
import type { PluginId } from '@elsewise/plugin';
import daemonPlugin from '../../../../../packages/daemon-plugin/package.json' with { type: 'json' };
import frontendPlugin from '../../../../../packages/frontend-plugin/package.json' with { type: 'json' };
import plugin from '../../../../../packages/plugin/package.json' with { type: 'json' };
import { CliError } from '../../error';
import { copyStarter, STARTER } from './starter';

export const DOCS = 'https://github.com/duobaseio/elsewise/tree/main/plugins/starter';

/**
 * Creates the plugin `id` from the starter in the given folder.
 */
export function init(id: PluginId, daemon: boolean, folder = nameOf(id)): string {
  requireEmpty(folder);
  copyStarter(STARTER, folder);

  const name = nameOf(id);
  const title = titleOf(id);
  editJson(path.join(folder, 'manifest.json'), (json) => {
    json.id = id;
    json.name = title;
  });
  editJson(path.join(folder, 'package.json'), (json) => {
    json.name = name;
    json.devDependencies['@elsewise/plugin'] = `^${plugin.version}`;
    json.description = 'An Elsewise plugin';
    json.topics = [];
  });
  editJson(path.join(folder, 'frontend', 'package.json'), (json) => {
    json.name = `${name}-frontend`;
    json.peerDependencies['@elsewise/frontend-plugin'] = `^${frontendPlugin.version}`;
    json.devDependencies['@elsewise/frontend-plugin'] = `^${frontendPlugin.version}`;
  });
  editJson(path.join(folder, 'daemon', 'package.json'), (json) => {
    json.name = `${name}-daemon`;
    json.devDependencies['@elsewise/daemon-plugin'] = `^${daemonPlugin.version}`;
  });
  fs.writeFileSync(path.join(folder, '.gitignore'), 'node_modules/\ndist/\n');
  fs.writeFileSync(path.join(folder, 'README.md'), readme(title));
  if (!daemon) {
    dropDaemon(folder);
  }
  return folder;
}

function requireEmpty(folder: string): void {
  if (!fs.existsSync(folder)) {
    return;
  }
  if (!fs.statSync(folder).isDirectory() || fs.readdirSync(folder).some((name) => name !== '.git')) {
    throw new CliError(`${folder} already exists and is not an empty folder.`);
  }
}

function nameOf(id: PluginId): string {
  return id.slice(id.indexOf('/') + 1);
}

function titleOf(id: PluginId): string {
  return nameOf(id)
    .split('-')
    .filter((word) => word !== '')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .slice(0, 50)
    .trimEnd();
}

function dropDaemon(folder: string): void {
  fs.rmSync(path.join(folder, 'daemon'), { recursive: true });
  editJson(path.join(folder, 'manifest.json'), (json) => {
    delete json.daemon;
  });
  fs.writeFileSync(path.join(folder, 'pnpm-workspace.yaml'), 'packages:\n  - frontend\n');
  fs.writeFileSync(path.join(folder, 'frontend', 'src', 'main.ts'), FRONTEND_ONLY);
}

function editJson(file: string, change: (json: ReturnType<typeof JSON.parse>) => void): void {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  change(json);
  fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
}

function readme(title: string): string {
  return `# ${title}

An [Elsewise](https://github.com/duobaseio/elsewise) plugin.

## Development

\`\`\`bash
pnpm install
pnpm build
\`\`\`

See the [starter's README](${DOCS}) for the manifest, the parts of a plugin, and how to pack and publish it.
`;
}

const FRONTEND_ONLY = `import { DEFAULT_COMMAND_GROUPS, type Plugin, type PluginInfo } from '@elsewise/frontend-plugin';

export default function ({ id }: PluginInfo): Plugin {
  return {
    onEnable(scope, app) {
      app.commands.add(scope, [
        {
          scope: 'application',
          id: \`\${id}/greet\`,
          group: DEFAULT_COMMAND_GROUPS.application.id,
          label: 'Greet',
          run() {
            console.log(\`[\${id}] Hello\`);
            return true;
          },
        },
      ]);
    },
  };
}
`;
