"use client";

import {
  useRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  forwardRef,
  useMemo,
  useState,
} from "react";
import Map, { Source, Layer } from "react-map-gl/maplibre";
import type { MapRef, ViewState } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTranslations, useLocale } from "next-intl";
import type { Dataset } from "@/schemas/dataset";
import { TilesLayerGroup } from "./map/layers/tiles-layer-group";
import { geometryProfile } from "@/lib/geometry-profile";
import { ensurePmtilesProtocol } from "@/lib/pmtiles-protocol";
import { ensureRtlTextPlugin } from "@/lib/maplibre-rtl-text";
import { AoiBoundaryLayer } from "./map/aoi-boundary-layer";
import {
  InteractiveLegend,
  type LegendCategory,
  type LegendViewOption,
} from "./map/interactive-legend";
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
import { mapStyle, BASEMAP_LABELS_ANCHOR } from "@/lib/map-tiles";
import { ageLegendRow } from "./map/layers/map-style";
import type { AgeCategory } from "@/lib/feature-age";
import {
  buildCuratedThemesFromDimensions,
  buildAgeVisibilityFilter,
  buildTagVisibilityFilter,
  buildLegendRows,
  findOpeningTheme,
} from "@/lib/curated-themes";
import { resolveFilterDimensions } from "@/lib/filter-dimensions";
import { tagLabel, tagValue, type MessageResolver } from "@/lib/tag-i18n";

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

const AGE_VIEW_ID = "age";

// Idempotent, browser-only; a no-op during SSR of this client module.
ensurePmtilesProtocol();
ensureRtlTextPlugin();

export const DatasetFullMap = forwardRef<
  DatasetFullMapHandle,
  DatasetFullMapProps
>(({ dataset, boundary, onFeatureSelect, initialPosition, onPositionChange }, ref) => {
  const t = useTranslations("DatasetMap");
  // next-intl types message keys as literals; tag keys/values are dynamic (OSM
  // data), so widen the translator to the loose MessageResolver shape.
  const tTagLabel = useTranslations("TagLabel") as unknown as MessageResolver;
  const tTagValue = useTranslations("TagValue") as unknown as MessageResolver;
  const locale = useLocale();
  const mapRef = useRef<MapRef | null>(null);

  const { tilesPath, initialViewState, hasData } = useMapData({ dataset });
  const profile = useMemo(() => geometryProfile(dataset), [dataset]);

  const {
    selectedFeature,
    handleFeatureClick,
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

  // Schema types this optional (input/output asymmetry at the API boundary), so
  // memoize the []-fallback to a stable reference the filterDimensions dep can use.
  const filterableTags = useMemo(
    () => dataset.template.filterableTags ?? [],
    [dataset.template.filterableTags]
  );
  const storedDimensions = dataset.stats?.filterDimensions;
  const filterDimensions = useMemo(
    () => resolveFilterDimensions(filterableTags, storedDimensions),
    [filterableTags, storedDimensions]
  );

  // Curated tag themes from the allow-list — no auto-detection
  const curatedThemes = useMemo(
    () => buildCuratedThemesFromDimensions(filterDimensions),
    [filterDimensions]
  );

  const ageDimension = useMemo(
    () => filterDimensions.find((d) => d.kind === "age"),
    [filterDimensions]
  );

  // Legend state: which view colors the map, which categories are hidden
  const [activeViewId, setActiveViewId] = useState(
    () =>
      findOpeningTheme(curatedThemes, dataset.template.defaultView)?.field ??
      AGE_VIEW_ID
  );
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());

  const activeTheme = useMemo(
    () => curatedThemes.find((theme) => theme.field === activeViewId) ?? null,
    [curatedThemes, activeViewId]
  );

  // A stale view id (data changed underneath) resets to the age view so the
  // hidden set cannot carry ids from the vanished view
  useEffect(() => {
    if (!activeTheme && activeViewId !== AGE_VIEW_ID) {
      setActiveViewId(AGE_VIEW_ID);
      setHiddenIds(new Set());
    }
  }, [activeTheme, activeViewId]);

  const views: LegendViewOption[] = useMemo(
    () => [
      { id: AGE_VIEW_ID, label: t("lastEditedLegend") },
      ...curatedThemes.map((theme) => ({
        id: theme.field,
        label: tagLabel(tTagLabel, theme.field),
      })),
    ],
    [curatedThemes, t, tTagLabel]
  );

  const categories: LegendCategory[] = useMemo(() => {
    if (!activeTheme) {
      return (ageDimension?.values ?? []).map(({ value, count }) => ({
        ...ageLegendRow(value as AgeCategory, t),
        count,
      }));
    }
    return buildLegendRows(activeTheme, {
      localizeValue: (value) => tagValue(tTagValue, activeTheme.field, value),
      locale,
      otherLabel: t("legendOther"),
      missingLabel: t("legendMissing"),
    });
  }, [activeTheme, ageDimension, t, tTagValue, locale]);

  const visibilityFilter = useMemo(
    () =>
      activeTheme
        ? buildTagVisibilityFilter(activeTheme, hiddenIds)
        : buildAgeVisibilityFilter(hiddenIds),
    [activeTheme, hiddenIds]
  );

  const handleViewChange = useCallback((viewId: string) => {
    setActiveViewId(viewId);
    setHiddenIds(new Set());
  }, []);

  const handleToggle = useCallback((categoryId: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }, []);

  return (
    <div className="flex flex-col h-full">
      {/* Map */}
      <div className="flex-1 relative">
        {tilesPath && (
          /* physical-direction: the map is not mirrored, zoom stays top-left */
          <div className="absolute z-10 top-4 right-4">
            <InteractiveLegend
              views={views}
              activeViewId={activeTheme ? activeTheme.field : AGE_VIEW_ID}
              categories={categories}
              hiddenIds={hiddenIds}
              onViewChange={handleViewChange}
              onToggle={handleToggle}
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
                curatedTheme={activeTheme}
                visibilityFilter={visibilityFilter}
              />
            )}
            {/* Panel writes age paint to the shared layers; keep it out of
                curated-theme views so it cannot stomp their colors */}
            {!activeTheme && <StyleTuningPanel profile={profile} />}
            {selectedFeature && (
              <Source
                id="highlight-feature"
                type="geojson"
                data={{
                  type: "Feature",
                  geometry: selectedFeature.geometry,
                  properties: selectedFeature.properties,
                }}
              >
                <Layer
                  id="highlight-fill"
                  type="fill"
                  beforeId={BASEMAP_LABELS_ANCHOR}
                  filter={["==", "$type", "Polygon"]}
                  paint={{
                    "fill-color": "#0b4ad8",
                    "fill-opacity": 0.3,
                  }}
                />
                <Layer
                  id="highlight-stroke"
                  type="line"
                  beforeId={BASEMAP_LABELS_ANCHOR}
                  filter={["!=", "$type", "Point"]}
                  paint={{
                    "line-color": "#0b4ad8",
                    "line-width": 3,
                    "line-opacity": 1,
                  }}
                />
                {/* Point filter: without it a selected polygon/line gets a
                    circle drawn on every vertex */}
                <Layer
                  id="highlight-point"
                  type="circle"
                  beforeId={BASEMAP_LABELS_ANCHOR}
                  filter={["==", "$type", "Point"]}
                  paint={{
                    "circle-radius": 6,
                    "circle-color": "#0b4ad8",
                    "circle-stroke-width": 2,
                    "circle-stroke-color": "#06256d",
                  }}
                />
              </Source>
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
