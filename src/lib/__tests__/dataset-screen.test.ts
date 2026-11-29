import { describe, it, expect } from "vitest";
import type { TilesState } from "@prisma/client";
import {
  datasetScreen,
  FAILED_SCREEN_WHERE,
  MAP_SCREEN_WHERE,
  type DatasetScreen,
  type ScreenRow,
} from "../dataset-screen";

const base: ScreenRow = {
  tilesState: null,
  tilesServedJobId: null,
  tilesError: null,
  dataCount: 0,
  consecutiveFailures: 0,
};

const served = { tilesServedJobId: "ds-1-3", dataCount: 12 };

const cases: [string, Partial<ScreenRow>, DatasetScreen][] = [
  ["count probe running", { tilesState: "counting" }, "counting"],
  [
    "count probe failed with a non-timeout error",
    { tilesState: "counting", consecutiveFailures: 1 },
    "countFailed",
  ],
  ["first bake pending", { tilesState: "pending", dataCount: 12 }, "baking"],
  [
    "first bake failed",
    { tilesState: "failed", dataCount: 12, tilesError: "Tiler submit failed: 500" },
    "failed",
  ],
  [
    "first bake refused as too large",
    { tilesState: "failed", tilesError: "too_large: out of memory" },
    "tooLarge",
  ],
  ["count found nothing", { tilesState: null, dataCount: 0 }, "empty"],
  [
    "features but never baked",
    { tilesState: null, dataCount: 12 },
    "failed",
  ],
  [
    "bake done but no archive served, nothing counted",
    { tilesState: "done", dataCount: 0 },
    "empty",
  ],
  [
    "bake done but no archive served, features counted",
    { tilesState: "done", dataCount: 12 },
    "failed",
  ],
  ["served archive", { ...served, tilesState: "done" }, "map"],
  ["rebuild pending", { ...served, tilesState: "pending" }, "map"],
  [
    "rebuild failed, even as too large",
    { ...served, tilesState: "failed", tilesError: "too_large: refused" },
    "map",
  ],
];

describe("datasetScreen", () => {
  it.each(cases)("%s", (_name, row, screen) => {
    expect(datasetScreen({ ...base, ...row })).toBe(screen);
  });

  it("covers every tiles state with and without a served archive", () => {
    const states: (TilesState | null)[] = [null, "counting", "pending", "done", "failed"];
    for (const tilesState of states) {
      expect(datasetScreen({ ...base, ...served, tilesState })).toBe("map");
      expect(datasetScreen({ ...base, tilesState })).not.toBe("map");
    }
  });
});

describe("screen filters", () => {
  it("selects map rows by their served archive", () => {
    expect(MAP_SCREEN_WHERE).toEqual({ tilesServedJobId: { not: null } });
  });

  it("selects failed rows: no archive, not too large, nothing in flight", () => {
    expect(FAILED_SCREEN_WHERE).toEqual({
      tilesServedJobId: null,
      AND: [
        {
          OR: [
            { tilesError: null },
            { NOT: { tilesError: { startsWith: "too_large:" } } },
          ],
        },
      ],
      OR: [{ tilesState: "failed" }, { tilesState: null, dataCount: { gt: 0 } }],
    });
  });
});
