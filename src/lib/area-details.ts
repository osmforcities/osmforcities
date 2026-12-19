import { cache } from "react";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { toStoredNames } from "@/lib/area-name";
import { isAreaInfoStale } from "@/lib/area-refresh";
import { createLogger } from "@/lib/logger";
import { DEFAULT_LOCALE, AVAILABLE_LOCALES } from "@/i18n/constants";
import { LOOKUP_BATCH_SIZE, getAreaDetailsById, lookupAreas } from "@/lib/nominatim";
import type { Area } from "@/types/area";

const logger = createLogger("area-details");

type LocalizedFields = Pick<Area, "name" | "displayName" | "country" | "state">;

type StoredAreaDetails = {
  newestLookup: Area;
  localized: Record<string, LocalizedFields & { storedAt: string }>;
};

export const getAreaDetails = cache(
  async (areaId: number, locale: string): Promise<Area | null> => {
    const row = await prisma.area.findUnique({
      where: { id: areaId },
      select: { details: true },
    });
    const stored = row?.details as StoredAreaDetails | null | undefined;
    const localized = stored?.localized[locale];
    const storedForLocale = localized && {
      ...stored.newestLookup,
      ...localizedFields(localized),
    };
    if (storedForLocale && !isAreaInfoStale(new Date(localized.storedAt))) {
      return storedForLocale;
    }

    const storedAtAnyAge = storedForLocale ?? stored?.newestLookup ?? null;
    const session = await auth();
    if (!session?.user) return storedAtAnyAge;

    const lookup = await getAreaDetailsById(areaId, locale);
    if (!lookup) return storedAtAnyAge;

    await storeAreaDetails(lookup, withLookup(stored, lookup, locale));
    return lookup;
  }
);

export const AREA_DETAILS_LOOKUPS_PER_RUN = 2;

type DueLookup = { locale: string; areaIds: number[] };

const AREA_TO_REFRESH_SELECT = {
  id: true,
  details: true,
  _count: { select: { datasets: true } },
} satisfies Prisma.AreaSelect;

type AreaToRefresh = Prisma.AreaGetPayload<{ select: typeof AREA_TO_REFRESH_SELECT }>;

export async function refreshStoredAreaDetails() {
  const result = { lookups: 0, failed: 0, refreshed: 0 };
  try {
    const rows = await prisma.area.findMany({
      where: { OR: [{ details: { equals: Prisma.AnyNull } }, { datasets: { some: {} } }] },
      select: AREA_TO_REFRESH_SELECT,
    });
    const refreshed = new Set<number>();
    for (const { locale, areaIds } of dueLookups(rows).slice(0, AREA_DETAILS_LOOKUPS_PER_RUN)) {
      result.lookups++;
      const lookups = await lookupAreas(areaIds, locale);
      if (!lookups) {
        result.failed++;
        continue;
      }
      const storedIds = await storeAreaLookups(lookups, locale);
      storedIds.forEach((id) => refreshed.add(id));
    }
    result.refreshed = refreshed.size;
  } catch (error) {
    logger.error("Failed to refresh stored area details", { error });
  }
  return result;
}

function localesToKeep(row: AreaToRefresh, stored: StoredAreaDetails | null): readonly string[] {
  if (row._count.datasets > 0) return AVAILABLE_LOCALES;
  return stored ? [] : [DEFAULT_LOCALE];
}

function dueLookups(rows: AreaToRefresh[]): DueLookup[] {
  const due = rows
    .flatMap((row) => {
      const stored = row.details as StoredAreaDetails | null;
      return localesToKeep(row, stored).flatMap((locale) => {
        const storedAtIso = stored?.localized[locale]?.storedAt;
        const storedAt = storedAtIso ? new Date(storedAtIso) : null;
        return isAreaInfoStale(storedAt)
          ? [{ areaId: row.id, locale, storedAtMs: storedAt?.getTime() ?? 0 }]
          : [];
      });
    })
    .sort((a, b) => a.storedAtMs - b.storedAtMs);

  const batches: DueLookup[] = [];
  const openBatchByLocale = new Map<string, DueLookup>();
  for (const { areaId, locale } of due) {
    let batch = openBatchByLocale.get(locale);
    if (!batch || batch.areaIds.length === LOOKUP_BATCH_SIZE) {
      batch = { locale, areaIds: [] };
      openBatchByLocale.set(locale, batch);
      batches.push(batch);
    }
    batch.areaIds.push(areaId);
  }
  return batches;
}

export async function storeAreaLookups(lookups: Area[], locale: string): Promise<number[]> {
  if (lookups.length === 0) return [];
  try {
    const rows = await prisma.area.findMany({
      where: { id: { in: lookups.map((lookup) => lookup.id) } },
      select: { id: true, details: true },
    });
    const storedById = new Map(
      rows.map((row) => [row.id, row.details as StoredAreaDetails | null])
    );
    const stored = await Promise.all(
      lookups.map((lookup) =>
        storeAreaDetails(lookup, withLookup(storedById.get(lookup.id), lookup, locale))
      )
    );
    return lookups.filter((_, index) => stored[index]).map((lookup) => lookup.id);
  } catch (error) {
    logger.error("Failed to store area lookups", { locale, error });
    return [];
  }
}

function withLookup(
  stored: StoredAreaDetails | null | undefined,
  lookup: Area,
  locale: string
): StoredAreaDetails {
  return {
    newestLookup: lookup,
    localized: {
      ...stored?.localized,
      [locale]: { storedAt: new Date().toISOString(), ...localizedFields(lookup) },
    },
  };
}

function localizedFields({ name, displayName, country, state }: LocalizedFields): LocalizedFields {
  return { name, displayName, country, state };
}

async function storeAreaDetails(
  lookup: Area,
  detailsToStore: StoredAreaDetails
): Promise<boolean> {
  const details = detailsToStore as Prisma.InputJsonObject;
  try {
    await prisma.area.upsert({
      where: { id: lookup.id },
      update: { details },
      create: {
        id: lookup.id,
        name: lookup.names?.default ?? lookup.name,
        names: toStoredNames(lookup.names ?? {}),
        countryCode: lookup.countryCode,
        centerLat: lookup.centerLat,
        centerLon: lookup.centerLon,
        details,
      },
    });
    return true;
  } catch (error) {
    logger.error("Failed to store area details", { areaId: lookup.id, error });
    return false;
  }
}
