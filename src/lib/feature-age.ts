/**
 * Feature edit-age buckets shared by the map paint expressions, the legend
 * counts, and the age visibility filter.
 *
 * Tile features carry a numeric `_ts` (epoch seconds, baked by the tiler).
 *
 * These are the map's buckets — deliberately distinct from the stats panel's
 * recency bands (dataset-recency.ts); do not unify them.
 */

import type { Feature } from "geojson";
import { SECOND_MS } from "@/lib/time";

export const AGE_TS_KEY = "_ts";

/** Fixed ordinal order for the buckets, oldest last. */
export const AGE_CATEGORY_ORDER = [
  "recent",
  "medium",
  "older",
  "very-old",
] as const;

/** One source for the paint stops and the legend counts the tiler bakes */
export const AGE_BUCKET_DAYS = [7, 30, 90] as const;

export type AgeCategory = (typeof AGE_CATEGORY_ORDER)[number];
export type AgeCategoryValues<T> = Record<AgeCategory, T>;

const DAY_S = 86_400;

/** Epoch seconds from the stamped `_ts`, else from the tile hit's OSM meta timestamp (`@timestamp`) */
export function featureTs(feature: Feature): number | undefined {
  const stamped = feature.properties?.[AGE_TS_KEY];
  if (typeof stamped === "number" && Number.isFinite(stamped)) return stamped;

  const raw = feature.properties?.["@timestamp"];
  if (!raw) return undefined;
  const ms = new Date(raw).getTime();
  return isNaN(ms) ? undefined : Math.floor(ms / SECOND_MS);
}

/** The clock every age bucket reads against, null before the first Bake lands */
export function bakeClockS(
  bakeLandedAt: Date | string | null | undefined
): number | null {
  if (!bakeLandedAt) return null;
  const ms =
    typeof bakeLandedAt === "string" ? Date.parse(bakeLandedAt) : bakeLandedAt.getTime();
  return Number.isFinite(ms) ? ms / SECOND_MS : null;
}

/**
 * The one mapping from per-age values to a MapLibre step expression on `_ts`.
 * Collapses to the bare value when every bucket matches, so uniform paint
 * knobs cost nothing. Missing `_ts` coerces to 0 -> the very-old base value.
 */
export function ageStep<T>(
  values: AgeCategoryValues<T>,
  clockS: number | null
): T | unknown[] {
  const veryOld = values["very-old"];
  if (
    clockS === null ||
    (values.recent === veryOld &&
      values.medium === veryOld &&
      values.older === veryOld)
  ) {
    return veryOld;
  }
  const [recentDays, mediumDays, olderDays] = AGE_BUCKET_DAYS;
  return [
    "step",
    ["number", ["get", AGE_TS_KEY], 0],
    veryOld,
    clockS - olderDays * DAY_S,
    values.older,
    clockS - mediumDays * DAY_S,
    values.medium,
    clockS - recentDays * DAY_S,
    values.recent,
  ];
}
