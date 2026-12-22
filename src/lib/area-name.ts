import { DEFAULT_LOCALE, LOCALES, type AvailableLocale } from "@/i18n/constants";

// Keyed by OSM language subtag (en, es, pt, ...), plus a `default` key = the local `name` tag.
export type AreaNames = Record<string, string>;

// Accepts either Overpass relation tags or Nominatim namedetails — both key by name / name:<code>.
export function extractOsmNames(
  tags: Record<string, string> | undefined | null
): AreaNames {
  const names: AreaNames = {};
  if (!tags) return names;
  if (tags.name?.trim()) names.default = tags.name.trim();
  for (const [key, value] of Object.entries(tags)) {
    const match = key.match(/^name:(.+)$/);
    if (match && typeof value === "string" && value.trim()) {
      names[match[1]] = value.trim();
    }
  }
  return names;
}

/** Merge name maps; later arguments win on key conflicts. Empty result → {}. */
export function mergeAreaNames(
  ...maps: (AreaNames | undefined | null)[]
): AreaNames {
  return Object.assign({}, ...maps.map((m) => m ?? {}));
}

/** A merged map ready for a Prisma write: the map, or undefined when empty so the column is left unchanged. */
export function toStoredNames(map: AreaNames): AreaNames | undefined {
  return Object.keys(map).length > 0 ? map : undefined;
}

export function localeToNameKeys(appLocale: string): string[] {
  return Object.hasOwn(LOCALES, appLocale)
    ? [...LOCALES[appLocale as AvailableLocale].osmNameKeys]
    : [appLocale];
}

export function resolveAreaName(
  area: { name: string; names?: unknown },
  appLocale: string
): string {
  const names = (area.names ?? null) as AreaNames | null;
  if (names && typeof names === "object") {
    for (const key of localeToNameKeys(appLocale)) {
      if (names[key]) return names[key];
    }
    if (names[DEFAULT_LOCALE]) return names[DEFAULT_LOCALE];
    if (names.default) return names.default;
  }
  return area.name;
}

// Uses the denormalized `cityName` only as a last resort when the joined area has no name.
export function resolveDatasetAreaName(
  dataset: { cityName?: string | null; area: { name?: string | null; names?: unknown } },
  appLocale: string
): string {
  return resolveAreaName(
    { name: dataset.area.name ?? dataset.cityName ?? "", names: dataset.area.names },
    appLocale
  );
}

type AreaAddress = { addresstype?: string; state?: string; country?: string };

// Nominatim lists a place in its own address, under the key its addresstype names
export function parentNames(area: AreaAddress): string[] {
  return (["state", "country"] as const)
    .filter((key) => key !== area.addresstype)
    .map((key) => area[key])
    .filter((name): name is string => !!name);
}

export function resolveAreaTitleName(
  area: AreaAddress & { name: string; names?: unknown },
  appLocale: string,
  seo: (key: "areaWithParent", values: { area: string; parent: string }) => string
): string {
  const name = resolveAreaName(area, appLocale);
  const [parent] = parentNames(area);
  return parent ? seo("areaWithParent", { area: name, parent }) : name;
}
