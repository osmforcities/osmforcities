import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { DEFAULT_LOCALE } from "@/i18n/constants";
import { resolveAreaName } from "@/lib/area-name";
import { REFRESH_INTERVAL_HOURS } from "@/lib/dataset-health";
import { RECENCY_BANDS } from "@/lib/dataset-recency";
import { SCREEN_SELECT } from "@/lib/dataset-screen";
import { readStats } from "@/lib/dataset-stats";
import { ODBL_URL, OSM_SOURCE } from "@/lib/dataset-structured-data";
import { prisma } from "@/lib/db";
import { createLogger } from "@/lib/logger";
import { showsStatsSignedOut } from "@/lib/public-datasets";
import { HOUR_MS, SECOND_MS } from "@/lib/time";
import { getDatasetUrl } from "@/lib/urls";
import { parseBbox } from "@/lib/utils";
import { withTilesState } from "@/schemas/dataset";

const logger = createLogger("api/datasets/stats");

const MIN_CACHE_SECONDS = 60;
const MAX_CACHE_SECONDS = 600;

const STATS_SELECT = {
  ...SCREEN_SELECT,
  id: true,
  templateId: true,
  areaId: true,
  isFeatured: true,
  bbox: true,
  lastChecked: true,
  lastEditedAt: true,
  stats: true,
  template: { select: { name: true } },
  area: { select: { name: true, names: true } },
} satisfies Prisma.DatasetSelect;

type StatsRow = Prisma.DatasetGetPayload<{ select: typeof STATS_SELECT }>;

function cacheSeconds(lastChecked: Date): number {
  const nextRefresh = lastChecked.getTime() + REFRESH_INTERVAL_HOURS * HOUR_MS;
  const untilRefresh = Math.floor((nextRefresh - Date.now()) / SECOND_MS);
  return Math.min(MAX_CACHE_SECONDS, Math.max(MIN_CACHE_SECONDS, untilRefresh));
}

function statsBody(row: StatsRow) {
  const stats = readStats(row);
  const mix = stats?.geometryMix;
  const bands = stats?.editRecencyBands;

  return {
    id: row.id,
    template: { id: row.templateId, name: row.template.name },
    area: { id: row.areaId, name: resolveAreaName(row.area, DEFAULT_LOCALE) },
    bbox: parseBbox(row.bbox),
    url: getDatasetUrl({ locale: DEFAULT_LOCALE, areaId: row.areaId, templateId: row.templateId }),
    lastChecked: row.lastChecked,
    lastEdited: row.lastEditedAt,
    featureCount: row.dataCount,
    editorsCount: stats?.editorsCount ?? null,
    changesetsCount: stats?.changesetsCount ?? null,
    tagCounts: stats?.tagCounts ?? null,
    geometryMix: mix
      ? {
          points: mix.points,
          lines: mix.lines,
          areas: mix.areas,
          lineKm: mix.lineKm,
          areaKm2: mix.areaKm2,
        }
      : null,
    editRecencyBands: bands
      ? Object.fromEntries(RECENCY_BANDS.map((band, i) => [band, bands[i]]))
      : null,
    license: ODBL_URL,
    source: OSM_SOURCE,
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const row = await prisma.dataset.findFirst({
      where: { id, isActive: true, template: { isActive: true, deprecatesAt: null } },
      select: STATS_SELECT,
    });
    if (!row?.lastChecked || !showsStatsSignedOut(withTilesState(row))) {
      return NextResponse.json(
        { error: "Not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(statsBody(row), {
      headers: { "Cache-Control": `public, max-age=${cacheSeconds(row.lastChecked)}` },
    });
  } catch (error) {
    logger.error("Reading dataset stats failed", { datasetId: id, error });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
