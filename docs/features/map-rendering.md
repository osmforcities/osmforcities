# Map Rendering

Shared decisions for all dataset maps (dataset page + home featured card).

## View state (zoom-to-area)

`computeInitialViewState(area, dataBounds)` in `src/lib/utils.ts` is the single entry point — no hand-rolled `fitBounds` in map components.

1. Small area bbox (span <= 0.25 deg): fit area bounds.
2. Else center on the admin centre at zoom 12 — large bboxes are untrustworthy. If the centre is far from the data bbox, fit data bounds instead.
3. Fallback: area bounds -> data bounds -> world.

New map surfaces must select `bounds`, `centerLat`, `centerLon` on the area and go through this function.

## Basemap

**OpenFreeMap `positron`** (vector, OpenMapTiles schema) since [#737]. The style is vendored at `src/lib/basemap/positron.json` and wired in `src/lib/map-tiles.ts`. Tiles, glyphs and sprites load from OpenFreeMap; no API key.

A vector basemap is required for labels above the data (below), label language ([#361]) and a dark style ([#467]).

Terms: attribution is required. MapLibre adds it from the source TileJSON (OpenFreeMap, OpenMapTiles, OpenStreetMap), so the attribution control stays. The public instance has no SLA; self-hosting the OpenFreeMap build is the fallback. Licences of the vendored style are in `src/lib/basemap/NOTICE.md`.

**Basemap labels render above the dataset layers.** Every dataset layer (tiles group with its highlight layers, AOI boundary) mounts with `beforeId={BASEMAP_LABELS_ANCHOR}`, the style's first symbol layer. The wash sits just below that layer. A new data layer must pass the same `beforeId`, or MapLibre appends it on top of the labels.

## Style

Single source of truth: `src/components/dataset/map/layers/map-style.ts` (`DEFAULT_STYLE_KNOBS`). Rationale for each choice is commented inline there. Highlights: warm-recent age ramp (red and amber = recent, gray = old), old lines and fills fade, washed basemap, olive AOI boundary, size reinforces recency. Live-tune via the dev-only Tune panel (osmforcities-map-style-tuning skill).

### Point looks

Points take a sparse or a dense look from the dataset's stored local density (`geometryMix.pointsPerKm2`, [ADR 0003](../adr/0003-map-looks-read-local-density.md)): dense from 75 per km2. Sparse points are larger dots at city zoom, dense ones small, and both grow with zoom and meet from z15. Datasets baked before the tiler stored the number fall back to a count over the bbox (`geometryProfile()`).

- The default view adds the age boost to each dot, so newer edits are larger.
- Tag views use the same look at the default view's majority size (very old), so switching views changes only colors.
- Untagged points in a tag view are hollow (white fill, gray ring) and drawn below the tagged ones. The legend's missing row is hollow too.

### Polygon and line looks

Polygons take a sparse or a dense look from `geometryMix.areasPerKm2`, dense from 75 per km2, same fallback as points. A dataset whose mean polygon is over 0.01 km2 (`areaKm2 / areas`) takes the dense look however sparse: a dot-sized outline bloats canals and lagoons. Every view, tag views included, draws the same outlines.

- Sparse: an outline in the fill's own color, 70% of the dataset's point diameter, with a white ring drawn under the fills. A small polygon reads like a dot at city zoom.
- Dense: a 1 px outline in the fill's color.
- Street zoom: the outline turns into a thin dark separator between neighbors (dense z13 to z14, sparse z14 to z16), and the ring fades out.
- Lines: one width curve, 1.5, 2 and 5 px at z8, z13 and z18. Wider merges parallel tracks into ribbons (Tokyo rail).
- Untagged polygons in a tag view are hollow (white fill, gray outline), untagged lines gray, both below the tagged ones.

### Highlight

Hover and selection are map feature state on the feature itself. The tiles source promotes `@id`, and `useFeatureSelection` sets `hover` and `selected` on the hit.

- Hover: a thin dark ring. Selected: a wider dark ring with a white halo outside it. The feature keeps its color in every view.
- The rings are layers of the tiles source, one halo and one ring per geometry kind. Every feature is in them and only a highlighted one is opaque. Each shares the layout of the layer it rings. Line and point rings sit above every data layer. Polygon rings sit under the line and point layers, so a selected area never covers what is inside it.
- A selected point is redrawn above its neighbors.
- A polygon's ring is a casing around its outline, so it closes into a round ring when the polygon is dot-sized at city zoom. A highlighted polygon's outline is redrawn on top. A selected polygon's fill is redrawn on top too, opaque, which hides the casing's inner side on larger polygons. A hovered one keeps its fill, and its thin ring reads as a border across the edge.
- The polygon outline is interactive: at city zoom a small polygon's fill is subpixel, so the outline is the only mark under the pointer.
- Selecting another feature, clicking off the data or closing the panel clears the ring.
- Out of scope: a selected feature that the tiles drop at a lower zoom loses its ring when zooming out.

### Icon markers

On datasets sparse enough to carry them, every point and every polygon gets a disc with the template's icon, in the feature's color for the current view. Markers are all or nothing at a given zoom: below the start zoom the dataset stays plain dots and shapes, so icons never mix with dots.

- Start zoom (`markerStartZoom()`): the zoom at which a marker's reach, twice its 27 px, equals the cell size where at most 75% of points and polygons share a cell with another feature. It reads `geometryMix.cellOverlap`, stored from the tiler's stats. Never before z11. A dataset that would start after z14 is a texture (buildings, trees) and gets none.
- No markers where polygons are the main kind and their mean area is 20,000 m2 or more (parks), and none on datasets without `cellOverlap` (baked before it was stored).
- Close markers overlap, newer and tagged on top. Hiding them on collision would mix icons and dots.
- One raster image per template and disc color, with ring and icon baked in (`use-marker-images.ts`), so overlapping markers cover each other whole and a template switch never shows a stale icon. A light disc gets a dark icon.
- Markers show at once from the start zoom, with no fade: a half-shown marker over its dot would mix icons and dots.
- Polygons sit under their marker at its center. Once markers are drawn, polygons reach their true size at the start zoom, without the thick sparse outline, so a building does not stick out around its marker. Without markers (no template icon, images not loaded yet) the thick outline stays.
- Markers are interactive. A hovered marker gets a thin dark ring, a selected one a dark ring with a white halo, each its own image and layer, opaque only on the highlighted feature.
- Draw order: newer and tagged markers on top within each layer. Point markers always sit above polygon markers.
- The Tune panel's Icon markers group holds every marker knob. It restyles markers live, but a dataset without markers at load needs a reload after the knobs change.
- Out of scope: a polygon split by a tile edge can get two markers. The large-area rule is per dataset, not per feature. Icons on dense datasets.

## Style gallery

Verify style changes on the dev-only gallery at `/en/dev/map-gallery` (404 outside `next dev`). It renders each case in `src/lib/map-gallery.ts` at z11, z12, z14 and z16 around the same center, drawn from its served archive. Fixed zooms are the point, so the gallery skips `computeInitialViewState`.

The grid is the picker. Clicking a cell opens that case at that zoom in a big live map, which is the dataset page's `DatasetFullMap` with its legend and view switch, so curated tag views can be checked too.

- Add a case: one line in `GALLERY_CASES` (label, template id, OSM relation id).
- Create each case's dataset locally by opening `/en/area/<osmRelationId>/dataset/<templateId>` while signed in. A missing one shows a placeholder.
- Rows need the local tiler (`TILER_URL`, see [large-datasets.md](large-datasets.md)). The gallery 404s in production but still ships in the build, like the Tune panel.
- Out of scope: screenshots and visual diffs.

## Test datasets

Verify zoom/style changes on BOTH the dataset page and the home featured card. Populate by opening `/en/area/<areaId>/dataset/<templateId>`, which creates the dataset (never SQL), feature via the dataset page admin button.

| Dataset | Relation | Exercises |
| --- | --- | --- |
| Bus Stops in Luanda | 1802546 | Large bbox -> admin-centre path, sparse points |
| Banks in Altamira | 185554 | Huge municipality, tight data cluster |
| Cycleways in Recife | 303585 | Small-bounds control — must fit area bounds |
| Cycleways in Amsterdam | 271110 | Just-over-threshold city, dense lines |
| Bus Stops in Sao Paulo | 298285 | Large bbox, 18k points (density/perf) |

[#467]: https://github.com/osmforcities/osmforcities/issues/467
[#737]: https://github.com/osmforcities/osmforcities/issues/737
[#361]: https://github.com/osmforcities/osmforcities/issues/361
