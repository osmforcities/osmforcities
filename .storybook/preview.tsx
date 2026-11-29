import type { Preview } from '@storybook/react';
import { QueryProvider } from '../src/hooks/QueryProvider';
import { NextIntlClientProvider } from 'next-intl';
import '../src/app/globals.css';
import React from 'react';

const messageFiles: Record<string, Record<string, unknown>> = import.meta.glob('../messages/*.json', {
  eager: true,
  import: 'default',
});
const messages = Object.fromEntries(
  Object.entries(messageFiles).map(([file, content]) => [file.slice('../messages/'.length, -'.json'.length), content])
);

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    nextjs: {
      appDirectory: true,
    },
    a11y: {
      config: {
        rules: [
          {
            id: 'color-contrast',
            enabled: true,
          },
        ],
      },
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
  globalTypes: {
    locale: {
      description: 'Internationalization locale',
      defaultValue: 'en',
      toolbar: {
        title: 'Locale',
        icon: 'globe',
        items: [
          { value: 'en', title: 'English' },
          { value: 'es', title: 'Español' },
          { value: 'pt-BR', title: 'Português (BR)' },
          { value: 'fr', title: 'Français' },
          { value: 'de', title: 'Deutsch' },
        ],
        dynamicTitle: true,
      },
    },
    theme: {
      description: 'Global theme',
      defaultValue: 'light',
      toolbar: {
        title: 'Theme',
        icon: 'circlehollow',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
    dir: {
      description: 'Text direction',
      defaultValue: 'ltr',
      toolbar: {
        title: 'Direction',
        icon: 'transfer',
        items: [
          { value: 'ltr', title: 'LTR' },
          { value: 'rtl', title: 'RTL' },
        ],
        dynamicTitle: true,
      },
    },
  },
  decorators: [
    (Story, context) => {
      const locale = context.globals.locale || 'en';
      const localeMessages = messages[locale] || messages.en;

      return (
        <QueryProvider>
          <NextIntlClientProvider
            locale={locale}
            messages={localeMessages}
            timeZone="UTC"
          >
            <Story />
          </NextIntlClientProvider>
        </QueryProvider>
      );
    },
    (Story, context) => {
      const theme = context.globals.theme || 'light';
      const dir = context.globals.dir || 'ltr';

      React.useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.setAttribute('dir', dir);
        document.documentElement.classList.toggle('dark', theme === 'dark');
      }, [theme, dir]);

      return <Story />;
    },
  ],
};

export default preview;
