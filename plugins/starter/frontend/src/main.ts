import { DEFAULT_COMMAND_GROUPS, type Plugin, type PluginInfo } from '@elsewise/frontend-plugin';

export default function ({ id }: PluginInfo): Plugin {
  return {
    onEnable(scope, app) {
      app.commands.add(scope, [
        {
          scope: 'application',
          id: `${id}/greet`,
          group: DEFAULT_COMMAND_GROUPS.application.id,
          label: 'Greet',
          run() {
            void greet();
            return true;
          },
        },
      ]);

      async function greet(): Promise<void> {
        try {
          const daemon = await app.daemons.get('local');
          const greeting = await daemon.call(scope, 'greet', new TextEncoder().encode('frontend part'));
          console.log(new TextDecoder().decode(greeting));
        } catch (error) {
          console.error(`[${id}] The daemon part sent no greeting`, error);
        }
      }
    },
  };
}
