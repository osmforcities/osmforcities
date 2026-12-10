import { createWriteStream } from "node:fs";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { access, mkdir, readdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Dataset } from "@prisma/client";
import type { TilesState } from "@/schemas/dataset";
import { AGE_BUCKET_DAYS } from "@/lib/feature-age";
import { DATASET_CAP_BYTES } from "@/lib/constants";
import { createLogger } from "@/lib/logger";
import { SECOND_MS, MINUTE_MS } from "@/lib/time";

const log = createLogger("tiler");

// Client for the overpass-pmtiler service (see overpass-pmtiler/API.md)

export type TileJobState =
  | "queued"
  | "fetching"
  | "converting"
  | "baking"
  | "done"
  | "failed";

export type TileJob = {
  id: string;
  state: TileJobState;
  startedAt?: string;
  error?: string;
  errorKind?: string;
  /** Present only while a stage runs: {stage, bytes|pct|features|total}. */
  progress?: {
    stage: string;
    bytes?: number;
    pct?: number;
    features?: number;
    total?: number;
  };
};

/** tilesJobId and tilesError are Pick'd from the Prisma model so they cannot drift from the schema. */
export type TilesColumns = Partial<
  Pick<Dataset, "tilesJobId" | "tilesError"> & { tilesState: TilesState | null }
>;

const REQUEST_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 10 * MINUTE_MS;

// Overpass budgets for over-cap (tiles-only) jobs, in the units the tiler's
// settings block expects: maxsize in bytes, timeout in seconds.
//
// maxsize bounds the query's working set during area evaluation, not the size
// of the response, so it is sized from what the Overpass instance accepts
// rather than from the dataset. Both values are tuned to the instance we run
// against and sit well inside its measured ceiling; retune them against the
// probe numbers in docs/features/large-datasets.md.
export const LARGE_JOB_MAXSIZE_BYTES = 1024 * 1024 * 1024; // 1 GiB
export const LARGE_JOB_TIMEOUT_SECONDS = 1800; // 30 minutes

export type TileJobOptions = {
  maxsize?: number;
  timeout?: number;
  formats?: "geojson"[];
};

function tilerUrl(): string | null {
  return process.env.TILER_URL || null;
}

// Fail fast with a clear error instead of fetching "null/jobs/..." if a
// caller forgets the tilerEnabled() gate.
function requireTilerUrl(): string {
  const url = tilerUrl();
  if (!url) throw new Error("TILER_URL is not set (tiler integration disabled)");
  return url;
}

export function tilerEnabled(): boolean {
  return tilerUrl() !== null;
}

export function tilesDir(): string {
  return process.env.TILES_DIR || "./data/tiles";
}

// The tiler's own id rule (see overpass-pmtiler ID_RE): its charset plus the
// "."/".." exclusion — those match the charset but are dangerous as path
// segments. Enforced on the consumer side too so an id read back from the DB
// or the tiler can never traverse out of TILES_DIR.
const JOB_ID_RE = /^(?!\.\.?$)[A-Za-z0-9._-]{1,128}$/;

function requireValidJobId(id: string): string {
  if (!JOB_ID_RE.test(id)) throw new Error(`Invalid tile job id: ${id}`);
  return id;
}

/** Tiler job ids must match JOB_ID_RE; cuid + epoch does. */
export function newTileJobId(datasetId: string): string {
  return `${datasetId}-${Math.floor(Date.now() / SECOND_MS)}`;
}

async function submitTileJob(
  input: { id: string; query: string; filterableTags?: string[] } & TileJobOptions
): Promise<void> {
  const response = await fetch(`${requireTilerUrl()}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...input,
      // Stats then carry the legend's age counts (over-cap rows hold no features)
      ageBandsDays: AGE_BUCKET_DAYS,
      // The download's features then carry user and timestamp
      keepMeta: true,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  // 202 = accepted, 200 = idempotent resubmit of a known id; both fine.
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Tiler submit failed: ${response.status} ${body}`.trim());
  }
}

/** null when the job is unknown (404 — swept or never submitted). */
export async function getTileJob(id: string): Promise<TileJob | null> {
  const response = await fetch(`${requireTilerUrl()}/jobs/${requireValidJobId(id)}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Tiler job lookup failed: ${response.status}`);
  }
  return (await response.json()) as TileJob;
}

const PING_TIMEOUT_MS = 10_000;

// When the first failed ping of the current outage happened; null while up.
// On globalThis so the cron route and the health route share one clock even
// if the bundler gives each its own copy of this module.
// ponytail: in-process, so a restart resets the outage clock and delays the
// health alarm; persist it if the app ever runs more than one Node process.
const outage = globalThis as unknown as { tilerDownSince?: number | null };

/** One GET /status; any error or non-2xx reads as down. Records the outage. */
export async function pingTiler(now: number = Date.now()): Promise<boolean> {
  let up = false;
  try {
    const response = await fetch(`${requireTilerUrl()}/status`, {
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    up = response.ok;
  } catch {
    up = false;
  }
  if (up) outage.tilerDownSince = null;
  else outage.tilerDownSince ??= now;
  return up;
}

/** How long the tiler has been failing pings; 0 while up. */
export function tilerDownForMs(now: number = Date.now()): number {
  const since = outage.tilerDownSince;
  return since == null ? 0 : now - since;
}

class DownloadOverCapError extends Error {}

async function downloadToFile(
  url: string,
  destination: string,
  maxBytes = Infinity
): Promise<void> {
  // Generous ceiling (archives are tens of MB): a slow pull finishes, a
  // stalled one aborts — the signal also rejects the body stream mid-pipe,
  // so a wedged connection can never hang the poll tick forever.
  const response = await fetch(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Tiler download failed: ${response.status} for ${url}`);
  }
  // Temp file + rename so a crashed pull never leaves a partial archive
  // where the serving route would find it. The temp name is unique per
  // invocation: concurrent pulls of the same job (cron racing the
  // tiles-status route) must never interleave writes into one file — each
  // streams its own temp and the atomic renames land identical content.
  const temp = path.join(
    path.dirname(destination),
    `.tmp-${randomUUID()}-${path.basename(destination)}`
  );
  // Opened up front: a body failing before an async open completes would
  // otherwise create the temp file after the cleanup below has run
  const out = createWriteStream(temp);
  await once(out, "ready");
  try {
    await pipeline(
      Readable.fromWeb(response.body as import("stream/web").ReadableStream),
      async function* (source: AsyncIterable<Buffer>) {
        let bytes = 0;
        for await (const chunk of source) {
          bytes += chunk.byteLength;
          if (bytes > maxBytes) throw new DownloadOverCapError(url);
          yield chunk;
        }
      },
      out
    );
  } catch (error) {
    await unlink(temp).catch(() => {}); // don't let a partial temp linger
    throw error;
  }
  await rename(temp, destination);
}

/**
 * Pull output.pmtiles, stats.json and, when the bake has one under the
 * download cap, data.geojson for a done job into TILES_DIR as
 * `{jobId}.pmtiles` / `{jobId}.stats.json` / `{jobId}.geojson`.
 */
export async function downloadTileOutputs(id: string): Promise<void> {
  requireValidJobId(id); // the id becomes a filename in TILES_DIR
  const dir = tilesDir();
  await mkdir(dir, { recursive: true });
  await downloadToFile(
    `${requireTilerUrl()}/jobs/${id}/output.pmtiles`,
    path.join(dir, `${id}.pmtiles`)
  );
  await downloadToFile(
    `${requireTilerUrl()}/jobs/${id}/stats.json`,
    path.join(dir, `${id}.stats.json`)
  );
  const geojsonUrl = `${requireTilerUrl()}/jobs/${id}/data.geojson`;
  const head = await fetch(geojsonUrl, {
    method: "HEAD",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  // Over-cap bakes do not request it, and tilers without formats have no such route
  if (head.status === 404) return;
  if (!head.ok) {
    throw new Error(`Tiler GeoJSON lookup failed: ${head.status}`);
  }
  try {
    // The submit's cap check is a per-element estimate; the bytes are the real cap
    await downloadToFile(geojsonUrl, path.join(dir, `${id}.geojson`), DATASET_CAP_BYTES);
  } catch (error) {
    if (!(error instanceof DownloadOverCapError)) throw error;
  }
}

export async function pulledGeojsonPath(
  jobId: string | null
): Promise<string | null> {
  if (!jobId) return null;
  const file = path.join(tilesDir(), `${requireValidJobId(jobId)}.geojson`);
  try {
    await access(file);
    return file;
  } catch {
    return null;
  }
}

/** Ack a pulled job so the tiler frees its spool. 404 (already swept) is fine. */
export async function ackTileJob(id: string): Promise<void> {
  const response = await fetch(`${requireTilerUrl()}/jobs/${requireValidJobId(id)}`, {
    method: "DELETE",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Tiler ack failed: ${response.status}`);
  }
}

/**
 * Delete this dataset's archives beyond the two newest (current + previous,
 * so a rollback target stays on disk). Runs only right after the served
 * pointer moves to the bake that just landed, so the served archive is always
 * the newest and never pruned. Filenames embed the submit epoch, so
 * lexicographic-by-epoch sorting is chronological.
 */
export async function pruneTileArchives(datasetId: string): Promise<void> {
  let names: string[];
  try {
    names = await readdir(tilesDir());
  } catch (error) {
    // Missing dir just means nothing to prune; anything else (permissions,
    // I/O) is worth a log line now that this runs on the cron loop.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      log.error("Tile archive prune failed to read tiles dir", { tilesDir: tilesDir(), error });
    }
    return;
  }
  const epochs = names
    .filter((n) => n.startsWith(`${datasetId}-`) && n.endsWith(".pmtiles"))
    .map((n) => n.slice(datasetId.length + 1, -".pmtiles".length))
    .filter((e) => /^\d+$/.test(e))
    .sort((a, b) => Number(b) - Number(a));
  for (const epoch of epochs.slice(2)) {
    for (const suffix of [".pmtiles", ".stats.json", ".geojson"]) {
      await unlink(path.join(tilesDir(), `${datasetId}-${epoch}${suffix}`)).catch(
        () => {}
      );
    }
  }
}

/** Never throws: a tiler outage lands in the returned tilesState/tilesError and the next refresh resubmits. */
export async function submitTilesColumns(
  datasetId: string,
  query: string,
  filterableTags: string[],
  options?: TileJobOptions
): Promise<TilesColumns> {
  if (!tilerEnabled()) return {};
  const id = newTileJobId(datasetId);
  try {
    await submitTileJob({ id, query, filterableTags, ...options });
    return { tilesJobId: id, tilesState: "pending", tilesError: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("Bake submit failed", { datasetId, error: message });
    return { tilesState: "failed", tilesError: message };
  }
}
