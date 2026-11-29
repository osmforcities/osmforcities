"use client";

import { useLocale } from "next-intl";
import { I18nProvider } from "react-aria-components";
import type { ReactNode } from "react";

export function AriaLocaleProvider({ children }: { children: ReactNode }) {
  return <I18nProvider locale={useLocale()}>{children}</I18nProvider>;
}
