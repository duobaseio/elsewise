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
        frontend: async () => DEFAULT_FRONTEND_SETTINGS,
        setFrontend: async () => {},
        userProject: () => loaded.promise,
        setUserProject: save,
        deleteUserProject: async () => {},
        pluginFrontend: async () => ({}),
        setPluginFrontend: async () => {},
        pluginUserProject: async () => ({}),
        setPluginUserProject: async () => {},
        userThemes: async () => [],
        setUserTheme: async () => {},
        deleteUserTheme: async () => {},
        userKeymaps: async () => [],
        setUserKeymap: async () => {},
        deleteUserKeymap: async () => {},
        userSystemIconThemes: async () => [],
        userFileIconThemes: async () => [],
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
