import { defineConfig, defineProject } from 'vitest/config';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        '.storybook/',
        'src/stories/',
        '**/*.stories.{ts,tsx}',
        '**/*.config.{ts,js,mjs}',
        '**/tests/**',
        '**/playwright.config.ts',
      ],
    },
    projects: [
      defineProject({
        plugins: [
          storybookTest({
            configDir: path.join(dirname, '.storybook'),
            storybookScript: 'pnpm storybook --ci',
          }),
        ],
        // Found late on a cold cache, these reload Vite mid-run and fail the first story file importing them.
        optimizeDeps: { include: ['react-map-gl/maplibre', '@storybook/addon-a11y/preview'] },
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            // MapLibre needs WebGL2, which headless Chromium has only through software rendering
            provider: playwright({
              launchOptions: { args: ['--enable-unsafe-swiftshader'] },
            }),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
          setupFiles: ['./.storybook/vitest.setup.ts'],
        },
      }),
      defineProject({
        resolve: {
          alias: {
            '@': path.join(dirname, 'src'),
          },
        },
        test: {
          name: 'unit',
          environment: 'node',
          // Loading the storybook project sets NODE_ENV=development for the
          // whole run, which turns off the test-only guards (e.g. sendEmail).
          env: { NODE_ENV: 'test' },
          include: [
            'src/**/__tests__/**/*.test.ts',
            'prisma/**/__tests__/**/*.test.ts',
          ],
          exclude: ['**/node_modules/**', '**/tests/**'],
        },
      }),
    ],
  },
});
