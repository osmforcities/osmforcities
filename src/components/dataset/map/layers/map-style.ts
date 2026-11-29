import {
  ageStep,
  type AgeCategory,
  type AgeCategoryValues,
} from "@/lib/feature-age";
import {
  buildCuratedColorExpression,
  whenTagMissing,
  type CuratedTheme,
} from "@/lib/curated-themes";
import { PALETTES } from "@/lib/map-palettes";

export type AgeCategoryColors = AgeCategoryValues<string>;

export type PointLook = {
  radiusZ10: number;
  radiusZ12: number;
  radiusZ15: number;
  radiusZ18: number;
  strokeZ10: number;
  strokeZ12: number;
  strokeZ15: number;
};

// Every tunable style value lives here so the dev style-tuning panel and the
// baked defaults share a single source of truth. The panel rebuilds
// expressions from an edited copy of these knobs and applies them live with
// setPaintProperty; tuned values get pasted back into DEFAULT_STYLE_KNOBS.
export type MapStyleKnobs = {
  // Exponential interpolation base; 1.5 approximates ground scaling (true
  // scale doubles per zoom, base 2 gets comically fat at z18)
  base: number;
  // Translucent white wash over the basemap so data layers stay the most
  // saturated thing on screen (ciclomapa-style figure/ground)
  basemapWashOpacity: number;
  colors: AgeCategoryColors;
  point: {
    denseFrom: number;
    sparse: PointLook;
    dense: PointLook;
    // Per-age-category circle opacity; fading the very-old majority is
    // another lever besides color to make recent edits pop
    opacity: AgeCategoryValues<number>;
    strokeColor: string;
  };
  // Per-category radius boost added on top of the shared zoom curve. Recent
  // edits are a tiny minority; without emphasis they drown in the very-old
  // majority, so recent defaults to a positive boost.
  radiusBoost: AgeCategoryValues<number>;
  // Halo keeps a visible stroke on recent points even at low zoom where
  // other points have none
  recent: {
    haloWidth: number;
  };
  line: { widthZ8: number; widthZ13: number; widthZ18: number };
  polygonStroke: { widthZ8: number; widthZ13: number; widthZ18: number };
  boundary: { color: string; width: number; opacity: number };
};

export const DEFAULT_STYLE_KNOBS: MapStyleKnobs = {
  base: 1.5,
  basemapWashOpacity: 0.1,
  // Viridis picks, dark end = recent. Multi-hue and colorblind safe; every
  // step keeps full chroma so no category washes into the muted basemap.
  // Chosen over single-hue ramps (BluGrn/teal) whose pale light end made
  // the very-old majority near-invisible
  colors: {
    recent: "#414487",
    medium: "#2a788e",
    older: "#22a884",
    "very-old": "#7ad151",
  },
  point: {
    denseFrom: 75,
    sparse: {
      radiusZ10: 2.5,
      radiusZ12: 2.5,
      radiusZ15: 4,
      radiusZ18: 6,
      strokeZ10: 0.5,
      strokeZ12: 1.25,
      strokeZ15: 1.5,
    },
    dense: {
      radiusZ10: 1,
      radiusZ12: 1.25,
      radiusZ15: 4,
      radiusZ18: 6,
      strokeZ10: 0.25,
      strokeZ12: 0.5,
      strokeZ15: 1.5,
    },
    // Full opacity: dots are tiny at low zoom, any transparency washes
    // them into the basemap
    opacity: { recent: 1, medium: 1, older: 1, "very-old": 1 },
    strokeColor: "#ffffff",
  },
  // Graduated boosts: newer categories are progressively larger, so size
  // reinforces the color ramp
  radiusBoost: {
    recent: 2,
    medium: 1.5,
    older: 1,
    "very-old": 0.5,
  },
  recent: {
    haloWidth: 1.5,
  },
  // Thinner to match the point marker's restraint; areas take a thin white
  // outline (buildPolygonStyle) like the point's stroke ring
  line: { widthZ8: 2, widthZ13: 1.5, widthZ18: 3 },
  polygonStroke: { widthZ8: 1, widthZ13: 1, widthZ18: 1.5 },
  // Administrative boundary: brand olive (design token olive-500) so it
  // reads as chrome, not data; the old #0b4ad8 blue collided with the
  // teal/blue-green data ramps
  boundary: { color: "#57814c", width: 2, opacity: 0.7 },
};

export const AGE_COLORS = DEFAULT_STYLE_KNOBS.colors;

const AGE_LABEL_KEYS = {
  recent: "recentChanges",
  medium: "mediumChanges",
  older: "olderChanges",
  "very-old": "veryOldChanges",
} as const;

export function ageLegendRow(
  category: AgeCategory,
  translate: (key: (typeof AGE_LABEL_KEYS)[AgeCategory]) => string
) {
  return {
    id: category,
    label: translate(AGE_LABEL_KEYS[category]),
    color: AGE_COLORS[category],
  };
}

// Draw order within a layer: strictly newer above older, so recent never
// hides under the very-old majority and very-old never covers older
export const AGE_SORT_KEY = ageStep({
  recent: 3,
  medium: 2,
  older: 1,
  "very-old": 0,
}) as unknown[];

export function buildPolygonStrokeWidth(knobs: MapStyleKnobs) {
  // Wider stroke at low zoom keeps small polygons visible once their fill
  // shrinks below a pixel; firms up again at street level
  return [
    "interpolate",
    ["exponential", knobs.base],
    ["zoom"],
    8,
    knobs.polygonStroke.widthZ8,
    13,
    knobs.polygonStroke.widthZ13,
    18,
    knobs.polygonStroke.widthZ18,
  ];
}

export function buildLineWidth(knobs: MapStyleKnobs) {
  // Wider lines at low zoom so short segments stay readable, growing toward
  // street level so lines feel attached to the ground, not painted on glass
  return [
    "interpolate",
    ["exponential", knobs.base],
    ["zoom"],
    8,
    knobs.line.widthZ8,
    13,
    knobs.line.widthZ13,
    18,
    knobs.line.widthZ18,
  ];
}

export function pointLook(
  pointsPerKm2: number,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): PointLook {
  return pointsPerKm2 >= knobs.point.denseFrom
    ? knobs.point.dense
    : knobs.point.sparse;
}

function pointSizes(
  look: PointLook,
  knobs: MapStyleKnobs,
  radiusAt: (radius: number) => unknown,
  strokeAt: (stroke: number) => unknown
) {
  const curve = (stops: [zoom: number, value: unknown][]) => [
    "interpolate",
    ["exponential", knobs.base],
    ["zoom"],
    ...stops.flat(),
  ];
  return {
    "circle-radius": curve([
      [10, radiusAt(look.radiusZ10)],
      [12, radiusAt(look.radiusZ12)],
      [15, radiusAt(look.radiusZ15)],
      [18, radiusAt(look.radiusZ18)],
    ]),
    "circle-stroke-width": curve([
      [10, strokeAt(look.strokeZ10)],
      [12, strokeAt(look.strokeZ12)],
      [15, strokeAt(look.strokeZ15)],
    ]),
  };
}

export function buildPointLayer(
  look: PointLook,
  curatedTheme: CuratedTheme | null,
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS
): { paint: Record<string, unknown>; layout: Record<string, unknown> } {
  const boosts = knobs.radiusBoost;
  if (!curatedTheme) {
    const halo = knobs.recent.haloWidth;
    return {
      paint: {
        ...pointSizes(
          look,
          knobs,
          (radius) =>
            ageStep({
              recent: radius + boosts.recent,
              medium: radius + boosts.medium,
              older: radius + boosts.older,
              "very-old": radius + boosts["very-old"],
            }),
          (stroke) =>
            ageStep({
              recent: Math.max(halo, stroke),
              medium: stroke,
              older: stroke,
              "very-old": stroke,
            })
        ),
        "circle-color": ageStep(knobs.colors),
        "circle-opacity": ageStep(knobs.point.opacity),
        "circle-stroke-color": knobs.point.strokeColor,
      },
      layout: { "circle-sort-key": AGE_SORT_KEY },
    };
  }
  const { categorical } = PALETTES;
  return {
    paint: {
      // A tag view sizes every dot as the default view's majority, so only colors change
      ...pointSizes(
        look,
        knobs,
        (radius) => radius + boosts["very-old"],
        (stroke) => stroke
      ),
      "circle-color": whenTagMissing(
        curatedTheme,
        categorical.hollowFill,
        buildCuratedColorExpression(curatedTheme)
      ),
      "circle-opacity": 1,
      "circle-stroke-color": whenTagMissing(
        curatedTheme,
        categorical.missingRing,
        categorical.stroke
      ),
    },
    layout: { "circle-sort-key": whenTagMissing(curatedTheme, 0, 1) },
  };
}

export function buildBoundaryStyle(knobs: MapStyleKnobs) {
  return {
    "line-color": knobs.boundary.color,
    "line-width": knobs.boundary.width,
    "line-dasharray": [3, 3],
    "line-opacity": knobs.boundary.opacity,
  };
}

export function buildPolygonStyle(knobs: MapStyleKnobs) {
  return {
    fill: {
      "fill-color": ageStep(knobs.colors),
      "fill-opacity": 0.7,
    },
    stroke: {
      // White outline, like the point's stroke ring — replaces the old
      // darker-viridis outline so the area reads as one color, not two
      "line-color": knobs.point.strokeColor,
      "line-width": buildPolygonStrokeWidth(knobs),
      "line-opacity": 0.9,
    },
  };
}

export function buildLineStyle(knobs: MapStyleKnobs) {
  return {
    "line-color": ageStep(knobs.colors),
    "line-width": buildLineWidth(knobs),
    "line-opacity": 0.9,
  };
}

export const BOUNDARY_STYLE = buildBoundaryStyle(DEFAULT_STYLE_KNOBS);
export const POLYGON_STYLE = buildPolygonStyle(DEFAULT_STYLE_KNOBS);
export const LINE_STYLE = buildLineStyle(DEFAULT_STYLE_KNOBS);
