import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { probeElementCount } from "@/lib/overpass/count-probe";

vi.mock("@/lib/db", () => ({
  prisma: {
    dataset: {
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/overpass/count-probe", () => ({
  probeElementCount: vi.fn(),
}));

const tilerLog = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  createLogger: (context: string) =>
    context === "tiler" ? tilerLog : { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

// Tiler integration is additive and covered by its own tests — stub it here so
// this suite's prisma call-order assertions stay about the refresh queue.
vi.mock("@/lib/tiler/submit", () => ({
  submitTilesForDataset: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/lib/tiler/poll", () => ({
  pollPendingTileJobs: vi.fn(),
}));
import { pollPendingTileJobs } from "@/lib/tiler/poll";

vi.mock("@/lib/tiler/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tiler/client")>()),
  tilerEnabled: vi.fn(),
  pingTiler: vi.fn(),
}));
import { pingTiler, tilerEnabled } from "@/lib/tiler/client";

vi.mock("@/lib/tiler/deleted-dataset-files", () => ({ removeDeletedDatasetFiles: vi.fn() }));
import { removeDeletedDatasetFiles } from "@/lib/tiler/deleted-dataset-files";

vi.mock("@/lib/area-details", () => ({ refreshStoredAreaDetails: vi.fn() }));
import { refreshStoredAreaDetails } from "@/lib/area-details";
import { submitTilesForDataset } from "@/lib/tiler/submit";

import { Prisma } from "@prisma/client";
import { POST } from "../route";
import {
  CATALOG_FILTER,
  UNCATALOGED_FILTER,
} from "@/lib/dataset-catalog-filter";
import { DAY_MS, MINUTE_MS } from "@/lib/time";

const dataset = {
  id: "ds-1",
  areaId: 1,
  templateId: "tmpl-1",
  tilesState: "done",
  template: { overpassQuery: "[out:json]; rel(1); out;" },
  area: {},
};

const ELEMENT_COUNT = 60_000;
const CLEANUP_GRACE_MS = 30 * DAY_MS;

const call = () =>
  POST(
    new NextRequest("http://localhost/api/tasks/update-datasets", {
      method: "POST",
      headers: { authorization: "Bearer secret" },
    })
  );

// Every prisma.dataset.update call whose data matches the given predicate.
const updateCallsMatching = (predicate: (data: Record<string, unknown>) => boolean) =>
  vi.mocked(prisma.dataset.update).mock.calls.filter((c) =>
    predicate((c[0] as { data: Record<string, unknown> }).data)
  );

describe("POST /api/tasks/update-datasets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_ROUTE_SECRET = "secret";
    process.env.DATASET_UPDATE_LIMIT = "1";
    vi.mocked(prisma.dataset.findMany).mockResolvedValue([dataset] as never);
    vi.mocked(prisma.dataset.update).mockResolvedValue({} as never);
    vi.mocked(prisma.dataset.updateMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(prisma.dataset.deleteMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(pollPendingTileJobs).mockResolvedValue({
      checked: 0,
      completed: 0,
      failed: 0,
      stillPending: 0,
      errors: [],
    });
    vi.mocked(tilerEnabled).mockReturnValue(true);
    vi.mocked(pingTiler).mockResolvedValue(true);
    vi.mocked(submitTilesForDataset).mockResolvedValue({
      tilesJobId: "ds-1-100",
      tilesState: "pending",
      tilesError: null,
    });
    vi.mocked(probeElementCount).mockResolvedValue(ELEMENT_COUNT);
    vi.mocked(refreshStoredAreaDetails).mockResolvedValue({ lookups: 0, failed: 0, refreshed: 0 });
    vi.mocked(removeDeletedDatasetFiles).mockResolvedValue(0);
  });

  it("refreshes a dataset never attempted before the ones already attempted", async () => {
    await call();

    expect(prisma.dataset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { lastAttempted: { sort: "asc", nulls: "first" } },
          { updatedAt: "asc" },
        ],
      })
    );
  });

  it("claims the slot upfront (advances lastAttempted) even when the refresh fails", async () => {
    vi.mocked(probeElementCount).mockRejectedValueOnce(new Error("boom"));

    const res = await call();
    const body = await res.json();
    expect(body.data.failed).toBe(1);

    // Anti-jam guarantee: lastAttempted is advanced before any work, so a failing
    // dataset yields its queue slot instead of being re-picked forever.
    expect(
      updateCallsMatching((d) => d.lastAttempted instanceof Date && !("lastError" in d))
    ).toHaveLength(1);

    // Failure is recorded for admin review.
    expect(
      updateCallsMatching(
        (d) =>
          d.lastError === "boom" &&
          JSON.stringify(d.consecutiveFailures) === JSON.stringify({ increment: 1 })
      )
    ).toHaveLength(1);
  });

  it("selects rows by the retry ladder, not a flat daily cutoff", async () => {
    await call();

    const refreshWhere = vi.mocked(prisma.dataset.findMany).mock.calls[0][0]
      ?.where as { OR: Record<string, unknown>[] };
    expect(refreshWhere.OR).toContainEqual(
      expect.objectContaining({ consecutiveFailures: 1 })
    );
    expect(refreshWhere.OR).toContainEqual(
      expect.objectContaining({ lastAttempted: null })
    );
  });

  it("submits a bake sized by the count probe, writing nothing but the claim", async () => {
    const body = await (await call()).json();

    expect(body.data.successful).toBe(1);
    expect(submitTilesForDataset).toHaveBeenCalledWith("ds-1", ELEMENT_COUNT);
    expect(prisma.dataset.update).toHaveBeenCalledOnce();
    expect(
      updateCallsMatching((d) => d.lastAttempted instanceof Date)
    ).toHaveLength(1);
  });

  it("stores the count of a counting row whose probe was lost", async () => {
    vi.mocked(prisma.dataset.findMany).mockResolvedValue([
      { ...dataset, tilesState: "counting" },
    ] as never);

    const body = await (await call()).json();

    expect(body.data.successful).toBe(1);
    expect(updateCallsMatching((d) => d.dataCount === ELEMENT_COUNT)).toHaveLength(1);
    expect(submitTilesForDataset).toHaveBeenCalledWith("ds-1", ELEMENT_COUNT);
  });

  it("charges a failed bake submit to the counter, logged as kind submit", async () => {
    vi.mocked(submitTilesForDataset).mockResolvedValueOnce({
      tilesState: "failed",
      tilesError: "Tiler submit failed: 503",
    });

    const body = await (await call()).json();

    expect(body.data.failed).toBe(1);
    expect(body.data.errors).toEqual([
      { datasetId: "ds-1", kind: "submit", error: "Tiler submit failed: 503" },
    ]);
    expect(
      updateCallsMatching(
        (d) =>
          JSON.stringify(d.consecutiveFailures) === JSON.stringify({ increment: 1 })
      )
    ).toHaveLength(1);
  });

  it("skips the refresh and reports it when no tiler is configured", async () => {
    vi.mocked(tilerEnabled).mockReturnValue(false);

    const res = await call();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      tilerConfigured: false,
      tilerUnreachable: false,
      totalFound: 0,
    });
    expect(tilerLog.warn).toHaveBeenCalledOnce();
    expect(pingTiler).not.toHaveBeenCalled();
    expect(probeElementCount).not.toHaveBeenCalled();
    expect(prisma.dataset.update).not.toHaveBeenCalled();
  });

  it("skips the tick without touching any counter when the tiler is down", async () => {
    vi.mocked(pingTiler).mockResolvedValue(false);
    const res = await call();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      tilerConfigured: true,
      tilerUnreachable: true,
    });
    expect(tilerLog.warn).toHaveBeenCalledOnce();
    expect(probeElementCount).not.toHaveBeenCalled();
    expect(prisma.dataset.update).not.toHaveBeenCalled();
    // Reconcile of already-pending bakes still runs.
    expect(pollPendingTileJobs).toHaveBeenCalledOnce();
  });

  it("skips only the affected dataset (not the whole batch) when the upfront claim write fails", async () => {
    const other = { ...dataset, id: "ds-2" };
    vi.mocked(prisma.dataset.findMany).mockResolvedValue([dataset, other] as never);
    // First claim (ds-1) throws; every later update (ds-2 claim + success) resolves.
    vi.mocked(prisma.dataset.update)
      .mockRejectedValueOnce(new Error("db blip"))
      .mockResolvedValue({} as never);

    const res = await call();
    const body = await res.json();

    // The run still completes (no 500) and the second dataset is processed.
    expect(res.status).toBe(200);
    expect(body.data.successful).toBe(1);
    // The skipped dataset is counted, so the totals reconcile.
    expect(body.data.failed).toBe(1);
    expect(body.data.successful + body.data.failed).toBe(body.data.totalFound);
  });

  it("refreshes only cataloged datasets (catalog filter in the refresh query)", async () => {
    await call();

    const refreshWhere = vi.mocked(prisma.dataset.findMany).mock.calls[0][0]
      ?.where;
    expect(refreshWhere).toEqual(expect.objectContaining(CATALOG_FILTER));
  });

  it("skips datasets on retired templates", async () => {
    await call();

    const refreshWhere = vi.mocked(prisma.dataset.findMany).mock.calls[0][0]
      ?.where;
    expect(refreshWhere).toMatchObject({ template: { deprecatesAt: null } });
  });

  it("without a tiler, deletes only the uncataloged rows past the grace period", async () => {
    vi.mocked(tilerEnabled).mockReturnValue(false);
    vi.mocked(prisma.dataset.findMany).mockResolvedValueOnce([
      { id: "stale-1", cityName: "X" },
    ] as never);
    vi.mocked(prisma.dataset.deleteMany).mockResolvedValue({
      count: 1,
    } as never);

    const res = await call();
    const body = await res.json();

    const cleanupWhere = vi.mocked(prisma.dataset.findMany).mock.calls[0][0]
      ?.where as Record<string, unknown>;
    expect(cleanupWhere).toEqual({
      ...UNCATALOGED_FILTER,
      OR: [{ createdAt: { lt: expect.any(Date) } }],
    });
    expect(prisma.dataset.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["stale-1"] }, ...cleanupWhere },
    });
    expect(body.data.cleanup.deleted).toBe(1);
  });

  it("also deletes uncataloged rows left without a map", async () => {
    vi.mocked(prisma.dataset.findMany)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ id: "no-map-1", cityName: "X" }] as never);

    await call();

    const cleanupWhere = vi.mocked(prisma.dataset.findMany).mock.calls[1][0]
      ?.where as Record<string, unknown>;
    expect(cleanupWhere).toEqual({
      ...UNCATALOGED_FILTER,
      OR: [
        { createdAt: { lt: expect.any(Date) } },
        { tilesServedJobId: null, tilesState: null, dataCount: { gt: 0 } },
      ],
    });
    expect(prisma.dataset.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["no-map-1"] }, ...cleanupWhere },
    });
    const [grace] = cleanupWhere.OR as Prisma.DatasetWhereInput[];
    const cutoff = (grace.createdAt as { lt: Date }).lt.getTime();
    const cutoffAge = Date.now() - cutoff;
    expect(cutoffAge).toBeGreaterThanOrEqual(CLEANUP_GRACE_MS);
    expect(cutoffAge).toBeLessThan(CLEANUP_GRACE_MS + MINUTE_MS);
  });

  it("skips the delete when nothing is stale", async () => {
    vi.mocked(prisma.dataset.findMany).mockResolvedValue([] as never);

    const res = await call();
    const body = await res.json();

    expect(prisma.dataset.deleteMany).not.toHaveBeenCalled();
    expect(body.data.cleanup.deleted).toBe(0);
  });

  it("removes the files of Datasets deleted by earlier runs and reports the count", async () => {
    vi.mocked(removeDeletedDatasetFiles).mockResolvedValue(6);

    const body = await (await call()).json();

    expect(body.data.cleanup.filesRemoved).toBe(6);
    expect(vi.mocked(removeDeletedDatasetFiles).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(prisma.dataset.deleteMany).mock.invocationCallOrder[0]
    );
  });

  it("reconciles pending tile jobs on the tick and reports the results", async () => {
    vi.mocked(prisma.dataset.findMany).mockResolvedValue([] as never);
    vi.mocked(pollPendingTileJobs).mockResolvedValue({
      checked: 3,
      completed: 2,
      failed: 1,
      stillPending: 0,
      errors: [],
    });

    const res = await call();
    const body = await res.json();

    expect(pollPendingTileJobs).toHaveBeenCalledOnce();
    expect(body.data.tiles).toEqual({
      checked: 3,
      completed: 2,
      failed: 1,
      stillPending: 0,
      errors: [],
    });
  });

  it("refreshes stored Area details on every run, tiler or not, and reports the counts", async () => {
    vi.mocked(tilerEnabled).mockReturnValue(false);
    vi.mocked(refreshStoredAreaDetails).mockResolvedValue({ lookups: 2, failed: 1, refreshed: 50 });

    const body = await (await call()).json();

    expect(refreshStoredAreaDetails).toHaveBeenCalledOnce();
    expect(body.data.areaDetails).toEqual({ lookups: 2, failed: 1, refreshed: 50 });
  });

  it("returns 401 without the cron secret", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/tasks/update-datasets", {
        method: "POST",
      })
    );
    expect(res.status).toBe(401);
    expect(prisma.dataset.findMany).not.toHaveBeenCalled();
  });
});
