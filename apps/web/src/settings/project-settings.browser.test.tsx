import { DEFAULT_FRONTEND_SETTINGS, type UserProjectSettings } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import { useUpdateUserProjectSettingsSection } from '@/settings/project-settings';

const FORUI = { daemon: 'local', project: 'forui' };

describe('useUpdateUserProjectSettingsSection', () => {
  test('saves change made before load', async () => {
    onTestFinished(() => {
      window.bridge = undefined;
    });
    const loaded = Promise.withResolvers<UserProjectSettings>();
    const save = vi.fn(async () => {});
    window.bridge = {
      settings: {
        load: async () => DEFAULT_FRONTEND_SETTINGS,
        save: async () => {},
        loadUserProject: () => loaded.promise,
        saveUserProject: save,
        deleteUserProject: async () => {},
        loadPluginSettings: async () => ({}),
        savePluginSettings: async () => {},
        loadPluginUserProjectSettings: async () => ({}),
        savePluginUserProjectSettings: async () => {},
        loadUserThemes: async () => [],
        saveUserTheme: async () => {},
        deleteUserTheme: async () => {},
        loadUserKeymaps: async () => [],
        saveUserKeymap: async () => {},
        deleteUserKeymap: async () => {},
        onChange: () => {},
      },
    };
    const client = new QueryClient();
    const { result } = await renderHook(() => useUpdateUserProjectSettingsSection(FORUI, 'editor'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    result.current({ tabSize: 2 });
    loaded.resolve({ editor: { visualGuides: [100] } });

    await expect.poll(() => save.mock.calls.length).toBe(1);
    expect(save).toHaveBeenCalledWith(FORUI, { editor: { visualGuides: [100], tabSize: 2 } });
  });
});
