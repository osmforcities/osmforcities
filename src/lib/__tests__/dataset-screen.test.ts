import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { TilesState } from "@/schemas/dataset";
import {
  datasetScreen,
  tilesBadge,
  type DatasetScreen,
  type ScreenRow,
  type TilesBadge,
} from "../dataset-screen";

beforeEach(() => {
  vi.stubEnv("TILER_URL", "http://127.0.0.1:8099");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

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
    "features but never baked draw from stored features",
    { tilesState: null, dataCount: 12 },
    "map",
  ],
  [
    "bake done but no archive served, nothing counted",
    { tilesState: "done", dataCount: 0 },
    "empty",
  ],
  [
    "bake done but no archive served, features counted",
    { tilesState: "done", dataCount: 12 },
    "map",
  ],
  ["served archive", { ...served, tilesState: "done" }, "map"],
  [
    "served archive, bake found nothing",
    { tilesServedJobId: "ds-1-3", tilesState: "done", dataCount: 0 },
    "empty",
  ],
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

describe("datasetScreen without a tiler", () => {
  const stuckCounting = { tilesState: "counting" as const, consecutiveFailures: 1 };

  it("shows a row whose probe never got past counting as empty", () => {
    vi.stubEnv("TILER_URL", "");
    expect(datasetScreen({ ...base, ...stuckCounting })).toBe("empty");
  });

  it("draws a row with features as a map", () => {
    vi.stubEnv("TILER_URL", "");
    expect(datasetScreen({ ...base, ...stuckCounting, dataCount: 12 })).toBe("map");
  });
});

describe("tilesBadge", () => {
  const badges: [DatasetScreen, TilesBadge][] = [
    ["map", null],
    ["empty", null],
    ["counting", "processing"],
    ["baking", "processing"],
    ["countFailed", "failed"],
    ["failed", "failed"],
    ["tooLarge", "failed"],
  ];

  it.each(badges)("%s shows %s", (screen, badge) => {
    expect(tilesBadge(screen)).toBe(badge);
  });
});
