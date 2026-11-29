import { Dataset } from "@prisma/client";
import type { FilterDimension } from "@/lib/filter-dimensions";
import type { GeometryMix, TagCount } from "@/schemas/dataset";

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
  const absSec = Math.abs(diffMs / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style });

  if (absSec < 60) return rtf.format(Math.round(diffMs / 1000), "second");
  if (absSec < 3600) return rtf.format(Math.round(diffMs / 60000), "minute");
  if (absSec < 86400) return rtf.format(Math.round(diffMs / 3600000), "hour");
  if (absSec < 2592000) return rtf.format(Math.round(diffMs / 86400000), "day");
  if (absSec < 31536000) return rtf.format(Math.round(diffMs / 2592000000), "month");
  return rtf.format(Math.round(diffMs / 31536000000), "year");
}

export function formatPct(pct: number, locale: string): string {
  const percent = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value / 100);
  if (pct > 0 && pct < 1) return `<${percent(1, 0)}`;
  if (pct > 0 && pct < 100 && Math.round(pct) === 100) return percent(pct, 1);
  return percent(pct, 0);
}
