import type { Plugin, PluginInfo } from '@elsewise/daemon-plugin';

export default function ({ id }: PluginInfo): Plugin {
  return {
    onEnable(scope) {
      console.error(`[${id}] Hello from the starter plugin`);
      scope.add(() => console.error(`[${id}] Goodbye`));
    },
  };
}
