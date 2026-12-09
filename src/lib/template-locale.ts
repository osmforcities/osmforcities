/**
 * Resolve template name/description by locale from DB translations.
 */

export type TemplateWithTranslations = {
  translations: Array<{
    locale: string;
    name: string;
    description: string | null;
  }>;
} & Record<string, unknown>;

// Most templates still repeat the name as description
export function shownDescription({
  name,
  description,
}: {
  name: string;
  description: string | null;
}): string | null {
  return description && description !== name ? description : null;
}

/**
 * Resolve name and description for a template for the given app locale.
 * Returns template with name/description overridden from translation when available.
 */
export function resolveTemplateForLocale<T extends TemplateWithTranslations & { name: string; description: string | null }>(
  template: T,
  appLocale: string,
): Omit<T, "translations"> {
  const translation = template.translations?.find((t) => t.locale === appLocale);
  const name = translation?.name ?? template.name;
  const description = translation?.description ?? template.description;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { translations: _, ...rest } = template;
  return { ...rest, name, description: description ?? null } as Omit<T, "translations">;
}
