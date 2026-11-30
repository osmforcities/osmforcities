"use client";

import { useCallback, useEffect, useState } from "react";
import { useMap } from "react-map-gl/maplibre";
import type { AgeCategory } from "@/lib/feature-age";
import type { GeometryProfile } from "@/lib/geometry-profile";
import { BASEMAP_WASH_LAYER_ID } from "@/lib/map-tiles";
import {
  DEFAULT_STYLE_KNOBS,
  buildDatasetLayers,
  buildMarkerLayers,
  hasDensePolygonLook,
  markerDiscColors,
  markerStartZoom,
  pointLook,
  type AgeCategoryColors,
  type MapStyleKnobs,
  type PointLook,
} from "./layers/map-style";
import {
  POLYGON_RING_LAYER_ID,
  POLYGON_LAYER_ID,
  POLYGON_STROKE_LAYER_ID,
  LINE_LAYER_ID,
  POINT_LAYER_ID,
  HIGHLIGHT_LAYERS,
  MARKER_LAYERS,
} from "./layers/layer-ids";
import { addMarkerImages } from "./layers/use-marker-images";

const AGE_CATEGORIES: { key: AgeCategory; label: string }[] = [
  { key: "recent", label: "Recent" },
  { key: "medium", label: "Medium" },
  { key: "older", label: "Older" },
  { key: "very-old", label: "Very old" },
];

// Candidate age palettes for the palette dropdown. All keep contrast against
// the washed basemap; the high-contrast group keeps chroma on every step so
// the very-old majority never fades out
const AGE_PALETTES: Record<string, AgeCategoryColors> = {
  // CARTO BluGrn (previous default; pale light end lost the very-old dots)
  "blu-grn": {
    recent: "#1d4f60",
    medium: "#36877a",
    older: "#6dbc90",
    "very-old": "#c4e6c3",
  },
  // Hand-built single-hue teal, palest light end
  "teal-ramp": {
    recent: "#0f5c54",
    medium: "#2f9e8f",
    older: "#7fb8ad",
    "very-old": "#cbd5d1",
  },
  // ColorBrewer BuGn (blue-green, warmer light end)
  bugn: {
    recent: "#238b45",
    medium: "#66c2a4",
    older: "#b2e2e2",
    "very-old": "#e5f5f9",
  },
  // CARTO DarkMint (deeper, bluer dark end)
  "dark-mint": {
    recent: "#123f5a",
    medium: "#3a7c89",
    older: "#7bbcb0",
    "very-old": "#d2fbd4",
  },
  // The four below skip the palest ramp steps so the very-old majority
  // keeps enough chroma to stay visible against the washed basemap
  // CARTO Emrld (saturated green light end)
  emrld: {
    recent: "#105965",
    medium: "#4c9b82",
    older: "#6cc08b",
    "very-old": "#97e196",
  },
  // CARTO Teal (steely, most muted light end of this group)
  teal: {
    recent: "#2a5674",
    medium: "#4f90a6",
    older: "#85c4c9",
    "very-old": "#a8dbd9",
  },
  // ColorBrewer YlGnBu (blue dark end, warm green-yellow light end)
  ylgnbu: {
    recent: "#225ea8",
    medium: "#41b6c4",
    older: "#7fcdbb",
    "very-old": "#c7e9b4",
  },
  // ColorBrewer GnBu (strong blue dark end, minty light end)
  gnbu: {
    recent: "#08589e",
    medium: "#4eb3d3",
    older: "#7bccc4",
    "very-old": "#a8ddb5",
  },
  "warm-recent": DEFAULT_STYLE_KNOBS.colors,
  viridis: {
    recent: "#414487",
    medium: "#2a788e",
    older: "#22a884",
    "very-old": "#7ad151",
  },
  // CARTO Sunset picks: purple recent -> amber old, warm against cool basemap
  sunset: {
    recent: "#5c53a5",
    medium: "#a059a0",
    older: "#eb7f86",
    "very-old": "#fac484",
  },
  // Context-vs-accent: old features are visible neutral slates, color is
  // spent entirely on recency (brand-adjacent greens)
  "slate-accent": {
    recent: "#14532d",
    medium: "#15803d",
    older: "#64748b",
    "very-old": "#94a3b8",
  },
  // ColorBrewer Blues compressed into the mid-dark range; very-old is a
  // full mid-tone, not a tint
  blues: {
    recent: "#08306b",
    medium: "#2171b5",
    older: "#6baed6",
    "very-old": "#9ecae1",
  },
};

// Dev-only live style tuner: writes straight to the map with
// setPaintProperty, so knob changes restyle instantly without a recompile.
// Tuned values are exported via "Copy values" and pasted back into
// DEFAULT_STYLE_KNOBS in map-style.ts.

// Dev-only UI, intentionally not translated
const TEXT = {
  tune: "Tune",
  title: "Style tuning",
  close: "Close",
  palette: "Palette",
  custom: "custom",
  reset: "Reset",
  copy: "Copy values",
  copied: "Copied",
  noMarkers: "No markers at these settings",
  markersFrom: (zoom: string) => `Markers from z${zoom}`,
};

type StyleTuningPanelProps = {
  profile: GeometryProfile;
  templateId: string;
  ageClockS: number | null;
};

const MARKER_KNOBS: {
  key: keyof MapStyleKnobs["marker"];
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: "maxCrowdedShare", label: "Max crowded share", min: 0, max: 1, step: 0.05 },
  { key: "earliestZoom", label: "Earliest zoom", min: 8, max: 16, step: 0.5 },
  { key: "latestZoom", label: "Latest zoom", min: 10, max: 18, step: 0.5 },
  { key: "largeAreaM2", label: "Large area m2", min: 0, max: 100_000, step: 1_000 },
  { key: "radius", label: "Radius", min: 4, max: 20, step: 0.5 },
  { key: "ringWidth", label: "Ring width", min: 0, max: 4, step: 0.25 },
  { key: "glyphSize", label: "Icon size", min: 6, max: 24, step: 1 },
  { key: "padding", label: "Padding", min: 0, max: 8, step: 0.5 },
];

const POINT_LOOK_KNOBS: { key: keyof PointLook; label: string; max: number; step: number }[] = [
  { key: "radiusZ10", label: "Radius z10", max: 8, step: 0.25 },
  { key: "radiusZ12", label: "Radius z12", max: 8, step: 0.25 },
  { key: "radiusZ15", label: "Radius z15", max: 12, step: 0.5 },
  { key: "radiusZ18", label: "Radius z18", max: 16, step: 0.5 },
  { key: "strokeZ10", label: "Stroke z10", max: 2, step: 0.25 },
  { key: "strokeZ12", label: "Stroke z12", max: 2, step: 0.25 },
  { key: "strokeZ15", label: "Stroke z15", max: 4, step: 0.25 },
];

function Knob({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-gray-600">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1"
      />
      <span className="w-8 shrink-0 text-end tabular-nums text-gray-900">
        {value}
      </span>
    </label>
  );
}

function ColorKnob({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-gray-600">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-5 w-8 cursor-pointer border-0 bg-transparent p-0"
      />
      <span className="tabular-nums text-gray-900">{value}</span>
    </label>
  );
}

function Group({
  title,
  children,
  defaultOpen,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="border-t border-gray-100 pt-1">
      <summary className="cursor-pointer select-none text-xs font-medium text-gray-900">
        {title}
      </summary>
      <div className="mt-1 space-y-1">{children}</div>
    </details>
  );
}

function StyleTuningPanelInner({ profile, templateId, ageClockS }: StyleTuningPanelProps) {
  const { current: mapRef } = useMap();
  const [open, setOpen] = useState(false);
  const [knobs, setKnobs] = useState<MapStyleKnobs>(DEFAULT_STYLE_KNOBS);
  const [zoom, setZoom] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const update = useCallback((mutate: (draft: MapStyleKnobs) => void) => {
    setKnobs((prev) => {
      const next = structuredClone(prev);
      mutate(next);
      return next;
    });
  }, []);

  const startZoom = markerStartZoom(profile, knobs);

  // Zoom readout so stop values (z12/z15/z18) can be judged in context
  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map) return;
    const onMove = () => setZoom(map.getZoom());
    onMove();
    map.on("move", onMove);
    return () => {
      map.off("move", onMove);
    };
  }, [mapRef]);

  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map) return;
    // Layers mount conditionally per geometry type, hence the getLayer guard
    const setPaint = (layer: string, prop: string, value: unknown) => {
      if (map.getLayer(layer)) {
        map.setPaintProperty(layer, prop as never, value as never);
      }
    };

    setPaint(
      BASEMAP_WASH_LAYER_ID,
      "background-opacity",
      knobs.basemapWashOpacity
    );

    const markersShown = Boolean(map.getLayer(MARKER_LAYERS[0].id));
    const agePaint = { theme: null, ageClockS };
    const { polygon, line, point, highlight } = buildDatasetLayers(
      profile,
      agePaint,
      knobs,
      markersShown
    );
    const layers = {
      [POINT_LAYER_ID]: point,
      [LINE_LAYER_ID]: line,
      [POLYGON_RING_LAYER_ID]: polygon.ring,
      [POLYGON_LAYER_ID]: polygon.fill,
      [POLYGON_STROKE_LAYER_ID]: polygon.outline,
      ...Object.fromEntries(
        HIGHLIGHT_LAYERS.map(({ key, id }) => [id, highlight[key]])
      ),
    };
    for (const [layer, { paint }] of Object.entries(layers)) {
      for (const [prop, value] of Object.entries(paint)) {
        setPaint(layer, prop, value);
      }
    }

    let cancelled = false;
    if (markersShown) {
      for (const { id } of MARKER_LAYERS) {
        map.setLayoutProperty(id, "visibility", startZoom === null ? "none" : "visible");
      }
    }
    if (startZoom !== null && markersShown) {
      const markers = buildMarkerLayers(startZoom, templateId, agePaint, knobs);
      addMarkerImages(map, templateId, markerDiscColors(null, knobs), knobs, () => cancelled)
        .then(() => {
          if (cancelled) return;
          for (const { key, id } of MARKER_LAYERS) {
            if (!map.getLayer(id)) continue;
            map.setLayerZoomRange(id, markers[key].minzoom ?? 0, 24);
            map.setLayoutProperty(id, "icon-image", markers[key].layout["icon-image"] as never);
            for (const [prop, value] of Object.entries(markers[key].paint)) {
              setPaint(id, prop, value);
            }
          }
        })
        .catch(() => undefined);
    }

    setPaint("aoi-boundary", "line-color", knobs.boundary.color);
    setPaint("aoi-boundary", "line-width", knobs.boundary.width);
    setPaint("aoi-boundary", "line-opacity", knobs.boundary.opacity);
    return () => {
      cancelled = true;
    };
  }, [mapRef, knobs, profile, templateId, startZoom, ageClockS]);

  const copyValues = () => {
    const payload = JSON.stringify(knobs, null, 2);
    navigator.clipboard.writeText(payload);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        // physical-direction: the map is not mirrored, so overlays keep its corners
        className="absolute bottom-8 left-2 z-10 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs shadow-sm hover:bg-gray-50"
      >
        {TEXT.tune}
      </button>
    );
  }

  return (
    // physical-direction: the map is not mirrored, so overlays keep its corners
    <div className="absolute bottom-8 left-2 z-10 max-h-[70%] w-72 space-y-2 overflow-y-auto rounded-md border border-gray-300 bg-white p-3 shadow-md">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-900">
          {TEXT.title}
          {zoom !== null ? ` — z${zoom.toFixed(1)}` : ""}
        </span>
        <button
          onClick={() => setOpen(false)}
          className="text-xs text-gray-500 hover:text-gray-900"
        >
          {TEXT.close}
        </button>
      </div>

      <Group title="Basemap" defaultOpen>
        <Knob
          label="Wash opacity"
          value={knobs.basemapWashOpacity}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => update((k) => (k.basemapWashOpacity = v))}
        />
      </Group>

      <Group title="Points" defaultOpen>
        <Knob
          label="Dense from /km2"
          value={knobs.point.denseFrom}
          min={5}
          max={500}
          step={5}
          onChange={(v) => update((k) => (k.point.denseFrom = v))}
        />
        <ColorKnob
          label="Stroke color"
          value={knobs.point.strokeColor}
          onChange={(v) => update((k) => (k.point.strokeColor = v))}
        />
      </Group>

      {(["sparse", "dense"] as const).map((name) => (
        <Group
          key={name}
          title={`${name} points${pointLook(profile.pointsPerKm2, knobs) === knobs.point[name] ? " (this dataset)" : ""}`}
          defaultOpen
        >
          {POINT_LOOK_KNOBS.map(({ key, label, max, step }) => (
            <Knob
              key={key}
              label={label}
              value={knobs.point[name][key]}
              min={0}
              max={max}
              step={step}
              onChange={(v) => update((k) => (k.point[name][key] = v))}
            />
          ))}
        </Group>
      ))}

      <Group title="Radius boost by age" defaultOpen>
        {AGE_CATEGORIES.map(({ key, label }) => (
          <Knob
            key={key}
            label={label}
            value={knobs.radiusBoost[key]}
            min={-2}
            max={6}
            step={0.5}
            onChange={(v) => update((k) => (k.radiusBoost[key] = v))}
          />
        ))}
      </Group>

      <Group title="Opacity by age" defaultOpen>
        {AGE_CATEGORIES.map(({ key, label }) => (
          <Knob
            key={key}
            label={label}
            value={knobs.point.opacity[key]}
            min={0.1}
            max={1}
            step={0.05}
            onChange={(v) => update((k) => (k.point.opacity[key] = v))}
          />
        ))}
      </Group>

      <Group title="Recent emphasis" defaultOpen>
        <Knob
          label="Halo width"
          value={knobs.recent.haloWidth}
          min={0}
          max={4}
          step={0.5}
          onChange={(v) => update((k) => (k.recent.haloWidth = v))}
        />
      </Group>

      <Group title="Age colors" defaultOpen>
        <label className="flex items-center gap-2 text-xs">
          <span className="w-24 shrink-0 text-gray-600">{TEXT.palette}</span>
          <select
            className="min-w-0 flex-1 rounded border border-gray-300 px-1 py-0.5"
            value={
              Object.entries(AGE_PALETTES).find(
                ([, palette]) =>
                  JSON.stringify(palette) === JSON.stringify(knobs.colors)
              )?.[0] ?? "custom"
            }
            onChange={(e) => {
              const palette = AGE_PALETTES[e.target.value];
              if (palette) update((k) => (k.colors = { ...palette }));
            }}
          >
            {Object.keys(AGE_PALETTES).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value="custom" disabled>
              {TEXT.custom}
            </option>
          </select>
        </label>
        {AGE_CATEGORIES.map(({ key, label }) => (
          <ColorKnob
            key={key}
            label={label}
            value={knobs.colors[key]}
            onChange={(v) => update((k) => (k.colors[key] = v))}
          />
        ))}
      </Group>

      <Group title="Boundary" defaultOpen>
        <ColorKnob
          label="Color"
          value={knobs.boundary.color}
          onChange={(v) => update((k) => (k.boundary.color = v))}
        />
        <Knob
          label="Width"
          value={knobs.boundary.width}
          min={0.5}
          max={6}
          step={0.5}
          onChange={(v) => update((k) => (k.boundary.width = v))}
        />
        <Knob
          label="Opacity"
          value={knobs.boundary.opacity}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(v) => update((k) => (k.boundary.opacity = v))}
        />
      </Group>

      <Group title="Lines">
        <Knob
          label="Width z8"
          value={knobs.line.widthZ8}
          min={0.5}
          max={8}
          step={0.5}
          onChange={(v) => update((k) => (k.line.widthZ8 = v))}
        />
        <Knob
          label="Width z13"
          value={knobs.line.widthZ13}
          min={0.5}
          max={8}
          step={0.5}
          onChange={(v) => update((k) => (k.line.widthZ13 = v))}
        />
        <Knob
          label="Width z18"
          value={knobs.line.widthZ18}
          min={1}
          max={16}
          step={0.5}
          onChange={(v) => update((k) => (k.line.widthZ18 = v))}
        />
      </Group>

      <Group title="Polygons" defaultOpen>
        <Knob
          label="Dense from /km2"
          value={knobs.polygon.denseFrom}
          min={5}
          max={500}
          step={5}
          onChange={(v) => update((k) => (k.polygon.denseFrom = v))}
        />
        <Knob
          label="Sparse max mean km2"
          value={knobs.polygon.sparseMaxMeanKm2}
          min={0.001}
          max={1}
          step={0.001}
          onChange={(v) => update((k) => (k.polygon.sparseMaxMeanKm2 = v))}
        />
        <ColorKnob
          label="Separator color"
          value={knobs.polygon.separatorColor}
          onChange={(v) => update((k) => (k.polygon.separatorColor = v))}
        />
        <Knob
          label="Separator width"
          value={knobs.polygon.separatorWidth}
          min={0}
          max={3}
          step={0.25}
          onChange={(v) => update((k) => (k.polygon.separatorWidth = v))}
        />
        <Knob
          label="Separator opacity"
          value={knobs.polygon.separatorOpacity}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => update((k) => (k.polygon.separatorOpacity = v))}
        />
      </Group>

      {(["sparse", "dense"] as const).map((name) => {
        const thisDataset = hasDensePolygonLook(profile, knobs) === (name === "dense");
        return (
          <Group
            key={name}
            title={`${name} polygons${thisDataset ? " (this dataset)" : ""}`}
            defaultOpen={thisDataset}
          >
            {name === "sparse" ? (
              <Knob
                label="Point diameter share"
                value={knobs.polygon.sparse.pointDiameterShare}
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => update((k) => (k.polygon.sparse.pointDiameterShare = v))}
              />
            ) : (
              ([["widthZ10", "Width z10"], ["widthZ12", "Width z12"]] as const).map(([key, label]) => (
                <Knob
                  key={key}
                  label={label}
                  value={knobs.polygon.dense[key]}
                  min={0}
                  max={6}
                  step={0.25}
                  onChange={(v) => update((k) => (k.polygon.dense[key] = v))}
                />
              ))
            )}
            {(["separatorFromZoom", "separatorToZoom"] as const).map((key) => (
              <Knob
                key={key}
                label={key === "separatorFromZoom" ? "Separator from z" : "Separator to z"}
                value={knobs.polygon[name][key]}
                min={12.5}
                max={18}
                step={0.5}
                onChange={(v) => update((k) => (k.polygon[name][key] = v))}
              />
            ))}
          </Group>
        );
      })}

      <Group title="Highlight">
        <ColorKnob
          label="Ring color"
          value={knobs.highlight.color}
          onChange={(v) => update((k) => (k.highlight.color = v))}
        />
        <ColorKnob
          label="Halo color"
          value={knobs.highlight.haloColor}
          onChange={(v) => update((k) => (k.highlight.haloColor = v))}
        />
        {(
          [
            ["hoverWidth", "Hover ring width"],
            ["selectedWidth", "Selected ring width"],
            ["haloWidth", "Halo width"],
          ] as const
        ).map(([key, label]) => (
          <Knob
            key={key}
            label={label}
            value={knobs.highlight[key]}
            min={0}
            max={6}
            step={0.25}
            onChange={(v) => update((k) => (k.highlight[key] = v))}
          />
        ))}
      </Group>

      <Group title="Icon markers">
        <p className="text-xs text-gray-600">
          {startZoom === null
            ? TEXT.noMarkers
            : TEXT.markersFrom(startZoom.toFixed(1))}
        </p>
        {MARKER_KNOBS.map(({ key, label, min, max, step }) => (
          <Knob
            key={key}
            label={label}
            value={knobs.marker[key]}
            min={min}
            max={max}
            step={step}
            onChange={(v) => update((k) => (k.marker[key] = v))}
          />
        ))}
      </Group>

      <Group title="Interpolation">
        <Knob
          label="Exp base"
          value={knobs.base}
          min={1}
          max={2}
          step={0.05}
          onChange={(v) => update((k) => (k.base = v))}
        />
      </Group>

      <div className="flex gap-2 border-t border-gray-100 pt-2">
        <button
          onClick={copyValues}
          className="flex-1 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50"
        >
          {copied ? TEXT.copied : TEXT.copy}
        </button>
        <button
          onClick={() => setKnobs(DEFAULT_STYLE_KNOBS)}
          className="flex-1 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50"
        >
          {TEXT.reset}
        </button>
      </div>
    </div>
  );
}

export function StyleTuningPanel(props: StyleTuningPanelProps) {
  if (process.env.NODE_ENV !== "development") return null;
  return <StyleTuningPanelInner {...props} />;
}
