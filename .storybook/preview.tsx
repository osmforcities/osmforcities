import type { Preview } from '@storybook/react';
import { QueryProvider } from '../src/hooks/QueryProvider';
import { NextIntlClientProvider } from 'next-intl';
import '../src/app/globals.css';
import React from 'react';

import enMessages from '../messages/en.json';
import esMessages from '../messages/es.json';
import ptBRMessages from '../messages/pt-BR.json';
import frMessages from '../messages/fr.json';
import deMessages from '../messages/de.json';
import arMessages from '../messages/ar.json';
import { AVAILABLE_LOCALES, LOCALE_DISPLAY_NAMES, LOCALES, type AvailableLocale } from '../src/i18n/constants';
import { AriaLocaleProvider } from '../src/components/aria-locale-provider';

const messages: Record<string, Record<string, unknown>> = {
  en: enMessages,
  es: esMessages,
  'pt-BR': ptBRMessages,
  fr: frMessages,
  de: deMessages,
  ar: arMessages,
};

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
        items: AVAILABLE_LOCALES.map((value) => ({ value, title: LOCALE_DISPLAY_NAMES[value] })),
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
            <AriaLocaleProvider>
              <Story />
            </AriaLocaleProvider>
          </NextIntlClientProvider>
        </QueryProvider>
      );
    },
    (Story, context) => {
      const theme = context.globals.theme || 'light';
      const locale: AvailableLocale = context.globals.locale || 'en';
      const dir = LOCALES[locale]?.dir ?? 'ltr';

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
