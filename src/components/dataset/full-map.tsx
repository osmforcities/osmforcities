"use client";

import { useRef, useImperativeHandle, forwardRef, useMemo } from "react";
import Map from "react-map-gl/maplibre";
import type { MapRef, ViewState } from "react-map-gl/maplibre";
import "@/lib/maplibre-client";
import { useTranslations } from "next-intl";
import type { Dataset } from "@/schemas/dataset";
import { TilesLayerGroup } from "./map/layers/tiles-layer-group";
import { geometryProfile } from "@/lib/geometry-profile";
import { ensurePmtilesProtocol } from "@/lib/pmtiles-protocol";
import { AoiBoundaryLayer } from "./map/aoi-boundary-layer";
import { InteractiveLegend } from "./map/interactive-legend";
import { useMapLegend } from "./map/use-map-legend";
import { StyleTuningPanel } from "./map/style-tuning-panel";
import {
  useMapData,
  useFeatureSelection,
  type FeatureSelectHandler,
} from "./map/hooks";
import { INTERACTIVE_LAYER_IDS } from "./map/layers/layer-ids";
import type { FeatureCollection } from "geojson";
import { MapNoDataState } from "./map/map-states";
import { MapZoomControl } from "@/components/ui/map-zoom-control";
import { mapStyle } from "@/lib/map-tiles";
import { bakeClockS } from "@/lib/feature-age";

export interface DatasetFullMapHandle {
  deselectFeature: () => void;
}

export type MapPosition = Pick<ViewState, "longitude" | "latitude" | "zoom">;

type DatasetFullMapProps = {
  dataset: Dataset;
  boundary: FeatureCollection | null;
  onFeatureSelect?: FeatureSelectHandler;
  initialPosition?: MapPosition;
  onPositionChange?: (position: MapPosition) => void;
};

// Idempotent, browser-only; a no-op during SSR of this client module.
ensurePmtilesProtocol();

export const DatasetFullMap = forwardRef<
  DatasetFullMapHandle,
  DatasetFullMapProps
>(({ dataset, boundary, onFeatureSelect, initialPosition, onPositionChange }, ref) => {
  const t = useTranslations("DatasetMap");
  const mapRef = useRef<MapRef | null>(null);

  const { tilesPath, initialViewState, hasData } = useMapData({ dataset });
  const profile = useMemo(() => geometryProfile(dataset), [dataset]);

  const {
    handleFeatureClick,
    handleMouseMove,
    handleMouseEnter,
    handleMouseLeave,
    handleDeselect,
    cursor,
  } = useFeatureSelection(onFeatureSelect);

  // Expose deselect function to parent
  useImperativeHandle(
    ref,
    () => ({
      deselectFeature: handleDeselect,
    }),
    [handleDeselect]
  );

  // Optional in the schema: a stable []-fallback keeps the legend's themes memoized
  const filterableTags = useMemo(
    () => dataset.template.filterableTags ?? [],
    [dataset.template.filterableTags]
  );
  const legend = useMapLegend({
    filterableTags,
    filterDimensions: dataset.stats?.filterDimensions,
    defaultView: dataset.template.defaultView,
    ageClockS: bakeClockS(dataset.tilesUpdatedAt),
  });

  return (
    <div className="flex flex-col h-full">
      {/* Map */}
      <div className="flex-1 relative">
        {tilesPath && (
          /* physical-direction: the map is not mirrored, zoom stays top-left */
          <div className="absolute z-10 top-4 right-4">
            <InteractiveLegend
              views={legend.views}
              activeViewId={legend.viewId}
              categories={legend.rows}
              hiddenIds={legend.hiddenIds}
              onViewChange={legend.selectView}
              onToggle={legend.toggleRow}
              onHighlight={legend.highlightRow}
            />
          </div>
        )}

        {hasData ? (
          <Map
            ref={mapRef}
            mapStyle={mapStyle}
            aria-label={t("fullScreenMapLabel")}
            initialViewState={initialPosition ?? initialViewState}
            onMoveEnd={onPositionChange && ((e) => onPositionChange(e.viewState))}
            style={{ width: "100%", height: "100%" }}
            cursor={cursor}
            onClick={handleFeatureClick}
            onMouseMove={handleMouseMove}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            interactiveLayerIds={tilesPath ? INTERACTIVE_LAYER_IDS : undefined}
            scrollZoom={true}
            dragPan={true}
            dragRotate={false}
            keyboard={true}
            doubleClickZoom={true}
            touchZoomRotate={true}
          >
            {boundary && <AoiBoundaryLayer boundary={boundary} />}
            <MapZoomControl />
            {/* No archive yet (not baked, or no tiler): an empty map */}
            {tilesPath && (
              <TilesLayerGroup
                tilesUrl={`pmtiles://${tilesPath}`}
                profile={profile}
                paint={legend.paint}
                templateId={dataset.template.id}
              />
            )}
            {/* Panel writes age paint to the shared layers; keep it out of
                curated-theme views so it cannot stomp their colors */}
            {!legend.paint.theme && (
              <StyleTuningPanel
                profile={profile}
                templateId={dataset.template.id}
                ageClockS={legend.paint.ageClockS}
              />
            )}
          </Map>
        ) : (
          <MapNoDataState />
        )}
      </div>
    </div>
  );
});

DatasetFullMap.displayName = "DatasetFullMap";
