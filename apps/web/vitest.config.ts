import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, type TestProjectInlineConfiguration } from 'vitest/config';

// Separate from `vite.config.ts`, whose plugins build the app and aren't needed to test it.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['src/**/*.test.ts'],
          setupFiles: ['./test/setup.ts'],
          // Vitest empties CSS, even imported `?raw`, unless included here. The themes' tests compare against
          // elsewise.css.
          css: { include: [/elsewise\.css/] },
        },
      },
      // Run one after the other, since together they slow each other past the tests' waits.
      browserProject('browser', ['src/**/*.browser.test.tsx'], { frozenMotion: false, groupOrder: 0 }),
      browserProject('visual', ['test/visual/**/*.test.{ts,tsx}'], { frozenMotion: true, groupOrder: 1 }),
    ],
  },
});

function browserProject(
  name: string,
  include: readonly string[],
  { frozenMotion, groupOrder }: { frozenMotion: boolean; groupOrder: number },
): TestProjectInlineConfiguration {
  return {
    extends: true,
    plugins: [tailwindcss(), viteReact()],
    // Discovered mid-run, a dependency reloads the page to re-optimize, which fails whichever test file was
    // loading at the time. Naming everything the tests import optimizes it all up front instead.
    optimizeDeps: {
      include: [
        'react',
        'react-dom/client',
        'vitest-browser-react',
        'react-dom',
        'react-dom/server',
        '@bufbuild/protobuf',
        '@tanstack/react-query',
        '@tanstack/react-router',
        'dockview-react',
        'dompurify',
        'mobx',
        'motion/react',
        'picomatch',
        '@dnd-kit/abstract',
        '@dnd-kit/collision',
        '@dnd-kit/dom',
        '@dnd-kit/dom/sortable',
        '@dnd-kit/dom/utilities',
        '@dnd-kit/react',
        '@dnd-kit/react/sortable',
        '@codemirror/autocomplete',
        '@codemirror/commands',
        '@codemirror/language',
        '@codemirror/language-data',
        '@codemirror/lint',
        '@codemirror/lsp-client',
        '@codemirror/merge',
        '@codemirror/search',
        '@codemirror/state',
        '@codemirror/view',
        '@lezer/highlight',
        'vscode-languageserver-protocol',
        'w3c-keyname',
        '@xterm/addon-clipboard',
        '@xterm/addon-fit',
        '@xterm/addon-ligatures',
        '@xterm/addon-search',
        '@xterm/addon-unicode11',
        '@xterm/addon-web-links',
        '@xterm/addon-webgl',
        '@xterm/xterm',
        // The languages the tests load, which `language-data` imports on demand.
        '@codemirror/language-data > @codemirror/lang-go',
        '@codemirror/language-data > @codemirror/lang-html',
        '@codemirror/language-data > @codemirror/lang-rust',
        '@base-ui/react/combobox',
        // The components' own dependencies, which the app cannot resolve by name.
        '@elsewise/components > @base-ui/react/*',
        '@elsewise/components > dockview-react',
        '@elsewise/components > motion/react',
        '@elsewise/components > @phosphor-icons/react',
        '@elsewise/components > @pierre/trees',
        '@elsewise/components > @pierre/trees/react',
        '@elsewise/components > class-variance-authority',
        '@elsewise/components > clsx',
        '@elsewise/components > tailwind-merge',
        '@elsewise/core > dependency-graph',
        '@elsewise/core > semver',
        '@elsewise/core > @elsewise/plugin > semver/functions/valid.js',
        '@elsewise/core > @elsewise/plugin > semver/ranges/valid.js',
      ],
    },
    test: {
      name,
      include: [...include],
      sequence: { groupOrder },
      // A worker per core has the files slow each other past the tests' waits and the frames they count.
      maxWorkers: '50%',
      setupFiles: ['./test/setup.ts', './test/browser-setup.ts', ...(frozenMotion ? ['./test/visual-setup.ts'] : [])],
      // Mirrors the components' browser projects; see their `vitest.config.ts` for why each option is what it is.
      browser: {
        enabled: true,
        headless: true,
        provider: playwright({
          launchOptions: {
            args: ['--disable-gpu', '--force-color-profile=srgb', '--disable-lcd-text'],
            ...(frozenMotion ? {} : { ignoreDefaultArgs: ['--hide-scrollbars'] }),
          },
          contextOptions: {
            deviceScaleFactor: 2,
            colorScheme: 'light',
            reducedMotion: frozenMotion ? 'reduce' : 'no-preference',
          },
        }),
        instances: [{ browser: 'chromium' }],
        viewport: { width: 1440, height: 1000 },
        screenshotFailures: false,
        expect: {
          toMatchScreenshot: {
            comparatorName: 'pixelmatch',
            comparatorOptions: { threshold: 0 },
          },
        },
      },
    },
  };
}
