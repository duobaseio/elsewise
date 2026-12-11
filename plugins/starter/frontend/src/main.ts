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
            (async () => {
              const daemon = await app.daemons.get('local');
              const stream = daemon.open(scope, 'greet');
              await stream.send(new TextEncoder().encode('frontend part'));
              stream.close();

              for await (const response of stream.responses) {
                console.log(new TextDecoder().decode(response));
              }
            })().catch((error: unknown) => console.error(`[${id}] Failed to greet the daemon part`, error));
            return true;
          },
        },
      ]);
    },
  };
}
