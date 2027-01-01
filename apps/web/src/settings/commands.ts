import {
  type ApplicationCommand,
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_COMMANDS,
  DEFAULT_KEYS,
  DEFAULT_ROUTES,
} from '@elsewise/frontend-plugin';

export const OPEN_SETTINGS: ApplicationCommand = {
  scope: 'application',
  id: DEFAULT_COMMANDS.application.settings.open,
  group: DEFAULT_COMMAND_GROUPS.application.id,
  label: 'Settings',
  defaultKeys: DEFAULT_KEYS.application.settings.open,
  run: ({ router }) => {
    if (!router.state.location.pathname.startsWith('/settings')) {
      void router.navigate({ to: DEFAULT_ROUTES.settings.last });
    }

    return true;
  },
};
