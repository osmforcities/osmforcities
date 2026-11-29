import { describe, it, expect, vi } from "vitest";
import type { Feature, Point } from "geojson";
import type { MapGeoJSONFeature } from "maplibre-gl";
import type { MapLayerMouseEvent } from "react-map-gl/maplibre";
import {
  highlightTarget,
  moveHighlight,
  selectFromTiles,
  toSelectedFeature,
} from "../use-feature-selection";
import { POINT_LAYER_ID } from "../../layers/layer-ids";

const stop: Point = { type: "Point", coordinates: [-47.9, -15.79] };

// MapLibre's tile hits decode geometry in a prototype getter, so it is not an
// own property: a spread copy drops it.
class LazyTileHit {
  type = "Feature" as const;
  layer = { id: POINT_LAYER_ID };
  constructor(public properties: Record<string, unknown>) {}
  get geometry() {
    return stop;
  }
}

describe("toSelectedFeature", () => {
  it("keeps the geometry of a tile hit and maps @id to id", () => {
    const hit = new LazyTileHit({
      "@id": "node/1",
      highway: "bus_stop",
    }) as unknown as MapGeoJSONFeature;

    const feature = toSelectedFeature(hit);

    expect(feature.geometry).toEqual(stop);
    expect(feature.properties).toEqual({
      "@id": "node/1",
      id: "node/1",
      highway: "bus_stop",
    });
  });

  it("returns a hit that already has an id unchanged", () => {
    const hit = {
      type: "Feature",
      geometry: stop,
      properties: { id: "node/1", highway: "bus_stop" },
      layer: { id: POINT_LAYER_ID },
    } as unknown as MapGeoJSONFeature;

    expect(toSelectedFeature(hit)).toBe(hit);
  });
});

describe("selectFromTiles", () => {
  const drawn: Feature = {
    type: "Feature",
    geometry: stop,
    properties: { id: "node/1", "@id": "node/1", highway: "bus_stop" },
  };
  const full: Feature = {
    ...drawn,
    properties: { ...drawn.properties, name: "Central" },
  };

  it("selects as loading, then with the full tags", async () => {
    const select = vi.fn();

    await selectFromTiles(drawn, async () => full, select, () => true);

    expect(select.mock.calls).toEqual([
      [drawn, "loading"],
      [full, "full"],
    ]);
  });

  it("falls back to the drawn tags when the tile lacks the feature", async () => {
    const select = vi.fn();

    await selectFromTiles(drawn, async () => null, select, () => true);

    expect(select).toHaveBeenLastCalledWith(drawn, "drawn");
  });

  it("drops the read when a newer click or a deselect came first", async () => {
    const select = vi.fn();

    await selectFromTiles(drawn, async () => full, select, () => false);

    expect(select.mock.calls).toEqual([[drawn, "loading"]]);
  });
});

describe("highlight feature state", () => {
  function fakeMap(sources: string[] = ["dataset-tiles"]) {
    return {
      getSource: (id: string) => (sources.includes(id) ? {} : undefined),
      setFeatureState: vi.fn(),
    };
  }

  function mouseOn(map: ReturnType<typeof fakeMap>, id?: string) {
    return {
      target: map,
      features:
        id === undefined
          ? []
          : [{ id, source: "dataset-tiles", sourceLayer: "features" }],
    } as unknown as MapLayerMouseEvent;
  }

  it("targets the hit by its promoted id, source and source layer", () => {
    const map = fakeMap();
    expect(highlightTarget(mouseOn(map, "way/7"))).toEqual({
      map,
      source: "dataset-tiles",
      sourceLayer: "features",
      id: "way/7",
    });
  });

  it("has no target off a feature or on a hit without an id", () => {
    const map = fakeMap();
    expect(highlightTarget(mouseOn(map))).toBeNull();
    const noId = {
      target: map,
      features: [{ source: "dataset-tiles" }],
    } as unknown as MapLayerMouseEvent;
    expect(highlightTarget(noId)).toBeNull();
  });

  it("clears the previous feature's ring before ringing the next one", () => {
    const map = fakeMap();
    const first = highlightTarget(mouseOn(map, "node/1"));
    const second = highlightTarget(mouseOn(map, "way/2"));

    const current = moveHighlight(null, first, "selected");
    expect(moveHighlight(current, second, "selected")).toBe(second);

    expect(map.setFeatureState.mock.calls).toEqual([
      [{ source: "dataset-tiles", sourceLayer: "features", id: "node/1" }, { selected: true }],
      [{ source: "dataset-tiles", sourceLayer: "features", id: "node/1" }, { selected: false }],
      [{ source: "dataset-tiles", sourceLayer: "features", id: "way/2" }, { selected: true }],
    ]);
  });

  it("clears the ring when nothing replaces it", () => {
    const map = fakeMap();
    const hovered = highlightTarget(mouseOn(map, "node/1"));

    expect(moveHighlight(hovered, null, "hover")).toBeNull();

    expect(map.setFeatureState.mock.calls).toEqual([
      [{ source: "dataset-tiles", sourceLayer: "features", id: "node/1" }, { hover: false }],
    ]);
  });

  it("skips a feature whose source the map no longer holds", () => {
    const map = fakeMap([]);
    const stale = {
      map,
      source: "dataset-tiles",
      sourceLayer: "features",
      id: "node/1",
    } as unknown as Parameters<typeof moveHighlight>[0];

    moveHighlight(stale, null, "hover");

    expect(map.setFeatureState).not.toHaveBeenCalled();
  });
});
