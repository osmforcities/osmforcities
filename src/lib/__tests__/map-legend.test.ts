import { describe, expect, it } from "vitest";
import {
  Color,
  createExpression,
  featureFilter,
  type Feature,
  type StylePropertySpecification,
} from "@maplibre/maplibre-gl-style-spec";
import {
  AGE_COLORS,
  DEFAULT_STYLE_KNOBS,
  buildPointLayer,
  buildPolygonLayers,
  fadeOutsideHighlight,
} from "@/components/dataset/map/layers/map-style";
import { PALETTES } from "../map-palettes";
import { buildLegendRows, type LegendCategory } from "../curated-themes";
import {
  AGE_BUCKET_DAYS,
  AGE_CATEGORY_ORDER,
  AGE_TS_KEY,
  type AgeCategory,
} from "../feature-age";
import { ageDimensionFromCounts, type FilterDimension } from "../filter-dimensions";
import {
  AGE_VIEW_ID,
  legendViews,
  mapPaint,
  openLegend,
  openingViewId,
  settleLegend,
  selectLegendView,
  toggleLegendRow,
  type MapPaint,
} from "../map-legend";
import { SECOND_MS } from "@/lib/time";

const BAKE_S = Date.parse("2026-11-29T12:00:00Z") / SECOND_MS;
const DAY_S = 86_400;

const COLOR_SPEC = {
  type: "color",
  "property-type": "data-driven",
  expression: { interpolated: false, parameters: ["feature"] },
} as StylePropertySpecification;

function pointFeature(properties: Feature["properties"]): Feature {
  return { type: 1, properties };
}

const editedDaysAgo = (days: number) =>
  pointFeature({ [AGE_TS_KEY]: BAKE_S - days * DAY_S });

const AGE_SAMPLES = [
  editedDaysAgo(0),
  editedDaysAgo(7),
  editedDaysAgo(7.5),
  editedDaysAgo(30),
  editedDaysAgo(31),
  editedDaysAgo(90),
  editedDaysAgo(400),
  pointFeature({}),
];

const SURFACE_SAMPLES = [
  pointFeature({ surface: "asphalt" }),
  pointFeature({ surface: "Asphalt" }),
  pointFeature({ surface: "gravel;sand" }),
  pointFeature({ surface: "cobblestone" }),
  pointFeature({}),
];

function paintedColor(paint: MapPaint, feature: Feature): string {
  const expression = createExpression(
    buildPointLayer(DEFAULT_STYLE_KNOBS.point.sparse, paint).paint["circle-color"],
    "circle-color",
    COLOR_SPEC
  );
  if (expression.result !== "success") throw new Error(JSON.stringify(expression.value));
  return String(expression.value.evaluate({ zoom: 12 }, feature));
}

const OPACITY_SPEC = {
  type: "number",
  "property-type": "data-driven",
  expression: { interpolated: true, parameters: ["zoom", "feature"] },
} as StylePropertySpecification;

function evaluatedOpacity(opacity: unknown, feature: Feature): number {
  const expression = createExpression(opacity, "line-opacity", OPACITY_SPEC);
  if (expression.result !== "success") throw new Error(JSON.stringify(expression.value));
  return Number(expression.value.evaluate({ zoom: 12 }, feature));
}

// The polygon outline's opacity is a zoom curve, the hardest shape to fade
function fadeRatio(paint: MapPaint, feature: Feature): number {
  const outline = buildPolygonLayers(
    { separatorFromZoom: 10, separatorToZoom: 14, widthZ10: 2, widthZ12: 3, ringZ10: 0, ringZ12: 0 },
    paint
  ).outline.paint;
  const faded = fadeOutsideHighlight(outline, ["line-opacity"], paint.highlightFilter);
  return (
    evaluatedOpacity(faded["line-opacity"], feature) /
    evaluatedOpacity(outline["line-opacity"], feature)
  );
}

function isVisible(paint: MapPaint, feature: Feature): boolean {
  if (!paint.visibilityFilter) return true;
  return featureFilter(paint.visibilityFilter, "filter").filter({ zoom: 12 }, feature);
}

// A hollow row paints its dots with the hollow fill, not the swatch's ring color
const rowColor = (row: LegendCategory) =>
  String(Color.parse(row.hollow ? PALETTES.categorical.hollowFill : row.color));

function expectRowsMatchPaint(
  rows: LegendCategory[],
  paintFor: (hidden: ReadonlySet<string>, highlightedId?: string) => MapPaint,
  samples: Feature[]
) {
  const shown = paintFor(new Set());
  const rowByColor = new Map(rows.map((row) => [rowColor(row), row.id]));
  const rowOf = (feature: Feature) => rowByColor.get(paintedColor(shown, feature));

  for (const feature of samples) {
    expect(rowOf(feature), JSON.stringify(feature.properties)).toBeDefined();
  }
  for (const row of rows) {
    const hidingRow = paintFor(new Set([row.id]));
    for (const feature of samples) {
      expect(isVisible(hidingRow, feature), `${row.id} ${JSON.stringify(feature.properties)}`).toBe(
        rowOf(feature) !== row.id
      );
    }
  }
  for (const row of rows) {
    const highlighting = paintFor(new Set(), row.id);
    for (const feature of samples) {
      expect(fadeRatio(highlighting, feature), `${row.id} ${JSON.stringify(feature.properties)}`).toBeCloseTo(
        rowOf(feature) === row.id ? 1 : 0.15
      );
    }
  }
}

// The tiler's own bucketing (convert.py): one band past each cutoff it is older than
function tilerBucket(feature: Feature): AgeCategory {
  const ts = feature.properties[AGE_TS_KEY];
  const index =
    typeof ts === "number"
      ? AGE_BUCKET_DAYS.filter((days) => BAKE_S - ts > days * DAY_S).length
      : AGE_BUCKET_DAYS.length;
  return AGE_CATEGORY_ORDER[index];
}

describe("age view", () => {
  const counts = AGE_CATEGORY_ORDER.map(
    (category) => AGE_SAMPLES.filter((f) => tilerBucket(f) === category).length
  );
  const rows: LegendCategory[] = ageDimensionFromCounts(counts).values.map(({ value, count }) => ({
    id: value,
    label: value,
    color: AGE_COLORS[value as AgeCategory],
    count,
  }));

  it("paints every Feature in a legend row, hiding or highlighting a row acts on exactly its Features", () => {
    expectRowsMatchPaint(
      rows,
      (hidden, highlightedId) => mapPaint(null, BAKE_S, hidden, highlightedId),
      AGE_SAMPLES
    );
  });

  it("paints each bucket with as many Features as the tiler counted at Bake time", () => {
    const shown = mapPaint(null, BAKE_S, new Set());
    for (const row of rows) {
      const painted = AGE_SAMPLES.filter((f) => paintedColor(shown, f) === rowColor(row));
      expect(painted.length, row.id).toBe(row.count);
    }
  });

  it("paints everything very old before the first Bake lands", () => {
    const shown = mapPaint(null, null, new Set());
    const veryOld = String(Color.parse(AGE_COLORS["very-old"]));
    for (const feature of AGE_SAMPLES) expect(paintedColor(shown, feature)).toBe(veryOld);
  });
});

describe("tag view", () => {
  const surface: FilterDimension = {
    key: "surface",
    kind: "tag",
    values: [
      { value: "asphalt", count: 2 },
      { value: "gravel", count: 1 },
      ...["a", "b", "c", "d", "e", "f", "g"].map((value) => ({ value, count: 1 })),
      { value: "cobblestone", count: 1 },
    ],
    missing: 1,
  };
  const [theme] = legendViews(["surface"], [surface]).themes;
  const rows = buildLegendRows(theme, {
    localizeValue: (value) => value,
    locale: "en",
    otherLabel: "Other",
    missingLabel: "Missing",
  });

  it("paints every Feature in a legend row, hiding or highlighting a row acts on exactly its Features", () => {
    expectRowsMatchPaint(
      rows,
      (hidden, highlightedId) => mapPaint(theme, BAKE_S, hidden, highlightedId),
      SURFACE_SAMPLES
    );
  });
});

const asphaltOnly: FilterDimension = {
  key: "surface",
  kind: "tag",
  values: [{ value: "asphalt", count: 2 }],
  missing: 0,
};

describe("opening view", () => {

  it("opens the Template's default view when the Bake has its values", () => {
    const { themes } = legendViews(["surface"], [asphaltOnly]);
    expect(openingViewId(themes, "surface")).toBe("surface");
  });

  it("opens the age view after a Template retune the Bake predates", () => {
    const { themes } = legendViews(["lanes", "surface"], [asphaltOnly]);
    expect(openingViewId(themes, "surface")).toBe(AGE_VIEW_ID);
  });
});

describe("legend state", () => {
  const { themes } = legendViews(["surface"], [asphaltOnly]);

  it("keeps a live view and its hidden rows", () => {
    const state = toggleLegendRow(selectLegendView(openLegend(AGE_VIEW_ID), "surface"), "asphalt");
    expect(settleLegend(state, themes, AGE_VIEW_ID)).toBe(state);
  });

  it("falls back to age, nothing hidden, when the view's tag is gone", () => {
    const state = toggleLegendRow(selectLegendView(openLegend(AGE_VIEW_ID), "lanes"), "2");
    expect(settleLegend(state, themes, AGE_VIEW_ID)).toEqual(openLegend(AGE_VIEW_ID));
  });

  it("reopens on the new opening view when the Dataset or Template changes", () => {
    const state = toggleLegendRow(openLegend(AGE_VIEW_ID), "recent");
    expect(settleLegend(state, themes, "surface")).toEqual(openLegend("surface"));
  });

  it("toggles a row and shows every row again on a view switch", () => {
    const hidden = toggleLegendRow(openLegend(AGE_VIEW_ID), "recent");
    expect([...hidden.hiddenIds]).toEqual(["recent"]);
    expect(toggleLegendRow(hidden, "recent").hiddenIds.size).toBe(0);
    expect(selectLegendView(hidden, "surface").hiddenIds.size).toBe(0);
  });
});
