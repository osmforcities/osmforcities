import { Dataset } from "@prisma/client";
import type { FilterDimension } from "@/lib/filter-dimensions";
import type { GeometryMix, TagCount } from "@/schemas/dataset";
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from "@/lib/time";

const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;

export type StoredDatasetStats = {
  editorsCount?: number;
  elementVersionsCount?: number;
  changesetsCount?: number;
  oldestElement?: string | null;
  mostRecentElement?: string | null;
  averageElementAge?: number | null;
  averageElementVersion?: number | null;
  recentActivity?: {
    elementsEdited: number;
    changesets: number;
    editors: number;
  };
  qualityMetrics?: {
    staleElementsCount: number;
    recentlyUpdatedElementsCount: number;
    staleElementsPercentage: number;
    recentlyUpdatedElementsPercentage: number;
  };
  editRecencyBands?: number[];
  mapperRecencyBands?: number[];
  geometryMix?: GeometryMix;
  tagCounts?: TagCount[];
  filterDimensions?: FilterDimension[];
};

export interface ProcessedDatasetStats {
  features: number;
  contributors: number;
  lastEdited: string;
}

/**
 * The one sanctioned reader of the Dataset.stats JSON column. Deliberately a
 * cast, not a zod parse: legacy blobs missing newer fields must still be
 * served, so every StoredDatasetStats field is optional. Returns null for
 * null/scalar/array values.
 */
export function readStats(dataset: { stats: unknown }): StoredDatasetStats | null {
  const s = dataset.stats;
  return s && typeof s === "object" && !Array.isArray(s)
    ? (s as StoredDatasetStats)
    : null;
}

export function processDatasetStats(dataset: Pick<Dataset, 'dataCount' | 'stats'>, locale: string): ProcessedDatasetStats {
  const stats = readStats(dataset);

  return {
    features: dataset.dataCount,
    contributors: stats?.editorsCount || 0,
    lastEdited: formatRelativeTime(stats?.mostRecentElement, locale),
  };
}

export function formatCompactNumber(value: number | string, locale: string): string {
  const num = typeof value === "string" ? parseInt(value.replace(/,/g, ""), 10) : value;
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(num);
}

export function formatRelativeTime(
  timestamp: string | Date | null | undefined,
  locale: string,
  style: "long" | "short" | "narrow" = "long"
): string {
  if (!timestamp) return "—";

  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (isNaN(date.getTime())) return "—";

  const diffMs = date.getTime() - Date.now();
  const absMs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style });

  if (absMs < MINUTE_MS) return rtf.format(Math.round(diffMs / SECOND_MS), "second");
  if (absMs < HOUR_MS) return rtf.format(Math.round(diffMs / MINUTE_MS), "minute");
  if (absMs < DAY_MS) return rtf.format(Math.round(diffMs / HOUR_MS), "hour");
  if (absMs < MONTH_MS) return rtf.format(Math.round(diffMs / DAY_MS), "day");
  if (absMs < YEAR_MS) return rtf.format(Math.round(diffMs / MONTH_MS), "month");
  return rtf.format(Math.round(diffMs / YEAR_MS), "year");
}

export function formatPct(pct: number, locale: string): string {
  const percent = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value / 100);
  if (pct > 0 && pct < 1) return `<${percent(1, 0)}`;
  if (pct > 0 && pct < 100 && Math.round(pct) === 100) return percent(pct, 1);
  return percent(pct, 0);
}
