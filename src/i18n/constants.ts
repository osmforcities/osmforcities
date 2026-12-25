type LocaleEntry = {
  displayName: string;
  ymlKey: string;
  osmNameKeys: readonly string[];
  dir: "ltr" | "rtl";
};

export const LOCALES = {
  en: { displayName: "English", ymlKey: "en", osmNameKeys: ["en"], dir: "ltr" },
  "pt-BR": {
    displayName: "Português (Brasil)",
    ymlKey: "pt",
    // OSM tags Portuguese as name:pt, rarely name:pt-BR
    osmNameKeys: ["pt-BR", "pt"],
    dir: "ltr",
  },
  es: { displayName: "Español", ymlKey: "es", osmNameKeys: ["es"], dir: "ltr" },
  fr: { displayName: "Français", ymlKey: "fr", osmNameKeys: ["fr"], dir: "ltr" },
  de: { displayName: "Deutsch", ymlKey: "de", osmNameKeys: ["de"], dir: "ltr" },
  pl: { displayName: "Polski", ymlKey: "pl", osmNameKeys: ["pl"], dir: "ltr" },
  ar: { displayName: "العربية", ymlKey: "ar", osmNameKeys: ["ar"], dir: "rtl" },
  "zh-CN": {
    displayName: "简体中文",
    ymlKey: "zh-CN",
    // OSM tags Chinese as name:zh-Hans or name:zh, never name:zh-CN
    osmNameKeys: ["zh-Hans", "zh"],
    dir: "ltr",
  },
} as const satisfies Record<string, LocaleEntry>;

export type AvailableLocale = keyof typeof LOCALES;

export const AVAILABLE_LOCALES = Object.keys(LOCALES) as AvailableLocale[];

export const LOCALE_DISPLAY_NAMES = Object.fromEntries(
  AVAILABLE_LOCALES.map((locale) => [locale, LOCALES[locale].displayName])
) as Record<AvailableLocale, string>;

export const YML_LOCALE_MAP = Object.fromEntries(
  AVAILABLE_LOCALES.map((locale) => [locale, LOCALES[locale].ymlKey])
) as Record<AvailableLocale, string>;

export const DEFAULT_LOCALE = "en" as const;

export function isRTL(locale: AvailableLocale): boolean {
  const entry: LocaleEntry = LOCALES[locale];
  return entry.dir === "rtl";
}
