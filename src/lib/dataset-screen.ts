import type { Dataset, Prisma } from "@prisma/client";
import { isTooLarge, NOT_TOO_LARGE } from "@/lib/dataset-retry";
import { tilerEnabled } from "@/lib/tiler/client";
import type { TilesState } from "@/schemas/dataset";

const WAIT_SCREENS = ["counting", "countFailed", "baking", "failed"] as const;

export type WaitScreen = (typeof WAIT_SCREENS)[number];
export type DatasetScreen = WaitScreen | "map" | "empty" | "tooLarge";
export type TilesBadge = "processing" | "failed" | null;

export const SCREEN_SELECT = {
  tilesState: true,
  tilesServedJobId: true,
  tilesError: true,
  dataCount: true,
  consecutiveFailures: true,
} satisfies Prisma.DatasetSelect;

export type ScreenRow = Omit<Pick<Dataset, keyof typeof SCREEN_SELECT>, "tilesState"> & {
  tilesState: TilesState | null;
};

// A probe timeout becomes a Verdict and the bake goes ahead, so only other errors land on countFailed.
export function datasetScreen(row: ScreenRow): DatasetScreen {
  if (row.tilesServedJobId) return "map";
  // Without a tiler nothing bakes, so only the count decides
  if (tilerEnabled()) {
    switch (row.tilesState) {
      case "counting":
        return row.consecutiveFailures > 0 ? "countFailed" : "counting";
      case "pending":
        return "baking";
      case "failed":
        return isTooLarge(row.tilesError) ? "tooLarge" : "failed";
    }
  }
  return row.dataCount === 0 ? "empty" : "map";
}

export function isWaitScreen(screen: DatasetScreen): screen is WaitScreen {
  return (WAIT_SCREENS as readonly DatasetScreen[]).includes(screen);
}

export function isCountScreen(screen: DatasetScreen): boolean {
  return screen === "counting" || screen === "countFailed";
}

export function isFailedScreen(screen: DatasetScreen): boolean {
  return screen === "failed" || screen === "countFailed" || screen === "tooLarge";
}

export function tilesBadge(screen: DatasetScreen): TilesBadge {
  if (isFailedScreen(screen)) return "failed";
  return isWaitScreen(screen) ? "processing" : null;
}

// Unlike datasetScreen, counts unbaked rows with features: the cleanup drops them so a visit recreates them as bakes
export const NO_ARCHIVE_WHERE = {
  tilesServedJobId: null,
  AND: [NOT_TOO_LARGE],
  OR: [{ tilesState: "failed" }, { tilesState: null, dataCount: { gt: 0 } }],
} satisfies Prisma.DatasetWhereInput;
