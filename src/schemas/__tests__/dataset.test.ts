import { describe, it, expect } from "vitest";
import {
  DatasetSchema,
  GeometryMixSchema,
  withTilesState,
} from "@/schemas/dataset";

describe("DatasetSchema.tilesState", () => {
  const shape = DatasetSchema.pick({ tilesState: true });

  it("is optional — card-shaped selects that don't fetch it still parse", () => {
    expect(shape.parse({})).toEqual({});
  });

  it("accepts a known state and null", () => {
    expect(shape.parse({ tilesState: "pending" })).toEqual({
      tilesState: "pending",
    });
    expect(shape.parse({ tilesState: null })).toEqual({ tilesState: null });
  });

  it("rejects a state the column cannot hold", () => {
    expect(shape.safeParse({ tilesState: "queued" }).success).toBe(false);
  });
});

describe("withTilesState", () => {
  it("keeps a known state and the rest of the row", () => {
    expect(withTilesState({ id: "ds-1", tilesState: "counting" })).toEqual({
      id: "ds-1",
      tilesState: "counting",
    });
    expect(withTilesState({ tilesState: null })).toEqual({ tilesState: null });
  });

  it("throws on a value the screen rule cannot place", () => {
    expect(() => withTilesState({ tilesState: "queued" })).toThrow();
  });
});

describe("GeometryMixSchema.cellOverlap", () => {
  const mix = { points: 2, lines: 0, areas: 91, lineKm: 0, areaKm2: 0.006 };

  it("is optional: older stats still parse", () => {
    expect(GeometryMixSchema.parse(mix)).toEqual(mix);
  });

  it("keeps the crowding numbers", () => {
    const cellOverlap = [[1024, 0.66], [512, 0.44]];
    expect(GeometryMixSchema.parse({ ...mix, cellOverlap }).cellOverlap).toEqual(cellOverlap);
  });

  it("rejects a negative share", () => {
    expect(GeometryMixSchema.safeParse({ ...mix, cellOverlap: [[1024, -0.1]] }).success).toBe(false);
  });
});
