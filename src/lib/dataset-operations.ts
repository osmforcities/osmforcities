import { prisma } from "@/lib/db";
import { getAreaDetailsById } from "@/lib/nominatim";
import { resolveTemplate } from "@/lib/template-resolver";
import { resolveTemplateForLocale } from "@/lib/template-locale";
import { fetchOsmRelationData } from "@/lib/area-boundary";
import {
  REFRESHABLE_AREA_SELECT,
  refreshAreaInfoIfStale,
  resolveAreaCenter,
} from "@/lib/area-refresh";
import { mergeAreaNames, toStoredNames } from "@/lib/area-name";
import { Prisma } from "@prisma/client";
import { pulledGeojsonPath, tilerEnabled } from "@/lib/tiler/client";
import { startCountProbe } from "@/lib/dataset-count-probe";
import { headers } from "next/headers";
import { trackEventAfterRequest } from "@/lib/umami";
import { ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { createLogger } from "@/lib/logger";
import { signedOutCreatesPerHour } from "@/lib/public-datasets";
import { HOUR_MS } from "@/lib/time";

const logger = createLogger("dataset-operations");

export class CreationBudgetUsedUpError extends Error {
  constructor() {
    super("The creation budget for signed-out visitors is used up");
  }
}

export class HumanCheckFailedError extends Error {
  constructor() {
    super("The human check refused a signed-out creation");
  }
}

export class NotFoundError extends Error {}

export class UnknownAreaError extends NotFoundError {}

type DatasetVisitOptions =
  | { visit: "signedIn" }
  | { visit: "signedOut" }
  | { visit: "signedOutCreate"; passesHumanCheck: () => Promise<boolean> };

export type DatasetCreationResult = {
  dataset: NonNullable<Awaited<ReturnType<typeof getDatasetWithDetails>>>;
  wasCreated: boolean;
};

export async function getOrCreateDataset(
  areaId: number,
  templateIdentifier: string,
  locale: string,
  options: DatasetVisitOptions
): Promise<DatasetCreationResult> {
  const template = await resolveTemplate(templateIdentifier);
  if (!template) {
    throw new NotFoundError(`Template not found: ${templateIdentifier}`);
  }

  if (!template.isActive) {
    throw new NotFoundError(`Template is not active: ${templateIdentifier}`);
  }

  if (template.deprecatesAt) {
    throw new NotFoundError(`Template is deprecated: ${templateIdentifier}`);
  }

  let dataset = await getDatasetWithDetails(areaId, template.id, locale);

  if (dataset) {
    if (options.visit === "signedIn") void refreshAreaInfoIfStale(dataset.area);
    return { dataset, wasCreated: false };
  }

  // A signed-out page view never creates; the page's existence check can race a deletion
  if (options.visit === "signedOut") {
    throw new NotFoundError(`Dataset not found: ${templateIdentifier}`);
  }

  if (!tilerEnabled()) {
    throw new Error("New datasets need a tiler, and none is configured.");
  }

  if (options.visit === "signedOutCreate") {
    if (!(await creationBudgetLeft())) {
      trackEventAfterRequest(
        ANALYTICS_EVENTS.ANON_CREATE_CAPPED,
        "/datasets/create/budget-used-up",
        await headers()
      );
      throw new CreationBudgetUsedUpError();
    }
    if (!(await options.passesHumanCheck())) {
      trackEventAfterRequest(
        ANALYTICS_EVENTS.ANON_CREATE_UNVERIFIED,
        "/datasets/create/unverified",
        await headers()
      );
      throw new HumanCheckFailedError();
    }
    const area = await prisma.area.findUnique({
      where: { id: areaId },
      select: REFRESHABLE_AREA_SELECT,
    });
    if (!area) throw new UnknownAreaError(`Area not found: ${areaId}`);
    dataset = await createCountingDataset(area, template, locale, true);
    return { dataset, wasCreated: true };
  }

  dataset = await createDatasetWithArea(areaId, template, locale);
  return { dataset, wasCreated: true };
}

async function creationBudgetLeft(): Promise<boolean> {
  const budget = signedOutCreatesPerHour();
  if (budget === 0) return false;
  const createdLastHour = await prisma.dataset.count({
    where: { createdAt: { gte: new Date(Date.now() - HOUR_MS) } },
  });
  return createdLastHour < budget;
}

// The detail-page shape, used by both the read and
// the on-demand create below. Distinct from the card-select in
// dataset-section-select and consumed only in this module.
const DATASET_DETAIL_SELECT = {
  id: true,
  templateId: true,
  areaId: true,
  cityName: true,
  bbox: true,
  dataCount: true,
  lastChecked: true,
  stats: true,
  createdAt: true,
  updatedAt: true,
  isActive: true,
  isFeatured: true,
  tilesState: true,
  tilesJobId: true,
  tilesServedJobId: true,
  tilesUpdatedAt: true,
  // Picks the failed screen on the server; DatasetSchema drops it before the
  // client sees the dataset
  tilesError: true,
  // The retry wait of a failed first bake, also server-only
  lastAttempted: true,
  consecutiveFailures: true,
  template: {
    select: {
      id: true,
      name: true,
      description: true,
      category: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
      tags: true,
      filterableTags: true,
      defaultView: true,
      translations: {
        select: {
          locale: true,
          name: true,
          description: true,
        },
      },
    },
  },
  area: {
    select: {
      id: true,
      name: true,
      names: true,
      countryCode: true,
      bounds: true,
      centerLat: true,
      centerLon: true,
      refreshedAt: true,
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  savedBy: {
    select: {
      id: true,
      userId: true,
      createdAt: true,
    },
  },
} as const;

export async function getDatasetWithDetails(areaId: number, templateId: string, locale: string) {
  const dataset = await prisma.dataset.findFirst({
    where: {
      areaId,
      templateId,
      isActive: true,
    },
    select: DATASET_DETAIL_SELECT,
  });

  if (!dataset) {
    return null;
  }

  // Resolve template translations for the given locale
  const resolvedTemplate = resolveTemplateForLocale(dataset.template, locale);

  return {
    ...dataset,
    hasGeojson:
      (await pulledGeojsonPath(dataset.tilesServedJobId)) !== null ||
      (await hasStoredGeojson(dataset.id)),
    template: resolvedTemplate,
  };
}

// A null check, so the stored FeatureCollection is never read
async function hasStoredGeojson(id: string): Promise<boolean> {
  const count = await prisma.dataset.count({
    where: { id, geojson: { not: Prisma.AnyNull } },
  });
  return count > 0;
}

async function createDatasetWithArea(
  areaId: number,
  template: NonNullable<Awaited<ReturnType<typeof resolveTemplate>>>,
  locale: string
) {
  let area = await prisma.area.findUnique({
    where: { id: areaId },
    select: REFRESHABLE_AREA_SELECT,
  });

  if (area) {
    area = await refreshAreaInfoIfStale(area);
  }

  if (!area) {
    try {
      const [overpass, nominatim] = await Promise.allSettled([
        fetchOsmRelationData(areaId),
        getAreaDetailsById(areaId),
      ]);
      const osmData = overpass.status === "fulfilled" ? overpass.value : null;
      const areaDetails = nominatim.status === "fulfilled" ? nominatim.value : null;

      if (!osmData && !areaDetails) {
        if (overpass.status === "rejected") throw overpass.reason;
        if (nominatim.status === "rejected") throw nominatim.reason;
        throw new UnknownAreaError(`Area not found: ${areaId}`);
      }

      // City OSM relations don't carry ISO3166 tags — Nominatim is the
      // only reliable source for country code.
      const center = resolveAreaCenter(osmData, areaDetails);
      const mergedNames = mergeAreaNames(areaDetails?.names, osmData?.names);
      const shared = {
        countryCode: areaDetails?.countryCode ?? null,
        centerLat: center?.centerLat ?? null,
        centerLon: center?.centerLon ?? null,
        refreshedAt: new Date(),
        names: toStoredNames(mergedNames),
      };

      const data = osmData
        ? {
            ...shared,
            name: osmData.name,
            bounds: osmData.bounds,
            geojson: JSON.parse(JSON.stringify(osmData.convertedGeojson)),
          }
        : {
            ...shared,
            name: areaDetails!.name,
            bounds: areaDetails!.boundingBox
              ? JSON.stringify(areaDetails!.boundingBox)
              : null,
            geojson: Prisma.JsonNull,
          };

      area = await prisma.area.upsert({
        where: { id: areaId },
        update: data,
        create: { id: areaId, ...data },
        select: REFRESHABLE_AREA_SELECT,
      });
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      logger.error("Failed to fetch area data", { areaId, error });
      throw new Error(`Failed to fetch area data: ${areaId}`);
    }
  }

  return createCountingDataset(area, template, locale, false);
}

async function createCountingDataset(
  area: { id: number; name: string },
  template: NonNullable<Awaited<ReturnType<typeof resolveTemplate>>>,
  locale: string,
  createdSignedOut: boolean
) {
  const claimedAt = new Date();
  let dataset;
  try {
    dataset = await prisma.dataset.create({
      data: {
        templateId: template.id,
        areaId: area.id,
        cityName: area.name,
        isActive: true,
        tilesState: "counting",
        lastAttempted: claimedAt,
      },
      select: DATASET_DETAIL_SELECT,
    });
  } catch (error) {
    const createdByConcurrentVisit =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    if (createdByConcurrentVisit) {
      const existing = await getDatasetWithDetails(area.id, template.id, locale);
      if (existing) return existing;
    }
    throw error;
  }

  startCountProbe(dataset.id, claimedAt);
  const visitorHeaders = await headers();
  trackEventAfterRequest(ANALYTICS_EVENTS.DATASET_CREATE, `/datasets/${dataset.id}/create`, visitorHeaders);
  if (createdSignedOut) {
    trackEventAfterRequest(ANALYTICS_EVENTS.ANON_DATASET_CREATE, `/datasets/${dataset.id}/create`, visitorHeaders);
  }

  return {
    ...dataset,
    hasGeojson: false,
    template: resolveTemplateForLocale(dataset.template, locale),
  };
}
