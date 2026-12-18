import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { toStoredNames } from "@/lib/area-name";
import { isAreaInfoStale } from "@/lib/area-refresh";
import { createLogger } from "@/lib/logger";
import { getAreaDetailsById } from "@/lib/nominatim";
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

export async function storeAreaLookups(lookups: Area[], locale: string): Promise<void> {
  if (lookups.length === 0) return;
  try {
    const rows = await prisma.area.findMany({
      where: { id: { in: lookups.map((lookup) => lookup.id) } },
      select: { id: true, details: true },
    });
    const storedById = new Map(
      rows.map((row) => [row.id, row.details as StoredAreaDetails | null])
    );
    await Promise.all(
      lookups.map((lookup) =>
        storeAreaDetails(lookup, withLookup(storedById.get(lookup.id), lookup, locale))
      )
    );
  } catch (error) {
    logger.error("Failed to store area lookups", { locale, error });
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

async function storeAreaDetails(lookup: Area, detailsToStore: StoredAreaDetails) {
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
  } catch (error) {
    logger.error("Failed to store area details", { areaId: lookup.id, error });
  }
}
