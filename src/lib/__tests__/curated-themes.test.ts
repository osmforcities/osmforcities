// src/lib/__tests__/curated-themes.test.ts

import { describe, it, expect } from "vitest";
import {
  buildCuratedThemesFromDimensions,
  buildAgeVisibilityFilter,
  buildTagVisibilityFilter,
  buildCuratedColorExpression,
  buildLegendRows,
  findOpeningTheme,
  numericValue,
  MIN_FALLBACK_DISTANCE,
  OTHER_CATEGORY,
  MISSING_CATEGORY,
  TOP_VALUES_COUNT,
  type CuratedTheme,
} from "../curated-themes";
import {
  NUMERIC_RAMP,
  colorDistance,
  rampColor,
  PALETTES,
  RANK_COLORS,
  TAG_VALUE_COLORS,
  YES_NO_COLORS,
} from "../map-palettes";
import type { FilterDimension } from "../filter-dimensions";

const tagDimension = (
  key: string,
  countDescValues: [value: string, count: number][],
  missing = 0
): FilterDimension => ({
  key,
  kind: "tag",
  values: countDescValues.map(([value, count]) => ({ value, count })),
  missing,
});

const themeFor = (key: string, countDescValues: [string, number][]) =>
  buildCuratedThemesFromDimensions([tagDimension(key, countDescValues)])[0];

const materialTheme = () =>
  themeFor("material", [
    ["asphalt", 2],
    ["gravel", 1],
  ]);

describe("numericValue", () => {
  it("reads plain numbers, decimals and negatives", () => {
    expect(numericValue("50")).toBe(50);
    expect(numericValue("1.5")).toBe(1.5);
    expect(numericValue("-2")).toBe(-2);
  });

  it("reads speeds with a unit in km/h", () => {
    expect(numericValue("50 km/h")).toBe(50);
    expect(numericValue("25 mph")).toBeCloseTo(40.2, 1);
    expect(numericValue("10 knots")).toBeCloseTo(18.5, 1);
  });

  it("returns null for words", () => {
    expect(numericValue("walk")).toBeNull();
    expect(numericValue("yes")).toBeNull();
  });
});

describe("buildCuratedThemesFromDimensions — numeric ramp", () => {
  const colorsInOrder = (theme: CuratedTheme) =>
    theme.topValues.map((v) => theme.colorMap.get(v.value.toLowerCase()));

  it("orders numeric values ascending and colors them light to dark along the ramp", () => {
    const theme = themeFor("capacity", [
      ["10", 3],
      ["2", 2],
      ["5", 1],
    ]);

    expect(theme.presorted).toBe(true);
    expect(theme.topValues.map((v) => v.value)).toEqual(["2", "5", "10"]);
    expect(colorsInOrder(theme)).toEqual([rampColor(0), rampColor(3 / 8), rampColor(1)]);
  });

  it("places each value by where it sits between the smallest and largest", () => {
    const theme = themeFor("maxspeed", [
      ["30", 13018],
      ["50", 1460],
      ["20", 579],
      ["90", 16],
      ["10", 12],
    ]);
    expect(theme.colorMap.get("10")).toBe(NUMERIC_RAMP[0]);
    expect(theme.colorMap.get("30")).toBe(rampColor(0.25));
    expect(theme.colorMap.get("50")).toBe(rampColor(0.5));
    expect(theme.colorMap.get("90")).toBe(NUMERIC_RAMP[NUMERIC_RAMP.length - 1]);
  });

  it("uses every ramp step at the top-values cap", () => {
    const values = Array.from(
      { length: TOP_VALUES_COUNT },
      (_, i): [string, number] => [`${(i + 1) * 5} mph`, TOP_VALUES_COUNT - i]
    );
    expect(colorsInOrder(themeFor("maxspeed", values))).toEqual(NUMERIC_RAMP);
  });

  it("sorts mixed units by speed", () => {
    const theme = themeFor("maxspeed", [
      ["50", 2],
      ["25 mph", 1],
    ]);
    expect(theme.topValues.map((v) => v.value)).toEqual(["25 mph", "50"]);
  });

  it("counts a rare word as Other, so no rank color sits next to the ramp", () => {
    const theme = themeFor("maxspeed", [
      ["30", 13018],
      ["50", 1460],
      ["20", 579],
      ["walk", 9],
    ]);

    expect(theme.topValues.map((v) => v.value)).toEqual(["20", "30", "50"]);
    expect(theme.colorMap.get("50")).toBe(NUMERIC_RAMP[7]);
    expect(theme.colorMap.has("walk")).toBe(false);
    expect(theme.otherCount).toBe(9);
  });

  it("gives the same speed the same step whatever its unit", () => {
    const theme = themeFor("maxspeed", [
      ["50", 3],
      ["50 km/h", 2],
      ["30", 1],
    ]);
    expect(theme.colorMap.get("50")).toBe(theme.colorMap.get("50 km/h"));
    expect(theme.colorMap.get("30")).toBe(NUMERIC_RAMP[0]);
  });

  it("stays categorical with a single number", () => {
    expect(themeFor("capacity", [["10", 3]]).presorted).toBe(false);
  });

  it("stays categorical when numbers are a minority", () => {
    const theme = themeFor("smoking", [
      ["yes", 3],
      ["2", 1],
    ]);
    expect(theme.presorted).toBe(false);
    expect(theme.colorMap.get("yes")).toBe(YES_NO_COLORS.yes);
  });
});

describe("buildLegendRows", () => {
  // count-desc input where the alphabetical order differs, so a sort is visible
  const baseTheme: CuratedTheme = {
    field: "surface",
    colorMap: new Map([
      ["zebra", "#z"],
      ["apple", "#a"],
    ]),
    topValues: [
      { value: "zebra", count: 3 },
      { value: "apple", count: 1 },
    ],
    otherCount: 0,
    missingCount: 0,
    presorted: false,
  };
  const opts = {
    localizeValue: (v: string) => v,
    locale: "en",
    otherLabel: "Other",
    missingLabel: "Missing",
  };

  it("sorts categorical rows by localized label", () => {
    const rows = buildLegendRows(baseTheme, opts);
    expect(rows.map((r) => r.id)).toEqual(["apple", "zebra"]);
  });

  it("keeps presorted (numeric) rows in their given order", () => {
    const rows = buildLegendRows({ ...baseTheme, presorted: true }, opts);
    expect(rows.map((r) => r.id)).toEqual(["zebra", "apple"]);
  });

  it("applies the value localizer to labels and sorts on the result", () => {
    const rows = buildLegendRows(baseTheme, {
      ...opts,
      localizeValue: (v) => v.toUpperCase(),
    });
    expect(rows.map((r) => r.label)).toEqual(["APPLE", "ZEBRA"]);
  });

  it("draws the Missing row hollow in the ring gray, like untagged points", () => {
    const [missing] = buildLegendRows(
      { ...baseTheme, missingCount: 2 },
      opts
    ).slice(-1);
    expect(missing.hollow).toBe(true);
    expect(missing.color).toBe(PALETTES.categorical.missingRing);
  });

  it("appends Other then Missing (muted) after the value rows", () => {
    const rows = buildLegendRows(
      { ...baseTheme, otherCount: 5, missingCount: 2 },
      opts
    );
    expect(rows.slice(0, 2).map((r) => r.id)).toEqual(["apple", "zebra"]);
    const [other, missing] = rows.slice(-2);
    expect(other.id).toBe(OTHER_CATEGORY);
    expect(missing.id).toBe(MISSING_CATEGORY);
    expect(missing.muted).toBe(true);
  });
});

describe("buildCuratedThemesFromDimensions", () => {
  it("builds one theme per tag dimension, skipping the age dimension", () => {
    const themes = buildCuratedThemesFromDimensions([
      tagDimension("surface", [
        ["asphalt", 1],
        ["gravel", 1],
      ]),
      tagDimension("material", [["wood", 1]], 1),
      { key: "age", kind: "age", values: [{ value: "recent", count: 2 }], missing: 0 },
    ]);

    expect(themes.map((t) => t.field)).toEqual(["surface", "material"]);
  });

  it("assigns palette colors to top values by count order", () => {
    const theme = materialTheme();

    expect(theme.topValues).toEqual([
      { value: "asphalt", count: 2 },
      { value: "gravel", count: 1 },
    ]);
    expect(theme.colorMap.get("asphalt")).toBe(RANK_COLORS[0]);
    expect(theme.colorMap.get("gravel")).toBe(RANK_COLORS[1]);
  });

  it("collapses values beyond the top N into otherCount", () => {
    const values = Array.from(
      { length: TOP_VALUES_COUNT + 2 },
      (_, i): [string, number] => [`value-${i}`, 1]
    );

    const theme = themeFor("material", values);

    expect(theme.topValues).toHaveLength(TOP_VALUES_COUNT);
    expect(theme.otherCount).toBe(2);
  });

  it("carries the dimension's missing count", () => {
    const [theme] = buildCuratedThemesFromDimensions([
      tagDimension("surface", [["asphalt", 1]], 2),
    ]);

    expect(theme.missingCount).toBe(2);
  });

  it("returns no themes for no dimensions", () => {
    expect(buildCuratedThemesFromDimensions([])).toEqual([]);
  });
});

describe("buildCuratedThemesFromDimensions — fixed tag colors", () => {
  const water = TAG_VALUE_COLORS.water;

  it("keeps a listed value's color when its rank changes", () => {
    const pondFirst = themeFor("water", [
      ["pond", 2],
      ["lake", 1],
    ]);
    const lakeFirst = themeFor("water", [
      ["lake", 2],
      ["pond", 1],
    ]);

    expect(pondFirst.colorMap.get("pond")).toBe(water.pond);
    expect(lakeFirst.colorMap.get("pond")).toBe(water.pond);
    expect(lakeFirst.colorMap.get("lake")).toBe(water.lake);
  });

  it("matches listed values case-insensitively", () => {
    const theme = themeFor("water", [["Pond", 1]]);

    expect(theme.colorMap.get("pond")).toBe(water.pond);
  });

  it("gives unlisted values a rank color after the listed ones", () => {
    const theme = themeFor("water", [
      ["made_up", 2],
      ["pond", 1],
    ]);

    expect(theme.topValues.map((v) => v.value)).toEqual(["pond", "made_up"]);
    expect(theme.otherCount).toBe(0);
    expect(RANK_COLORS).toContain(theme.colorMap.get("made_up"));
  });

  it("picks the legend by count, so common unlisted values beat rare listed ones", () => {
    const theme = themeFor("surface", [
      ["asphalt", 92],
      ["clay", 78],
      ["tartan", 78],
      ["concrete", 81],
      ["artificial_turf", 51],
      ["compacted", 39],
      ["grass", 32],
      ["sand", 30],
      ["gravel", 5],
    ]);
    const shown = theme.topValues.map((v) => v.value);

    expect(shown).toEqual(expect.arrayContaining(["clay", "tartan", "artificial_turf"]));
    expect(shown).not.toContain("gravel");
    expect(theme.otherCount).toBe(5);
  });

  it("leaves rare unlisted values in Other", () => {
    const theme = themeFor("crossing", [
      ["uncontrolled", 13063],
      ["traffic_signals", 9857],
      ["marked", 2276],
      ["unmarked", 1114],
      ["zebra", 31],
      ["informal", 4],
    ]);

    expect(theme.topValues.map((v) => v.value)).toEqual([
      "traffic_signals",
      "marked",
      "uncontrolled",
      "unmarked",
    ]);
    expect(theme.otherCount).toBe(35);
  });

  it("gives a slot to a listed value ranked past the top values when rare unlisted values above it go to Other", () => {
    const theme = themeFor("crossing", [
      ["traffic_signals", 5000],
      ["marked", 3000],
      ["unmarked", 1000],
      ["zebra", 30],
      ["informal", 20],
      ["dropped_kerb", 15],
      ["island", 12],
      ["no", 11],
      ["uncontrolled", 10],
    ]);

    expect(theme.topValues.map((v) => v.value)).toEqual([
      "traffic_signals",
      "marked",
      "uncontrolled",
      "unmarked",
    ]);
    expect(theme.colorMap.get("uncontrolled")).toBe(TAG_VALUE_COLORS.crossing.uncontrolled);
    expect(theme.otherCount).toBe(30 + 20 + 15 + 12 + 11);
  });

  it("hands slots beyond the fallback colors to listed values further down", () => {
    const unlistedValues = ["a", "b", "c", "d", "e", "f", "g"];
    const theme = themeFor("wetland", [
      ["bog", 100],
      ...unlistedValues.map((value): [string, number] => [value, 50]),
      ["marsh", 10],
    ]);
    const shown = theme.topValues.map((v) => v.value);
    const colors = shown.map((value) => theme.colorMap.get(value));

    expect(shown).toContain("marsh");
    expect(colors.every(Boolean)).toBe(true);
    expect(new Set(colors).size).toBe(shown.length);
  });

  it("skips rank colors that look like a listed color in the same legend", () => {
    const theme = themeFor("surface", [
      ["asphalt", 5],
      ["artificial_turf", 4],
      ["clay", 3],
      ["tartan", 2],
    ]);
    const listed = theme.colorMap.get("asphalt")!;
    const unlisted = ["artificial_turf", "clay", "tartan"].map((v) => theme.colorMap.get(v)!);

    expect(new Set(unlisted).size).toBe(3);
    for (const color of unlisted) {
      expect(RANK_COLORS).toContain(color);
      expect(colorDistance(color, listed)).toBeGreaterThanOrEqual(MIN_FALLBACK_DISTANCE);
    }
  });

  it("orders a listed tag's values by list order and marks it presorted", () => {
    const listOrder = Object.keys(water);
    const theme = themeFor(
      "water",
      [...listOrder].reverse().map((value) => [value, 1])
    );

    expect(theme.presorted).toBe(true);
    expect(theme.topValues.map((v) => v.value)).toEqual(
      listOrder.slice(0, TOP_VALUES_COUNT)
    );
  });

  it("caps a listed tag at the top values by count, the rest go to Other", () => {
    const listOrder = Object.keys(TAG_VALUE_COLORS.surface);
    expect(listOrder.length).toBeGreaterThan(TOP_VALUES_COUNT);
    const [leastCommon, ...rest] = listOrder;

    const theme = themeFor("surface", [
      ...rest.map((value): [string, number] => [value, 3]),
      [leastCommon, 1],
    ]);

    expect(theme.topValues).toHaveLength(TOP_VALUES_COUNT);
    expect(theme.topValues.map((v) => v.value)).not.toContain(leastCommon);
    expect(theme.otherCount).toBe(1 + 3 * (rest.length - TOP_VALUES_COUNT));
  });
});

describe("buildCuratedThemesFromDimensions — yes/no on unlisted tags", () => {
  it("gives yes and no the shared pair whatever their rank", () => {
    const yesFirst = themeFor("smoking", [
      ["yes", 2],
      ["no", 1],
    ]);
    const noFirst = themeFor("smoking", [
      ["no", 2],
      ["yes", 1],
    ]);

    for (const theme of [yesFirst, noFirst]) {
      expect(theme.colorMap.get("yes")).toBe(YES_NO_COLORS.yes);
      expect(theme.colorMap.get("no")).toBe(YES_NO_COLORS.no);
    }
  });

  it("gives other values rank colors never used by yes/no or by each other", () => {
    const theme = themeFor("smoking", [
      ["wlan", 3],
      ["yes", 2],
      ["partial", 1],
      ["no", 1],
    ]);

    const others = [theme.colorMap.get("wlan"), theme.colorMap.get("partial")];
    expect(new Set(others).size).toBe(2);
    for (const color of others) {
      expect(RANK_COLORS).toContain(color);
      expect(Object.values(YES_NO_COLORS)).not.toContain(color);
    }
  });

  it("never runs out of colors at the top-values cap", () => {
    const values = Array.from(
      { length: TOP_VALUES_COUNT },
      (_, i): [string, number] => [`v${i}`, 1]
    );
    const colors = [...themeFor("smoking", values).colorMap.values()];

    expect(colors.every(Boolean)).toBe(true);
    expect(new Set(colors).size).toBe(TOP_VALUES_COUNT);
  });
});

describe("buildAgeVisibilityFilter", () => {
  const BAKE_S = 1_700_000_000;

  it("returns undefined when nothing is hidden", () => {
    expect(buildAgeVisibilityFilter(new Set(), BAKE_S)).toBeUndefined();
  });

  it("maps each bucket to its visibility via a step on _ts with very-old as base", () => {
    const filter = buildAgeVisibilityFilter(
      new Set(["recent", "very-old"]),
      BAKE_S
    ) as unknown[];

    expect(filter[0]).toBe("step");
    expect(filter[1]).toEqual(["number", ["get", "_ts"], 0]);
    // step outputs: base (very-old), then per-cutoff older, medium, recent
    expect([filter[2], filter[4], filter[6], filter[8]]).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("stays a valid expression when every bucket is hidden", () => {
    const filter = buildAgeVisibilityFilter(
      new Set(["recent", "medium", "older", "very-old"]),
      BAKE_S
    );

    expect(filter).toEqual(["literal", false]);
  });
});

const materialFirstValue = [
  "let",
  "listValue",
  ["concat", ["to-string", ["get", "material"]], ";"],
  [
    "downcase",
    [
      "slice",
      ["var", "listValue"],
      0,
      ["index-of", ";", ["var", "listValue"]],
    ],
  ],
];

describe("buildTagVisibilityFilter", () => {
  const theme = materialTheme();

  it("returns undefined when nothing is hidden", () => {
    expect(buildTagVisibilityFilter(theme, new Set())).toBeUndefined();
  });

  it("hides a top value while keeping the rest visible", () => {
    const filter = buildTagVisibilityFilter(theme, new Set(["gravel"]));

    expect(filter).toEqual([
      "case",
      ["!", ["has", "material"]],
      true,
      [
        "match",
        materialFirstValue,
        ["asphalt"],
        true,
        ["gravel"],
        false,
        true,
      ],
    ]);
  });

  it("hides the other and missing buckets via their synthetic ids", () => {
    const filter = buildTagVisibilityFilter(
      theme,
      new Set([OTHER_CATEGORY, MISSING_CATEGORY])
    );

    expect(filter).toEqual([
      "case",
      ["!", ["has", "material"]],
      false,
      [
        "match",
        materialFirstValue,
        ["asphalt", "gravel"],
        true,
        false,
      ],
    ]);
  });
});

describe("buildCuratedColorExpression", () => {
  it("colors top values, falls back to other, and grays out missing", () => {
    expect(buildCuratedColorExpression(materialTheme())).toEqual([
      "case",
      ["!", ["has", "material"]],
      ["to-color", PALETTES.categorical.missing],
      [
        "match",
        materialFirstValue,
        "asphalt",
        RANK_COLORS[0],
        "gravel",
        RANK_COLORS[1],
        PALETTES.categorical.other,
      ],
    ]);
  });
});

describe("findOpeningTheme", () => {
  const themes = buildCuratedThemesFromDimensions([
    tagDimension("building", [
      ["house", 1],
      ["yes", 1],
    ]),
    tagDimension("roof:shape", [], 2),
  ]);

  it("returns the default view's theme when its tag has values", () => {
    expect(findOpeningTheme(themes, "building")?.field).toBe("building");
  });

  it("returns null without a default view", () => {
    expect(findOpeningTheme(themes, null)).toBeNull();
  });

  it("returns null when the tag is absent from the data", () => {
    expect(findOpeningTheme(themes, "roof:shape")).toBeNull();
  });

  it("returns null when the tag is not a theme", () => {
    expect(findOpeningTheme(themes, "levels")).toBeNull();
  });
});
