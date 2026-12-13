import type { Plugin, PluginInfo } from '@elsewise/daemon-plugin';

export default function ({ id }: PluginInfo): Plugin {
  return {
    onEnable(scope, daemon) {
      console.error(`[${id}] Hello from the starter plugin`);
      scope.add(() => console.error(`[${id}] Goodbye`));

      daemon.handleCall(scope, 'greet', (payload) => {
        const name = new TextDecoder().decode(payload);
        return new TextEncoder().encode(`Hello ${name}, from the starter plugin's daemon part`);
      });
    },
  };
}
