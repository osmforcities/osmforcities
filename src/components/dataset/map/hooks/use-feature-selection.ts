import { useState, useCallback, useRef } from "react";
import type { MapLayerMouseEvent } from "react-map-gl/maplibre";
import type { Map as MapLibreMap, MapGeoJSONFeature } from "maplibre-gl";
import type { Feature } from "geojson";
import { hasDrawnTagsOnly } from "@/lib/dataset-tiles";
import { openedArchive } from "@/lib/pmtiles-protocol";
import { withFullTags, type TagSet } from "@/lib/tiles-full-tags";

export function toSelectedFeature(hit: MapGeoJSONFeature): Feature {
  // No spread: a tile hit's geometry is a prototype getter, which a spread copy drops
  const props = hit.properties;
  if (props && !props.id && props["@id"]) {
    return {
      type: "Feature",
      geometry: hit.geometry,
      properties: { ...props, id: props["@id"] },
    };
  }
  return hit;
}

export type FeatureSelectHandler = (
  feature: Feature | null,
  tagSet?: TagSet
) => void;

export async function selectFromTiles(
  feature: Feature,
  readFull: () => Promise<Feature | null>,
  select: FeatureSelectHandler,
  isLatestClick: () => boolean
): Promise<void> {
  select(feature, "loading");
  const full = await readFull();
  if (!isLatestClick()) return;
  select(full ?? feature, full ? "full" : "drawn");
}

type HighlightTarget = {
  map: MapLibreMap;
  source: string;
  sourceLayer?: string;
  id: string | number;
};

export function highlightTarget(
  event: MapLayerMouseEvent
): HighlightTarget | null {
  const hit = event.features?.[0];
  if (hit?.id === undefined) return null;
  return {
    map: event.target,
    source: hit.source,
    sourceLayer: hit.sourceLayer,
    id: hit.id,
  };
}

export function setHighlight(
  target: HighlightTarget | null,
  state: "hover" | "selected",
  on: boolean
) {
  // The source is gone once the map switched archives or unmounted
  if (!target?.map.getSource(target.source)) return;
  const { map, ...feature } = target;
  map.setFeatureState(feature, { [state]: on });
}

function sameTarget(a: HighlightTarget | null, b: HighlightTarget | null) {
  return a?.id === b?.id && a?.source === b?.source;
}

export function useFeatureSelection(onFeatureSelect?: FeatureSelectHandler) {
  const [cursor, setCursor] = useState<string>("grab");
  const latestClick = useRef(0);
  const hovered = useRef<HighlightTarget | null>(null);
  const selected = useRef<HighlightTarget | null>(null);

  const markSelected = useCallback((target: HighlightTarget | null) => {
    setHighlight(selected.current, "selected", false);
    selected.current = target;
    setHighlight(target, "selected", true);
  }, []);

  const handleFeatureClick = useCallback(
    async (event: MapLayerMouseEvent) => {
      const click = ++latestClick.current;
      markSelected(highlightTarget(event));
      const hit = event.features?.[0];
      if (!hit) {
        onFeatureSelect?.(null);
        return;
      }
      const feature = toSelectedFeature(hit);
      const map = event.target;
      const source = map.getSource(hit.source);
      if (!hasDrawnTagsOnly(map.getZoom(), source)) {
        onFeatureSelect?.(feature, "full");
        return;
      }
      await selectFromTiles(
        feature,
        () => withFullTags(feature, openedArchive(source), event.lngLat),
        (chosen, tagSet) => onFeatureSelect?.(chosen, tagSet),
        () => click === latestClick.current
      );
    },
    [onFeatureSelect, markSelected]
  );

  const handleMouseMove = useCallback((event: MapLayerMouseEvent) => {
    const target = highlightTarget(event);
    if (sameTarget(target, hovered.current)) return;
    setHighlight(hovered.current, "hover", false);
    hovered.current = target;
    setHighlight(target, "hover", true);
  }, []);

  const handleMouseEnter = useCallback(() => setCursor("pointer"), []);
  const handleMouseLeave = useCallback(() => {
    setCursor("grab");
    setHighlight(hovered.current, "hover", false);
    hovered.current = null;
  }, []);

  const handleDeselect = useCallback(() => {
    latestClick.current++;
    markSelected(null);
    onFeatureSelect?.(null);
  }, [onFeatureSelect, markSelected]);

  return {
    handleFeatureClick,
    handleMouseMove,
    handleMouseEnter,
    handleMouseLeave,
    handleDeselect,
    cursor,
  };
}
