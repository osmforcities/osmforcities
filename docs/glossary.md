# Glossary

One meaning per word. When two words exist for the same thing, the first wins and the rest go under _Avoid_.

## Places and data

**Area**: A city or administrative region, identified by its OpenStreetMap relation id. _Avoid:_ city, region, boundary.

**Area page**: The page at `/area/{id}` where people browse an Area's Templates: common datasets, a topic picker and search. Topic and category pages sit below it. _Avoid:_ hub, area hub, landing.

**Overpass**: The query service the app asks for OpenStreetMap data. Templates are written in its language. _Avoid:_ OSM API, the database.

**Template**: A named Overpass question, such as "bicycle parking" or "buildings". Applied to an Area it defines a Dataset. _Avoid:_ query, layer.

**Topic**: A top-level Category, such as Mobility or Health. Groups Categories on the area page. _Avoid:_ super-category, group.

**Category**: A grouping of Templates under a Topic, such as Bicycle under Mobility. A Template belongs to exactly one, or directly to a Topic. _Avoid:_ tag, type.

**Catalog**: The full set of Templates, Categories and Topics, defined in `prisma/templates.yml` and `prisma/templates.i18n.yml`. _Avoid:_ cataloged, for a followed or featured Dataset (say followed or featured).

**Dataset**: One Template applied to one Area: its features, stats and map. The thing people open, follow and share. _Avoid:_ monitor, layer, snapshot.

**Feature**: One OpenStreetMap object (node, way or relation) in a Dataset: a bench, a bus stop, a building. _Avoid:_ resource, item, record.

**Snapshot**: The result of asking Overpass for a Dataset at one point in time. A refresh replaces it. _Avoid:_ fetch, run, update (a refresh is the act, a snapshot is the result).

**Stats**: The numbers derived from a snapshot: feature counts, geometry mix, edit recency, mappers, tag coverage. _Avoid:_ metrics, analytics.

**Follow**: A person's relationship to a Dataset that sends them report emails when its data changes. Followed datasets appear on the dashboard. Code names it save (`DatasetSave`, `savedBy`) and, in places, watch, until #320; the analytics events `dataset_save` and `dataset_unsave` keep their names ([ADR 0005](adr/0005-follow-is-the-user-facing-term.md)). _Avoid:_ save, watch, subscribe, bookmark (in UI copy and docs).

## Size

**Count probe**: The quick "how many elements are there?" question sent to Overpass before each bake, to size its budgets. On a first visit it runs after the page response. _Avoid:_ pre-flight, size check, estimate.

**Verdict**: The remembered timeout of a count probe that failed even on raised budgets. For 30 minutes the next bake goes to the tiler without asking the same expensive question again. _Avoid:_ cache, size check result.

**Cap**: The estimated size above which the app stores none of a Dataset's features and a bake gets raised Overpass budgets. _Avoid:_ limit, threshold, max size.

**Creation budget**: How many Datasets may be created in one hour, by anyone, before signed-out visitors can create no more (`ANON_DATASET_CREATE_PER_HOUR`). Signed-in visitors are never refused. The analytics event `anon_create_capped` keeps its name. _Avoid:_ cap, quota, rate limit.

**Human check**: The Cloudflare Turnstile check a signed-out visitor's browser passes before a Dataset is created for them (`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`). An existing Dataset needs none. The analytics event `anon_create_unverified` records a refusal. _Avoid:_ captcha, bot check.

**Over-cap dataset**: A Dataset above the cap. The app stores none of its features; map and stats come from the archive. _Avoid:_ large, heavy, big, metro (metro describes an Area, not a Dataset).

**Tiles-only lane**: The path every Dataset takes: creation counts, then bakes, and every refresh bakes. The app never fetches the features itself. _Avoid:_ async lane, slow lane, large-dataset path.

## Map building

**Tiler**: The service that turns a Template into a map archive. The only thing that fetches full Datasets from Overpass. Code: [osmforcities/overpass-pmtiler](https://github.com/osmforcities/overpass-pmtiler). _Avoid:_ baker, pmtiler, tile server.

**Bake**: One run of the tiler for one Dataset: queued, fetching, converting, baking, then done or failed. _Avoid:_ job (in prose), processing, build. Exception: UI copy shown to visitors may say "building the map", since "bake" is jargon to them. Code, docs and commits keep "bake".

**Archive**: The single map file a bake produces. Browsers read only the part they are looking at. _Avoid:_ tiles file, PMTiles (the format, not the thing), tileset.

**Served archive**: The archive a Dataset's map currently uses. A rebuild does not change it until the new archive has fully landed. _Avoid:_ current tiles, live archive.

**Tiles state**: The app's view of a Dataset's latest bake: counting (the count probe runs, no bake yet), pending, done, or failed. _Avoid:_ job state, bake status (the tiler's stages are finer than this).

**Reconcile**: Checking on a pending bake and pulling the finished archive, stats and, under the cap, the download GeoJSON into the app. _Avoid:_ poll, sync, pull.

**Rebuild**: A bake for a Dataset that already has a served archive, triggered by the scheduled refresh or an admin. _Avoid:_ refresh (the act that requests it), re-bake.

**Backfill**: The one-time bake of every existing Dataset before the map switches to archives for everyone. _Avoid:_ migration, catch-up.

**Local density**: How many points, or polygons, sit in the same cell of about 500 m as a typical one, per km2. The map uses it to pick a sparse or dense look ([ADR 0003](adr/0003-map-looks-read-local-density.md)). _Avoid:_ crowding (that is `cellOverlap`), point density.

## Waiting

**Dataset screen**: What a Dataset's page shows, picked from its row by one rule: map, empty, counting, count failed, baking, failed or too large. The dashboard badge and the tiles-status route read the same rule. _Avoid:_ view, page state, status (the tiles state is the bake's, not the screen).

**Wait page**: The full page between opening a Dataset for the first time and seeing its map. Four moods: counting, baking, failed, count failed (the count probe hit an error other than a timeout). _Avoid:_ loading state, skeleton, processing panel.

**Ready notification**: A one-time email asked for on a dataset with no map yet, sent once when a bake with features lands, never for a failure. Asking is following with the flag set; unfollowing cancels it. _Avoid:_ alert, subscription, report (reports are the recurring emails about followed datasets).
