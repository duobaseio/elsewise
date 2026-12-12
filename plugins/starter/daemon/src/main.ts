import type { Plugin, PluginInfo } from '@elsewise/daemon-plugin';

export default function ({ id }: PluginInfo): Plugin {
  return {
    onEnable(scope, daemon) {
      console.error(`[${id}] Hello from the starter plugin`);
      scope.add(() => console.error(`[${id}] Goodbye`));

      daemon.handle(scope, 'greet', async (stream) => {
        for await (const request of stream.requests) {
          const name = new TextDecoder().decode(request);
          await stream.send(new TextEncoder().encode(`Hello ${name}, from the daemon part`));
        }
      });
    },
  };
}
