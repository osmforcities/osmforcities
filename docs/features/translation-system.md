# Translation System Documentation

## Overview

This project uses [next-intl](https://next-intl.com/) for internationalization (i18n). The translation system supports multiple languages and provides a structured approach to managing translations across the application.

## Supported Languages

The locale registry, `LOCALES` in `src/i18n/constants.ts`, is the one list of supported languages. Each entry holds the display name, the key in `prisma/templates.i18n.yml`, the OSM `name:*` keys read for area names, and the text direction (`dir`, read by `isRTL` for pages and emails). `AVAILABLE_LOCALES`, `LOCALE_DISPLAY_NAMES` and `YML_LOCALE_MAP` derive from it. English (`en`) is the default and the source.

## File Structure

```
messages/
├── en.json          # English translations (source)
├── <locale>.json    # one file per registry entry
└── en.d.json.ts     # TypeScript definitions
```

## Adding a Language

Which:

- An active OSM community (contributors per country in OSMstats).
- iD preset translations at about 80% or more, so map-feature wording has a source ([#677]).

How:

1. Add one entry to `LOCALES` in `src/i18n/constants.ts`.
2. Add `messages/<locale>.json`.
3. Add the `<locale>` entries in `prisma/templates.i18n.yml`.

One agent translates, a separate agent reviews. Template wording comes from iD presets and the OSM wiki in that language.

- Place names come from OSM tags unchanged. Translations never rename, relabel or add names for places, countries or borders, and add no example places or regions that the English source does not have.
- A right-to-left language sets `dir: "rtl"` in its registry entry and follows [Adding a right-to-left language](#adding-a-right-to-left-language).
- After release, run `sync-templates` on production.

### ⚠️ Important: Reading Translation Files

**Never use `tail` or `head` commands when reading translation files!**

Translation files are JSON objects where keys can appear anywhere in the file. Using `tail` or `head` will only show you a portion of the file and you might miss important keys or see incomplete JSON structure.

**✅ Correct approach:**

```bash
# Use grep to search for specific keys
grep -n "availableDatasets" messages/en.json

# Or read the entire file
cat messages/en.json
```

**❌ Avoid:**

```bash
# Don't use tail/head - you'll miss keys!
tail -20 messages/en.json
head -10 messages/en.json
```

## Right-to-left layout

The registry entry's `dir` sets `dir` on `<html>` and on emails (`isRTL` in `src/i18n/constants.ts`). React Aria components follow the app locale through `I18nProvider` in the locale layout.

- Use logical Tailwind classes: `ms-`/`me-`, `ps-`/`pe-`, `inset-s-`/`inset-e-`, `text-start`/`text-end`, `border-s`/`border-e`, `rounded-s`/`rounded-e`. A unit test (`logical-direction-classes.test.ts`) fails on physical ones.
- The map is not mirrored: the zoom control stays top-left. Overlays placed against map corners keep physical classes, marked with a `physical-direction:` comment on the line above, which the test skips.
- Directional icons (`ArrowLeft`, `ArrowRight`, `ChevronRight`) flip with `rtl:-scale-x-100`. Messages carry no arrow glyphs.
- Raw OSM tag text (keys, values, untranslated legend labels) goes in `<bdi>` so Latin text keeps its order.

### Adding a right-to-left language

Layout, emails and React Aria need no code change: `dir: "rtl"` in the registry entry is the switch. What changes per language:

- **Font:** Geist covers Latin only, and browsers fall back to a system font for other scripts. Check that the script renders legibly on macOS, Windows and Android. Name a fallback in `--font-sans` (`src/app/globals.css`) only where the browser default does not. A script that needs its own typeface style means loading a web font: agree on it before adding the download.
- **Plurals:** each language has its own CLDR plural categories. List them with `new Intl.PluralRules("<locale>").resolvedOptions().pluralCategories` and write every one in each plural message. `i18n:check` compares each message's structure with English: a branch can leave out `#` only where the English branch does (English writes `one {Type one more character…}` for this reason).
- **Digits:** `Intl` and `useFormatter` use the locale's default digits, which for some locales are not Latin digits. Check that formatted numbers and any numbers written inside messages read consistently.
- **Mixed text:** review screens where Latin text (tag keys and values, brand names, URLs) sits inside the language's sentences. Wrap any new raw tag text in `<bdi>`.

Check on a dev server in the new locale: home, search, area page, dataset page with the panel open, feature detail, download, preferences. Open a dataset in an area whose OSM names use the language's script and check that the map labels read as connected, correctly ordered text. Storybook's locale toolbar switches direction with the locale.

## Two Translation Systems

### UI Translations (next-intl)
- Files: `messages/<locale>.json`, one per registry entry
- Content: Interface text, labels, buttons, navigation
- Usage: `getTranslations()`, `useTranslations()`

### Template Translations (Database)
- Source: `prisma/templates.i18n.yml`
- Table: `template_translations` (`locale`, `templateId`, `name`, `description`)
- Code: `src/lib/template-locale.ts` → `resolveTemplateForLocale()`
- Content: Dataset template names and descriptions

Both use the URL locale (`/<locale>/...`).

## Using Template Translations

```tsx
import { getLocale } from "next-intl/server";
import { getOrCreateDataset } from "@/lib/dataset-operations";

const locale = await getLocale();
const { dataset } = await getOrCreateDataset(areaId, templateId, locale);
// dataset.template.name and description are now localized
```

## Translation Keys Structure

Translations are organized by feature/page sections:

```json
{
  "AreaPage": {
    "availableDatasets": "Available Datasets",
    "chooseDatasetDescription": "Choose a dataset to explore data for this area",
    "noDatasetsAvailable": "No datasets available",
    "noDatasetsDescription": "There are currently no datasets available for this area...",
    "moreTags": "+{count} more",
    "viewOnOpenStreetMap": "View on OpenStreetMap →"
  },
  "Navigation": {
    "home": "Home",
    "myDatasets": "My Datasets",
    "public": "Public"
  }
}
```

## Usage Patterns

### Server Components

Use `getTranslations` for server-side components:

```tsx
import { getTranslations } from "next-intl/server";

export default async function MyPage() {
  const t = await getTranslations("AreaPage");
  
  return (
    <div>
      <h1>{t("availableDatasets")}</h1>
      <p>{t("chooseDatasetDescription")}</p>
    </div>
  );
}
```

### Client Components

Use `useTranslations` for client-side components:

```tsx
"use client";
import { useTranslations } from "next-intl";

export function MyComponent() {
  const t = useTranslations("AreaPage");
  
  return (
    <div>
      <h2>{t("availableDatasets")}</h2>
      <p>{t("chooseDatasetDescription")}</p>
    </div>
  );
}
```

### Multiple Translation Namespaces

When you need translations from multiple sections:

```tsx
export default async function MyPage() {
  const t = await getTranslations("AreaPage");
  const navT = await getTranslations("Navigation");
  
  return (
    <div>
      <h1>{navT("home")}</h1>
      <p>{t("availableDatasets")}</p>
    </div>
  );
}
```

### Interpolation

For dynamic content, use interpolation:

```tsx
// Translation key: "moreTags": "+{count} more"
<span>{t("moreTags", { count: template.tags.length - 3 })}</span>
```

## Adding New Translations

### 1. Add to English (Source)

First, add the new key to `messages/en.json`:

```json
{
  "AreaPage": {
    "newFeature": "New Feature Description"
  }
}
```

### 2. Add to Other Languages, Last

Translate last: once tests pass and the English is final, add the key to every other language file in one commit before review. The pre-commit hook checks only placeholders, so work-in-progress commits with English-only keys pass. CI still fails on a missing key, so a PR merges with every locale complete.

**Spanish (`messages/es.json`):**

```json
{
  "AreaPage": {
    "newFeature": "Descripción de Nueva Característica"
  }
}
```

**Portuguese (`messages/pt-BR.json`):**

```json
{
  "AreaPage": {
    "newFeature": "Descrição da Nova Funcionalidade"
  }
}
```

### 3. Use in Components

```tsx
const t = useTranslations("AreaPage");
return <p>{t("newFeature")}</p>;
```

## Translation Guidelines

### Key Naming Conventions

- Use **camelCase** for keys
- Use **descriptive names** that indicate the content
- Group related keys under the same section
- Use **consistent terminology** across the app

**Good examples:**

- `availableDatasets`
- `chooseDatasetDescription`
- `noDatasetsAvailable`
- `viewOnOpenStreetMap`

**Avoid:**

- `text1`, `label2` (not descriptive)
- `available_datasets` (use camelCase)
- `Available Datasets` (keys should be lowercase)

### Content Guidelines

- **Keep translations concise** but clear
- **Maintain consistency** in tone and terminology
- **Consider cultural context** for different languages
- **Use proper punctuation** and capitalization
- **Test with longer text** to ensure UI doesn't break
- **Spanish (`es`) is one locale for all regions**: pick the word every Spanish speaker shares, else the Latin American majority word (Ciclovías, not Carriles bici). Use `tú`, never `vosotros`
- **Template names are unique per locale**: two templates never share a name (Bancos vs Bancos de plaza). A parser test enforces it

### Section Organization

Organize translations by feature/page:

- `AreaPage` - Area page specific content
- `Navigation` - Navigation and menu items
- `Common` - Shared UI elements
- `DatasetList` - Dataset listing components
- `AuthForm` - Authentication forms

## Validation and Quality Assurance

### Automated Checks

Run the translation checker to ensure consistency:

```bash
# Check for missing or invalid translations
pnpm i18n:check

# Auto-fix issues when possible
pnpm i18n:check:fix
```

### Manual Testing

1. **Switch languages** in the app to verify translations
2. **Check text length** - ensure translations fit in UI
3. **Verify context** - translations should make sense in context
4. **Test interpolation** - dynamic content should work correctly

### Common Issues

**Missing Keys:**

- Error: Translation key not found
- Solution: Add the key to all language files

**Invalid Interpolation:**

- Error: Missing interpolation parameter
- Solution: Ensure all `{param}` placeholders have values

**Inconsistent Structure:**

- Error: Different structure between language files
- Solution: Keep all language files synchronized

## Best Practices

### 1. Always Use Translation Keys

❌ **Don't hardcode text:**

```tsx
<h1>Available Datasets</h1>
```

✅ **Use translation keys:**

```tsx
<h1>{t("availableDatasets")}</h1>
```

### 2. Plan Translation Keys Early

When designing new features, consider:

- What text needs translation?
- How should keys be organized?
- What interpolation might be needed?

### 3. Test All Languages

Before releasing features:

- Test with all supported languages
- Verify UI layout works with longer/shorter text
- Check that all interactive elements work

### 4. Keep Translations Synchronized

- Translate every language file in one commit, once the English is final
- Use the same key structure across languages
- Run `pnpm i18n:check` before opening a PR

## Troubleshooting

### Translation Not Showing

1. Check if the key exists in the language file
2. Verify the namespace is correct (`AreaPage`, `Navigation`, etc.)
3. Ensure you're using the right hook (`getTranslations` vs `useTranslations`)

### Interpolation Not Working

1. Verify the key has `{param}` placeholders
2. Check that you're passing the parameter: `t("key", { param: value })`
3. Ensure parameter names match exactly

### CI/CD Failures

If the i18n check fails in CI:

1. Run `pnpm i18n:check` locally
2. Fix any missing or invalid translations
3. Commit the fixes

## Contributing

When adding new features:

1. **Identify all text** that needs translation
2. **Add keys to English** first (source of truth)
3. **Update components** to use translation keys
4. **Add translations** to all other languages, last, once the English is final
5. **Test thoroughly** with all languages
6. **Run i18n check** before opening a PR

## Resources

- [next-intl Documentation](https://next-intl.com/)
- [ICU Message Format](https://unicode-org.github.io/icu/userguide/format_parse/messages/) (for interpolation)
- [Translation Best Practices](https://next-intl.com/docs/usage/messages)

[#677]: https://github.com/osmforcities/osmforcities/issues/677
