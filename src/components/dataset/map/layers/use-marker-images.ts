import { useEffect, useState } from "react";
import { useMap } from "react-map-gl/maplibre";
import type { Map as MapLibreMap } from "maplibre-gl";
import { getTemplateIconSymbol } from "@/lib/category-icons";
import { PALETTES } from "@/lib/map-palettes";
import {
  DEFAULT_STYLE_KNOBS,
  MARKER_HOVER_RING_IMAGE,
  MARKER_RING_IMAGE,
  hollowMarkerImageName,
  markerGlyphColor,
  markerImageName,
  type MapStyleKnobs,
} from "./map-style";

const IMAGE_PIXEL_RATIO = 3;
// Room for the antialiased edge
const EDGE = 0.5;

type TemplateIcon = NonNullable<ReturnType<typeof getTemplateIconSymbol>>;

const sprites = new Map<string, Promise<Document>>();
const glyphs = new Map<string, Promise<HTMLImageElement>>();

function loadSprite(url: string) {
  let sprite = sprites.get(url);
  if (!sprite) {
    sprite = fetch(url)
      .then((response) => response.text())
      .then((text) => new DOMParser().parseFromString(text, "image/svg+xml"));
    sprites.set(url, sprite);
  }
  return sprite;
}

function loadGlyph(icon: TemplateIcon, color: string) {
  const key = `${icon.sprite}#${icon.id}|${color}`;
  let glyph = glyphs.get(key);
  if (!glyph) {
    glyph = loadSprite(icon.sprite).then(async (sprite) => {
      const symbol = sprite.getElementById(icon.id);
      if (!symbol) throw new Error(`No icon ${icon.id} in the sprite`);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${symbol.getAttribute("viewBox")}" width="96" height="96" fill="${color}">${symbol.innerHTML}</svg>`;
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await image.decode();
      return image;
    });
    glyphs.set(key, glyph);
  }
  return glyph;
}

function drawImage(halfSize: number, draw: (context: CanvasRenderingContext2D) => void) {
  const size = Math.ceil(2 * halfSize * IMAGE_PIXEL_RATIO);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.scale(IMAGE_PIXEL_RATIO, IMAGE_PIXEL_RATIO);
  context.translate(halfSize, halfSize);
  draw(context);
  return context.getImageData(0, 0, size, size);
}

function ring(context: CanvasRenderingContext2D, innerRadius: number, width: number, color: string) {
  if (width <= 0) return;
  context.beginPath();
  context.arc(0, 0, innerRadius + width / 2, 0, 2 * Math.PI);
  context.lineWidth = width;
  context.strokeStyle = color;
  context.stroke();
}

function drawMarker(
  glyph: HTMLImageElement,
  discColor: string,
  ringColor: string,
  { radius, ringWidth, glyphSize }: MapStyleKnobs["marker"]
) {
  return drawImage(radius + ringWidth + EDGE, (context) => {
    context.beginPath();
    context.arc(0, 0, radius + EDGE, 0, 2 * Math.PI);
    context.fillStyle = discColor;
    context.fill();
    ring(context, radius, ringWidth, ringColor);
    context.drawImage(glyph, -glyphSize / 2, -glyphSize / 2, glyphSize, glyphSize);
  });
}

function drawHoverRing({ marker, highlight }: MapStyleKnobs) {
  return drawImage(marker.radius + highlight.hoverWidth + EDGE, (context) => {
    ring(context, marker.radius, highlight.hoverWidth, highlight.color);
  });
}

function drawSelectedRing({ marker, highlight }: MapStyleKnobs) {
  const { selectedWidth, haloWidth } = highlight;
  return drawImage(marker.radius + selectedWidth + haloWidth + EDGE, (context) => {
    ring(context, marker.radius, selectedWidth, highlight.color);
    ring(context, marker.radius + selectedWidth, haloWidth, highlight.haloColor);
  });
}

// What each map's images were last drawn from, to skip identical redraws
const drawnStyles = new WeakMap<MapLibreMap, string>();

/** False for a template without an icon. */
export async function addMarkerImages(
  map: MapLibreMap,
  templateId: string,
  colors: string[],
  knobs: MapStyleKnobs = DEFAULT_STYLE_KNOBS,
  isStale: () => boolean = () => false
) {
  const icon = getTemplateIconSymbol(templateId);
  if (!icon) return false;
  const styleKey = JSON.stringify([templateId, colors, knobs.marker, knobs.highlight]);
  // A replaced map style drops every image
  if (drawnStyles.get(map) === styleKey && map.hasImage(MARKER_RING_IMAGE)) return true;

  const { missingRing, hollowFill } = PALETTES.categorical;
  const images: [name: string, image: ImageData][] = [
    [
      hollowMarkerImageName(templateId),
      drawMarker(await loadGlyph(icon, missingRing), hollowFill, missingRing, knobs.marker),
    ],
    [MARKER_HOVER_RING_IMAGE, drawHoverRing(knobs)],
    [MARKER_RING_IMAGE, drawSelectedRing(knobs)],
  ];
  for (const color of colors) {
    const glyph = await loadGlyph(icon, markerGlyphColor(color, knobs));
    images.push([
      markerImageName(templateId, color),
      drawMarker(glyph, color, knobs.point.strokeColor, knobs.marker),
    ]);
  }
  if (isStale()) return false;
  for (const [name, image] of images) {
    if (map.hasImage(name)) map.removeImage(name);
    map.addImage(name, image, { pixelRatio: IMAGE_PIXEL_RATIO });
  }
  drawnStyles.set(map, styleKey);
  return true;
}

/** True once the marker layers can draw this template's images in these colors. */
/** Pass `colors` memoized: a new array redraws the images. */
export function useMarkerImages(templateId: string | undefined, colors: string[]) {
  const { current: mapRef } = useMap();
  const imagesKey = templateId && JSON.stringify([templateId, colors]);
  const [readyFor, setReadyFor] = useState<string | null>(null);

  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map || !templateId || !imagesKey) return;
    let cancelled = false;
    addMarkerImages(map, templateId, colors)
      .then((drawn) => {
        if (drawn && !cancelled) setReadyFor(imagesKey);
      })
      // Markers are an extra: without the icon the plain dots stay
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [mapRef, templateId, colors, imagesKey]);

  return Boolean(imagesKey) && readyFor === imagesKey;
}
