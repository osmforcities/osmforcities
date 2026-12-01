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

// Above every other dataset layer, rings on top
export const MARKER_LAYERS = [
  { key: "marker", id: "marker-polygons", geometry: "Polygon" },
  { key: "marker", id: "marker-points", geometry: "Point" },
  { key: "markerHoverRing", id: "marker-polygons-hover-ring", geometry: "Polygon" },
  { key: "markerHoverRing", id: "marker-points-hover-ring", geometry: "Point" },
  { key: "markerRing", id: "marker-polygons-ring", geometry: "Polygon" },
  { key: "markerRing", id: "marker-points-ring", geometry: "Point" },
] as const;

// At city zoom a small polygon's fill is subpixel, so its outline is the only mark under the pointer
export const INTERACTIVE_LAYER_IDS = [
  POLYGON_LAYER_ID,
  POLYGON_STROKE_LAYER_ID,
  LINE_LAYER_ID,
  POINT_LAYER_ID,
  ...MARKER_LAYERS.filter(({ key }) => key === "marker").map(({ id }) => id),
];
