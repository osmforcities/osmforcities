import { unlink } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { createLogger } from "@/lib/logger";
import { listTilesDir, TILE_FILE_SUFFIXES, tilesDir } from "./client";

const log = createLogger("tiler");

const CUID_JOB_ID_RE = /^(c[a-z0-9]{24})-\d+$/;

function datasetIdOf(fileName: string): string | undefined {
  const suffix = TILE_FILE_SUFFIXES.find((s) => fileName.endsWith(s));
  if (!suffix) return undefined;
  return CUID_JOB_ID_RE.exec(fileName.slice(0, -suffix.length))?.[1];
}

export async function removeDeletedDatasetFiles(): Promise<number> {
  const names = await listTilesDir();
  const datasets = await prisma.dataset.findMany({ select: { id: true } });
  const existingIds = new Set(datasets.map((d) => d.id));

  let count = 0;
  for (const name of names) {
    const datasetId = datasetIdOf(name);
    if (!datasetId || existingIds.has(datasetId)) continue;
    try {
      await unlink(path.join(tilesDir(), name));
      count++;
    } catch (error) {
      log.error("Failed to remove a deleted Dataset's file", { name, error });
    }
  }
  if (count > 0) log.info("Removed files of deleted Datasets", { count });
  return count;
}
