import type { TileJob } from "@/lib/tiler/client";
import type { TilesState } from "@/schemas/dataset";

export type TilesStatus = {
  state: "pending" | "done" | "failed" | "none";
  /** "counting" for the count probe, otherwise the tiler's stage. */
  stage?: string;
  progress?: TileJob["progress"] | null;
  /** When the tiler accepted the bake, ISO. */
  startedAt?: string;
};

export type ApiResponse = { success: boolean; error?: string };
export type RefreshResponse = ApiResponse & { tilesState?: TilesState | null };
