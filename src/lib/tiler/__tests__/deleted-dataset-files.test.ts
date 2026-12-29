import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { removeDeletedDatasetFiles } from "@/lib/tiler/deleted-dataset-files";

vi.mock("@/lib/db", () => ({ prisma: { dataset: { findMany: vi.fn() } } }));

const tilerLog = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/logger", () => ({ createLogger: () => tilerLog }));

const EXISTING = "cexisting0000000000000000";
const DELETED = "cdeleted00000000000000000";
const DELETED_LONG_AGO = "cdeletedlongago0000000000";
const CREATED_MEANWHILE = "ccreatedmeanwhile00000000";

const filesOf = (jobId: string) => [
  `${jobId}.geojson`,
  `${jobId}.pmtiles`,
  `${jobId}.stats.json`,
];

describe("removeDeletedDatasetFiles", () => {
  let dir: string;

  const addFiles = (names: string[]) =>
    Promise.all(names.map((name) => writeFile(path.join(dir, name), "x")));

  beforeEach(async () => {
    vi.clearAllMocks();
    dir = await mkdtemp(path.join(tmpdir(), "tiles-test-"));
    vi.stubEnv("TILES_DIR", dir);
    vi.mocked(prisma.dataset.findMany).mockResolvedValue([{ id: EXISTING }] as never);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it("removes every file of deleted Datasets and keeps those of existing ones", async () => {
    const kept = [...filesOf(`${EXISTING}-1700000000`), ...filesOf(`${EXISTING}-1700000100`)];
    await addFiles([
      ...kept,
      ...filesOf(`${DELETED}-1700000000`),
      ...filesOf(`${DELETED}-1700000100`),
      ...filesOf(`${DELETED_LONG_AGO}-1600000000`),
    ]);

    expect(await removeDeletedDatasetFiles()).toBe(9);

    expect((await readdir(dir)).sort()).toEqual(kept.sort());
    expect(tilerLog.info).toHaveBeenCalledWith(expect.any(String), { count: 9 });
  });

  it("reads the ids of all Datasets, unfiltered", async () => {
    await removeDeletedDatasetFiles();

    expect(prisma.dataset.findMany).toHaveBeenCalledExactlyOnceWith({ select: { id: true } });
  });

  it("keeps temp files and unknown names", async () => {
    const kept = [
      `.tmp-0b0e7c1e-1111-4222-8333-444444444444-${DELETED}-1700000000.pmtiles`,
      `${DELETED}-1700000000.pmtiles.bak`,
      `${DELETED}-latest.pmtiles`,
      `${DELETED}.pmtiles`,
      "backup-1700000000.geojson",
      "README.md",
    ];
    await addFiles(kept);

    expect(await removeDeletedDatasetFiles()).toBe(0);

    expect((await readdir(dir)).sort()).toEqual(kept.sort());
  });

  it("removes nothing when the database read fails", async () => {
    const files = filesOf(`${DELETED}-1700000000`);
    await addFiles(files);
    vi.mocked(prisma.dataset.findMany).mockRejectedValue(new Error("db down"));

    await expect(removeDeletedDatasetFiles()).rejects.toThrow("db down");

    expect((await readdir(dir)).sort()).toEqual(files);
  });

  it("keeps files that land while the ids are being read", async () => {
    const files = filesOf(`${CREATED_MEANWHILE}-1700000000`);
    vi.mocked(prisma.dataset.findMany).mockImplementation((async () => {
      await addFiles(files);
      return [{ id: EXISTING }];
    }) as never);

    expect(await removeDeletedDatasetFiles()).toBe(0);

    expect((await readdir(dir)).sort()).toEqual(files);
  });

  it("logs a failed removal and still removes the rest", async () => {
    const undeletable = `${DELETED}-1700000000.geojson`;
    await mkdir(path.join(dir, undeletable));
    await addFiles([`${DELETED}-1700000000.pmtiles`, `${DELETED}-1700000000.stats.json`]);

    expect(await removeDeletedDatasetFiles()).toBe(2);

    expect(await readdir(dir)).toEqual([undeletable]);
    expect(tilerLog.error).toHaveBeenCalledOnce();
  });

  it("is a silent no-op when the tiles dir does not exist", async () => {
    vi.stubEnv("TILES_DIR", path.join(dir, "missing"));

    expect(await removeDeletedDatasetFiles()).toBe(0);

    expect(tilerLog.error).not.toHaveBeenCalled();
  });
});
