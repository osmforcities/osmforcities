import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { mkdtemp, rm, writeFile, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DATASET_CAP_BYTES } from "@/lib/constants";
import {
  tilerEnabled,
  newTileJobId,
  getTileJob,
  pingTiler,
  tilerDownForMs,
  downloadTileOutputs,
  pulledGeojsonPath,
  submitTilesColumns,
  pruneTileArchives,
  LARGE_JOB_MAXSIZE_BYTES,
  LARGE_JOB_TIMEOUT_SECONDS,
} from "@/lib/tiler/client";

const tilerLog = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  createLogger: (context: string) => (context === "tiler" ? tilerLog : { error: vi.fn(), warn: vi.fn() }),
}));

beforeEach(() => {
  vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
  tilerLog.error.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("tilerEnabled", () => {
  it("is off when TILER_URL is unset", () => {
    vi.stubEnv("TILER_URL", "");
    expect(tilerEnabled()).toBe(false);
  });

  it("is on when TILER_URL is set", () => {
    expect(tilerEnabled()).toBe(true);
  });
});

describe("newTileJobId", () => {
  it("is datasetId plus epoch seconds, within the tiler's id charset", () => {
    const id = newTileJobId("cmabc123");
    expect(id).toMatch(/^cmabc123-\d{10}$/);
    expect(id).toMatch(/^[A-Za-z0-9._-]{1,128}$/);
  });
});

describe("downloadTileOutputs", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "tiles-test-"));
    vi.stubEnv("TILES_DIR", dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const GEOJSON = '{"type":"FeatureCollection","features":[]}';

  // A tiler serving every output; the overrides answer for one file
  const stubTiler = (overrides: Record<string, Response> = {}) => {
    const fetchMock = vi.fn(async (url: string) => {
      const file = url.split("/").pop() as string;
      return overrides[file] ?? new Response(file === "data.geojson" ? GEOJSON : file);
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("copies the archive, the stats and the GeoJSON, one GET each", async () => {
    const fetchMock = stubTiler();

    await downloadTileOutputs("d1-1");

    expect((await readdir(dir)).sort()).toEqual([
      "d1-1.geojson",
      "d1-1.pmtiles",
      "d1-1.stats.json",
    ]);
    expect(await readFile(path.join(dir, "d1-1.geojson"), "utf8")).toBe(GEOJSON);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("copies no GeoJSON when the job has none", async () => {
    stubTiler({ "data.geojson": new Response(null, { status: 404 }) });

    await downloadTileOutputs("d1-1");

    expect((await readdir(dir)).sort()).toEqual(["d1-1.pmtiles", "d1-1.stats.json"]);
  });

  it("throws on a missing archive", async () => {
    stubTiler({ "output.pmtiles": new Response(null, { status: 404 }) });

    await expect(downloadTileOutputs("d1-1")).rejects.toThrow("404");
  });

  it("throws on a GeoJSON error other than missing", async () => {
    stubTiler({ "data.geojson": new Response(null, { status: 500 }) });

    await expect(downloadTileOutputs("d1-1")).rejects.toThrow("500");
  });

  it("copies no GeoJSON over the download cap, whatever its headers say", async () => {
    // No Content-Length, as a chunked response sends: the bytes are the check
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    stubTiler({ "data.geojson": new Response(endless) });

    await downloadTileOutputs("d1-1");

    expect((await readdir(dir)).sort()).toEqual(["d1-1.pmtiles", "d1-1.stats.json"]);
    expect(pulled * 1024 * 1024).toBeLessThan(DATASET_CAP_BYTES + 4 * 1024 * 1024);
  });

  it("throws on a failed GeoJSON copy and leaves no file behind", async () => {
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"type":'));
        controller.error(new Error("connection reset"));
      },
    });
    stubTiler({ "data.geojson": new Response(broken) });

    await expect(downloadTileOutputs("d1-1")).rejects.toThrow("connection reset");

    expect((await readdir(dir)).sort()).toEqual(["d1-1.pmtiles", "d1-1.stats.json"]);
  });
});

describe("pulledGeojsonPath", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "tiles-test-"));
    vi.stubEnv("TILES_DIR", dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("is the bake's file when it was pulled, null otherwise", async () => {
    await writeFile(path.join(dir, "d1-1.geojson"), "{}");

    expect(await pulledGeojsonPath("d1-1")).toBe(path.join(dir, "d1-1.geojson"));
    expect(await pulledGeojsonPath("d1-2")).toBeNull();
    expect(await pulledGeojsonPath(null)).toBeNull();
  });
});

describe("getTileJob", () => {
  it("returns the job record", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: "d1-1", state: "done" }),
      } as unknown as Response)
    );
    expect(await getTileJob("d1-1")).toEqual({ id: "d1-1", state: "done" });
  });

  it("returns null on 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404 } as Response)
    );
    expect(await getTileJob("d1-1")).toBeNull();
  });

  it("throws on other errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500 } as Response)
    );
    await expect(getTileJob("d1-1")).rejects.toThrow("500");
  });

  it("fails fast with a clear error when TILER_URL is unset", async () => {
    vi.stubEnv("TILER_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(getTileJob("d1-1")).rejects.toThrow("TILER_URL is not set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects ids outside the tiler charset before any fetch or path use", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const bad of ["../escape", "a/b", "..", ".", "", "x".repeat(129)]) {
      await expect(getTileJob(bad)).rejects.toThrow("Invalid tile job id");
      await expect(downloadTileOutputs(bad)).rejects.toThrow(
        "Invalid tile job id"
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("pingTiler", () => {
  it("is up on a 200 from /status and clears the outage clock", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await pingTiler(1_000)).toBe(false);

    fetchMock.mockResolvedValue({ ok: true, status: 200 } as Response);
    expect(await pingTiler(2_000)).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "http://127.0.0.1:8099/status",
      expect.anything()
    );
    expect(tilerDownForMs(3_000)).toBe(0);
  });

  it("measures the outage from the first failed ping", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 502 } as Response)
    );
    expect(await pingTiler(10_000)).toBe(false);
    expect(await pingTiler(20_000)).toBe(false);
    expect(tilerDownForMs(70_000)).toBe(60_000);
  });
});

describe("submitTilesColumns", () => {
  it("returns pending columns on a 202 submit", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 202 } as Response);
    vi.stubGlobal("fetch", fetchMock);

    const columns = await submitTilesColumns("d1", "[out:json];...", ["name"]);
    expect(columns.tilesState).toBe("pending");
    expect(columns.tilesJobId).toMatch(/^d1-\d+$/);
    expect(columns.tilesError).toBeNull();

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.id).toBe(columns.tilesJobId);
    expect(body.query).toBe("[out:json];...");
    expect(body.filterableTags).toEqual(["name"]);
    // The legend's age buckets, so tiles-only stats carry them too.
    expect(body.ageBandsDays).toEqual([7, 30, 90]);
    // Meta in the download's features
    expect(body.keepMeta).toBe(true);
    expect(body.maxsize).toBeUndefined();
    expect(body.timeout).toBeUndefined();
  });

  it("puts raised budgets in the submit body", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 202 } as Response);
    vi.stubGlobal("fetch", fetchMock);

    await submitTilesColumns("d1", "[out:json]", ["name"], {
      maxsize: LARGE_JOB_MAXSIZE_BYTES,
      timeout: LARGE_JOB_TIMEOUT_SECONDS,
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.maxsize).toBe(LARGE_JOB_MAXSIZE_BYTES);
    expect(body.timeout).toBe(LARGE_JOB_TIMEOUT_SECONDS);
  });

  it("puts the requested formats in the submit body", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 202 } as Response);
    vi.stubGlobal("fetch", fetchMock);

    await submitTilesColumns("d1", "[out:json]", ["name"], { formats: ["geojson"] });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.formats).toEqual(["geojson"]);
  });

  it("returns empty columns when the tiler is disabled", async () => {
    vi.stubEnv("TILER_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await submitTilesColumns("d1", "q", [])).toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws — an outage becomes failed columns", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    const columns = await submitTilesColumns("d1", "q", []);
    expect(columns.tilesState).toBe("failed");
    expect(columns.tilesError).toContain("ECONNREFUSED");
    expect(columns.tilesJobId).toBeUndefined();
  });
});

describe("pruneTileArchives", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "tiles-test-"));
    vi.stubEnv("TILES_DIR", dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("keeps the two newest archives per dataset, deletes the rest", async () => {
    for (const epoch of [100, 200, 300]) {
      await writeFile(path.join(dir, `d1-${epoch}.pmtiles`), "x");
      await writeFile(path.join(dir, `d1-${epoch}.stats.json`), "{}");
      await writeFile(path.join(dir, `d1-${epoch}.geojson`), "{}");
    }
    await writeFile(path.join(dir, "other-50.pmtiles"), "x");

    await pruneTileArchives("d1");

    const names = (await readdir(dir)).sort();
    expect(names).toEqual([
      "d1-200.geojson",
      "d1-200.pmtiles",
      "d1-200.stats.json",
      "d1-300.geojson",
      "d1-300.pmtiles",
      "d1-300.stats.json",
      "other-50.pmtiles",
    ]);
  });

  it("is a silent no-op when the tiles dir does not exist", async () => {
    vi.stubEnv("TILES_DIR", path.join(dir, "missing"));
    await expect(pruneTileArchives("d1")).resolves.toBeUndefined();
    expect(tilerLog.error).not.toHaveBeenCalled();
  });

  it("logs (but does not throw) on non-ENOENT readdir errors", async () => {
    // A file where the dir should be -> readdir fails with ENOTDIR.
    const notADir = path.join(dir, "not-a-dir");
    await writeFile(notADir, "x");
    vi.stubEnv("TILES_DIR", notADir);
    await expect(pruneTileArchives("d1")).resolves.toBeUndefined();
    expect(tilerLog.error).toHaveBeenCalledOnce();
  });
});
