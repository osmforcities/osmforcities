import { describe, it, expect } from "vitest";
import type { Feature } from "geojson";
import { AGE_TS_KEY, ageStep, featureTs, bakeClockS } from "../feature-age";
import { SECOND_MS } from "@/lib/time";

const DAY_S = 86_400;
const NOW_S = 1_700_000_000;

const tsDaysAgo = (days: number) => NOW_S - days * DAY_S;

describe("ageStep", () => {
  const values = {
    recent: "r",
    medium: "m",
    older: "o",
    "very-old": "v",
  };

  it("builds a step expression on _ts with ascending cutoffs at 90/30/7 days", () => {
    expect(ageStep(values, NOW_S)).toEqual([
      "step",
      ["number", ["get", AGE_TS_KEY], 0],
      "v",
      NOW_S - 90 * DAY_S,
      "o",
      NOW_S - 30 * DAY_S,
      "m",
      NOW_S - 7 * DAY_S,
      "r",
    ]);
  });

  it("buckets each boundary inclusively (<=7, <=30, <=90 days)", () => {
    // Evaluate the step expression by hand: last stop whose input <= ts wins
    const expr = ageStep(values, NOW_S) as unknown[];
    const evaluate = (ts: number | undefined) => {
      const input = typeof ts === "number" ? ts : 0;
      let result = expr[2];
      for (let i = 3; i < expr.length; i += 2) {
        if (input >= (expr[i] as number)) result = expr[i + 1];
      }
      return result;
    };

    expect(
      [-1, 0, 7, 7.001, 30, 30.001, 90, 90.001, 400].map((days) =>
        evaluate(tsDaysAgo(days))
      )
    ).toEqual(["r", "r", "r", "m", "m", "o", "o", "v", "v"]);
    expect(evaluate(undefined)).toBe("v");
  });

  it("paints everything very old before the first Bake lands", () => {
    expect(ageStep(values, null)).toBe("v");
  });

  it("collapses to the bare value when all buckets match", () => {
    expect(
      ageStep({ recent: 1, medium: 1, older: 1, "very-old": 1 }, NOW_S)
    ).toBe(1);
  });
});

describe("bakeClockS", () => {
  it("reads the Bake time in epoch seconds, as a Date or a cached ISO string", () => {
    const iso = "2026-11-29T12:00:00.000Z";
    expect(bakeClockS(new Date(iso))).toBe(Date.parse(iso) / SECOND_MS);
    expect(bakeClockS(iso)).toBe(Date.parse(iso) / SECOND_MS);
  });

  it("is null before the first Bake lands", () => {
    expect(bakeClockS(null)).toBeNull();
    expect(bakeClockS("not a date")).toBeNull();
  });
});

describe("featureTs", () => {
  const EDITED_ISO = "2024-06-15T10:30:00Z";
  const EDITED_S = Date.parse(EDITED_ISO) / SECOND_MS;
  const withProps = (properties: Record<string, unknown>): Feature => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [0, 0] },
    properties,
  });

  it("reads the stamped _ts first", () => {
    expect(
      featureTs(
        withProps({ [AGE_TS_KEY]: EDITED_S, "@timestamp": "2020-01-01T00:00:00Z" })
      )
    ).toBe(EDITED_S);
  });

  it("falls back to the tile hit's @timestamp", () => {
    expect(featureTs(withProps({ "@timestamp": EDITED_ISO }))).toBe(EDITED_S);
  });

  it("treats a bare timestamp as an OSM tag, not an edit time", () => {
    expect(featureTs(withProps({ timestamp: EDITED_ISO }))).toBeUndefined();
  });
});
