import { describe, it, expect } from "vitest";
import { DatasetSchema, withTilesState } from "@/schemas/dataset";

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
