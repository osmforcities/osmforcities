import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getTileJob } from "@/lib/tiler/client";
import { reconcileDataset } from "@/lib/tiler/poll";
import { resumeCountProbeIfDue } from "@/lib/dataset-count-probe";
import {
  datasetScreen,
  isCountScreen,
  isFailedScreen,
  SCREEN_SELECT,
} from "@/lib/dataset-screen";
import type { TilesStatus } from "@/types/api";
import { withTilesState } from "@/schemas/dataset";
import { createLogger } from "@/lib/logger";

const log = createLogger("api/datasets/tiles-status");

// Browsers cannot reach the tiler; a done bake is reconciled here so the open page gets its map at once.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const row = await prisma.dataset.findUnique({
    where: { id },
    select: {
      ...SCREEN_SELECT,
      id: true,
      tilesJobId: true,
      lastAttempted: true,
    },
  });
  if (!row) {
    return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
  }
  const dataset = withTilesState(row);

  // Raw tiler errors stay operator-only: the page reads them server-side.
  const failed: TilesStatus = { state: "failed" };

  const screen = datasetScreen(dataset);
  if (isCountScreen(screen)) {
    return NextResponse.json<TilesStatus>(
      (await resumeCountProbeIfDue(dataset))
        ? { state: "pending", stage: "counting" }
        : failed
    );
  }
  if (screen === "map") return NextResponse.json<TilesStatus>({ state: "done" });
  if (isFailedScreen(screen)) return NextResponse.json<TilesStatus>(failed);
  if (screen === "empty" || !dataset.tilesJobId) return NextResponse.json<TilesStatus>({ state: "none" });

  try {
    const job = await getTileJob(dataset.tilesJobId);
    const result = await reconcileDataset(
      { id: dataset.id, tilesJobId: dataset.tilesJobId },
      job
    );
    if (result.outcome === "completed") return NextResponse.json<TilesStatus>({ state: "done" });
    if (result.outcome === "failed") return NextResponse.json<TilesStatus>(failed);
    return NextResponse.json<TilesStatus>({
      state: "pending",
      stage: job?.state,
      progress: job?.progress ?? null,
      startedAt: job?.startedAt,
    });
  } catch (error) {
    // Tiler unreachable or pull hiccup: stay pending, the wait page keeps polling
    log.error("Error fetching tiles status", { datasetId: id, error });
    return NextResponse.json<TilesStatus>({ state: "pending" });
  }
}
