export const POLYGON_RING_LAYER_ID = "detailed-polygons-ring";
export const POLYGON_LAYER_ID = "detailed-polygons";
export const POLYGON_STROKE_LAYER_ID = "detailed-polygons-stroke";
export const LINE_LAYER_ID = "detailed-lines";
export const POINT_LAYER_ID = "detailed-points";

// Bottom to top. Polygon rings go under lines and points, so a selected area never covers what is inside it.
export const HIGHLIGHT_LAYERS = [
  { key: "polygonHalo", id: "highlight-polygons-halo", type: "line", geometry: "Polygon" },
  { key: "polygonRing", id: "highlight-polygons-ring", type: "line", geometry: "Polygon" },
  { key: "selectedPolygonOnTop", id: "highlight-polygons-fill", type: "fill", geometry: "Polygon" },
  { key: "highlightedPolygonOutlineOnTop", id: "highlight-polygons-outline", type: "line", geometry: "Polygon" },
  { key: "lineHalo", id: "highlight-lines-halo", type: "line", geometry: "LineString" },
  { key: "lineRing", id: "highlight-lines-ring", type: "line", geometry: "LineString" },
  { key: "pointHalo", id: "highlight-points-halo", type: "circle", geometry: "Point" },
  { key: "pointRing", id: "highlight-points-ring", type: "circle", geometry: "Point" },
  { key: "selectedPointOnTop", id: "highlight-points-selected", type: "circle", geometry: "Point" },
] as const;

export type HighlightLayerKey = (typeof HIGHLIGHT_LAYERS)[number]["key"];

// At city zoom a small polygon's fill is subpixel, so its outline is the only mark under the pointer
export const INTERACTIVE_LAYER_IDS = [
  POLYGON_LAYER_ID,
  POLYGON_STROKE_LAYER_ID,
  LINE_LAYER_ID,
  POINT_LAYER_ID,
];
