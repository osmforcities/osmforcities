import { useMemo } from "react";
import { Source, Layer } from "react-map-gl/maplibre";
import type { FilterSpecification } from "maplibre-gl";
import {
  buildDatasetLayers,
  buildMarkerLayers,
  markerDiscColors,
  markerStartZoom,
} from "./map-style";
import { useMarkerImages } from "./use-marker-images";
import {
  POLYGON_RING_LAYER_ID,
  POLYGON_LAYER_ID,
  POLYGON_STROKE_LAYER_ID,
  LINE_LAYER_ID,
  POINT_LAYER_ID,
  HIGHLIGHT_LAYERS,
  MARKER_LAYERS,
} from "./layer-ids";
import type { CuratedTheme } from "@/lib/curated-themes";
import type { GeometryProfile } from "@/lib/geometry-profile";
import { BASEMAP_LABELS_ANCHOR } from "@/lib/map-tiles";
import { TILES_SOURCE_LAYER } from "@/lib/dataset-tiles";

const TILES_SOURCE_ID = "dataset-tiles";

// ["geometry-type"] folds Multi* into the base type, so three filters cover
// every feature.
function geometryFilter(
  type: "Polygon" | "LineString" | "Point",
  visibilityFilter?: FilterSpecification
): FilterSpecification {
  const geom = ["==", ["geometry-type"], type];
  return (
    visibilityFilter ? ["all", geom, visibilityFilter] : geom
  ) as FilterSpecification;
}

type TilesLayerGroupProps = {
  /** pmtiles:// URL of the archive. */
  tilesUrl: string;
  profile: GeometryProfile;
  curatedTheme: CuratedTheme | null;
  visibilityFilter?: FilterSpecification;
  /** Template whose icon the markers carry. Without it, no icon markers. */
  templateId?: string;
};

export function TilesLayerGroup({
  tilesUrl,
  profile,
  curatedTheme,
  visibilityFilter,
  templateId,
}: TilesLayerGroupProps) {
  const startZoom = useMemo(() => markerStartZoom(profile), [profile]);
  const markerColors = useMemo(() => markerDiscColors(curatedTheme), [curatedTheme]);
  const markerImagesReady = useMarkerImages(
    startZoom === null ? undefined : templateId,
    markerColors
  );
  const markers = useMemo(
    () =>
      markerImagesReady && templateId && startZoom !== null
        ? buildMarkerLayers(startZoom, templateId, curatedTheme)
        : null,
    [markerImagesReady, templateId, startZoom, curatedTheme]
  );
  const markersShown = markers !== null;
  // ageStep stamps Date.now(), so a rebuild on every render would reload the tiles
  const { polygon, line, point, highlight } = useMemo(
    () => buildDatasetLayers(profile, curatedTheme, undefined, markersShown),
    [profile, curatedTheme, markersShown]
  );

  const highlightLayers = (polygons: boolean) =>
    HIGHLIGHT_LAYERS.filter(
      ({ geometry }) => (geometry === "Polygon") === polygons
    ).map(({ key, id, type, geometry }) => (
      <Layer
        key={id}
        id={id}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type={type}
        filter={geometryFilter(geometry, visibilityFilter)}
        paint={highlight[key].paint}
        layout={highlight[key].layout}
      />
    ));

  return (
    <Source
      id={TILES_SOURCE_ID}
      type="vector"
      url={tilesUrl}
      promoteId="@id"
    >
      <Layer
        id={POLYGON_RING_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="line"
        filter={geometryFilter("Polygon", visibilityFilter)}
        paint={polygon.ring.paint}
        layout={polygon.ring.layout}
      />
      <Layer
        id={POLYGON_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="fill"
        filter={geometryFilter("Polygon", visibilityFilter)}
        paint={polygon.fill.paint}
        layout={polygon.fill.layout}
      />
      <Layer
        id={POLYGON_STROKE_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="line"
        filter={geometryFilter("Polygon", visibilityFilter)}
        paint={polygon.outline.paint}
        layout={polygon.outline.layout}
      />
      {highlightLayers(true)}
      <Layer
        id={LINE_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="line"
        filter={geometryFilter("LineString", visibilityFilter)}
        paint={line.paint}
        layout={line.layout}
      />
      <Layer
        id={POINT_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="circle"
        filter={geometryFilter("Point", visibilityFilter)}
        paint={point.paint}
        layout={point.layout}
      />
      {highlightLayers(false)}
      {markers &&
        MARKER_LAYERS.map(({ key, id, geometry }) => (
          <Layer
            key={id}
            id={id}
            source-layer={TILES_SOURCE_LAYER}
            beforeId={BASEMAP_LABELS_ANCHOR}
            type="symbol"
            minzoom={markers[key].minzoom}
            filter={geometryFilter(geometry, visibilityFilter)}
            paint={markers[key].paint}
            layout={markers[key].layout}
          />
        ))}
    </Source>
  );
}
