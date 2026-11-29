import { describe, it, expect } from "vitest";
import { INTERACTIVE_LAYER_IDS, POLYGON_STROKE_LAYER_ID } from "../layer-ids";

describe("INTERACTIVE_LAYER_IDS", () => {
  it("lets the pointer hit a small polygon by its outline at city zoom", () => {
    expect(INTERACTIVE_LAYER_IDS).toContain(POLYGON_STROKE_LAYER_ID);
  });
});
