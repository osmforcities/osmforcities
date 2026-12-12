import { useMemo } from "react";
import { Source, Layer } from "react-map-gl/maplibre";
import type { FilterSpecification } from "maplibre-gl";
import {
  buildDatasetLayers,
  buildMarkerLayers,
  fadeOutsideHighlight,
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
import type { MapPaint } from "@/lib/map-legend";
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
  paint: MapPaint;
  /** Template whose icon the markers carry. Without it, no icon markers. */
  templateId?: string;
};

export function TilesLayerGroup({
  tilesUrl,
  profile,
  paint,
  templateId,
}: TilesLayerGroupProps) {
  const { theme, ageClockS, visibilityFilter, highlightFilter } = paint;
  const startZoom = useMemo(() => markerStartZoom(profile), [profile]);
  const markerColors = useMemo(() => markerDiscColors(theme), [theme]);
  const markerImagesReady = useMarkerImages(
    startZoom === null ? undefined : templateId,
    markerColors
  );
  const markers = useMemo(
    () =>
      markerImagesReady && templateId && startZoom !== null
        ? buildMarkerLayers(startZoom, templateId, { theme, ageClockS })
        : null,
    [markerImagesReady, templateId, startZoom, theme, ageClockS]
  );
  const markersShown = markers !== null;
  const { polygon, line, point, highlight } = useMemo(
    () => buildDatasetLayers(profile, { theme, ageClockS }, undefined, markersShown),
    [profile, theme, ageClockS, markersShown]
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
        paint={fadeOutsideHighlight(polygon.ring.paint, ["line-opacity"], highlightFilter)}
        layout={polygon.ring.layout}
      />
      <Layer
        id={POLYGON_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="fill"
        filter={geometryFilter("Polygon", visibilityFilter)}
        paint={fadeOutsideHighlight(polygon.fill.paint, ["fill-opacity"], highlightFilter)}
        layout={polygon.fill.layout}
      />
      <Layer
        id={POLYGON_STROKE_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="line"
        filter={geometryFilter("Polygon", visibilityFilter)}
        paint={fadeOutsideHighlight(polygon.outline.paint, ["line-opacity"], highlightFilter)}
        layout={polygon.outline.layout}
      />
      {highlightLayers(true)}
      <Layer
        id={LINE_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="line"
        filter={geometryFilter("LineString", visibilityFilter)}
        paint={fadeOutsideHighlight(line.paint, ["line-opacity"], highlightFilter)}
        layout={line.layout}
      />
      <Layer
        id={POINT_LAYER_ID}
        source-layer={TILES_SOURCE_LAYER}
        beforeId={BASEMAP_LABELS_ANCHOR}
        type="circle"
        filter={geometryFilter("Point", visibilityFilter)}
        paint={fadeOutsideHighlight(
          point.paint,
          ["circle-opacity", "circle-stroke-opacity"],
          highlightFilter
        )}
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
            paint={
              key === "marker"
                ? fadeOutsideHighlight(markers[key].paint, ["icon-opacity"], highlightFilter)
                : markers[key].paint
            }
            layout={markers[key].layout}
          />
        ))}
    </Source>
  );
}
