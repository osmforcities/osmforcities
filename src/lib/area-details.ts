import { cache } from "react";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { toStoredNames } from "@/lib/area-name";
import { isAreaInfoStale } from "@/lib/area-refresh";
import { createLogger } from "@/lib/logger";
import { DAY_MS } from "@/lib/time";
import { DEFAULT_LOCALE, AVAILABLE_LOCALES } from "@/i18n/constants";
import {
  LOOKUP_BATCH_SIZE,
  NOMINATIM_MAX_WAIT_MS,
  lookupAreas,
} from "@/lib/nominatim";
import type { Area } from "@/types/area";

const logger = createLogger("area-details");

type LocalizedFields = Pick<Area, "name" | "displayName" | "country" | "state">;

type StoredAreaDetails = {
  newestLookup: Area;
  localized: Record<string, LocalizedFields & { storedAt: string }>;
};

function storedForLocale(stored: StoredAreaDetails | null | undefined, locale: string) {
  const localized = stored?.localized[locale];
  return localized
    ? { area: { ...stored.newestLookup, ...localizedFields(localized) }, storedAt: new Date(localized.storedAt) }
    : null;
}

/** Stored details at any age, never a Nominatim lookup. */
export function storedAreaDetails(details: unknown, locale: string): Area | null {
  const stored = details as StoredAreaDetails | null | undefined;
  return storedForLocale(stored, locale)?.area ?? stored?.newestLookup ?? null;
}

export const getAreaDetails = cache(
  async (areaId: number, locale: string): Promise<Area | null> => {
    const row = await prisma.area.findUnique({
      where: { id: areaId },
      select: { details: true },
    });
    const stored = row?.details as StoredAreaDetails | null | undefined;
    const forLocale = storedForLocale(stored, locale);
    if (forLocale && !isAreaInfoStale(forLocale.storedAt)) {
      return forLocale.area;
    }

    const storedAtAnyAge = storedAreaDetails(stored, locale);
    const session = await auth();
    if (!session?.user) return storedAtAnyAge;

    const [lookup] = (await lookupAreas([areaId], locale, { maxWaitMs: NOMINATIM_MAX_WAIT_MS })) ?? [];
    if (!lookup) return storedAtAnyAge;

    await storeAreaDetails(lookup, withLookup(stored, lookup, locale));
    return lookup;
  }
);

export const AREA_DETAILS_LOOKUPS_PER_RUN = 2;

type DueLookup = { locale: string; areaIds: number[] };

type AreaToRefresh = { id: number; stored: StoredAreaDetails | null; hasDataset: boolean };

type Miss = { missedAt: number; missingFromResponse: boolean };

const MISSING_AREA_WAIT_MS = DAY_MS;
const lastMissByLookup = new Map<string, Miss>();
const lookupKey = (areaId: number, locale: string) => `${areaId}:${locale}`;

export async function refreshStoredAreaDetails() {
  const result = { lookups: 0, failed: 0, refreshed: 0 };
  try {
    const rows = await prisma.area.findMany({
      where: { OR: [{ details: { equals: Prisma.AnyNull } }, { datasets: { some: {} } }] },
      select: { id: true, details: true, _count: { select: { datasets: true } } },
    });
    const areas = rows.map((row) => ({
      id: row.id,
      stored: row.details as StoredAreaDetails | null,
      hasDataset: row._count.datasets > 0,
    }));
    const refreshed = new Set<number>();
    for (const { locale, areaIds } of dueLookups(areas).slice(0, AREA_DETAILS_LOOKUPS_PER_RUN)) {
      result.lookups++;
      const lookups = await lookupAreas(areaIds, locale);
      if (!lookups) result.failed++;
      const storedIds = lookups ? await storeAreaLookups(lookups, locale) : [];
      storedIds.forEach((id) => refreshed.add(id));
      const missingIds = lookups
        ? areaIds.filter((id) => !lookups.some((lookup) => lookup.id === id))
        : [];
      if (missingIds.length > 0) {
        logger.warn("Areas missing from Nominatim lookup", { areaIds: missingIds, locale });
      }
      areaIds
        .filter((id) => !storedIds.includes(id))
        .forEach((id) =>
          lastMissByLookup.set(lookupKey(id, locale), {
            missedAt: Date.now(),
            missingFromResponse: missingIds.includes(id),
          })
        );
    }
    result.refreshed = refreshed.size;
  } catch (error) {
    logger.error("Failed to refresh stored area details", { error });
  }
  return result;
}

function localesToKeep({ stored, hasDataset }: AreaToRefresh): readonly string[] {
  if (hasDataset) return AVAILABLE_LOCALES;
  return stored ? [] : [DEFAULT_LOCALE];
}

function dueLookups(areas: AreaToRefresh[]): DueLookup[] {
  const due = areas
    .flatMap((area) =>
      localesToKeep(area).flatMap((locale) => {
        const storedAtIso = area.stored?.localized[locale]?.storedAt;
        const storedAt = storedAtIso ? new Date(storedAtIso) : null;
        if (!isAreaInfoStale(storedAt)) return [];
        const lastMiss = lastMissByLookup.get(lookupKey(area.id, locale));
        if (lastMiss?.missingFromResponse && Date.now() - lastMiss.missedAt < MISSING_AREA_WAIT_MS) {
          return [];
        }
        const lastTriedMs = Math.max(storedAt?.getTime() ?? 0, lastMiss?.missedAt ?? 0);
        return [{ areaId: area.id, locale, lastTriedMs }];
      })
    )
    .sort((a, b) => a.lastTriedMs - b.lastTriedMs);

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
