# Area Search Feature

## Overview

The area search functionality allows users to find geographic areas (cities, regions, etc.) using the [Nominatim API](https://nominatim.openstreetmap.org/). The browser never calls Nominatim: the nav search asks the app endpoint `GET /api/areas/search`, which caches and rate-limits requests to Nominatim server-side.

## Technical Implementation

The implementation is split into a server library, an API route and a React hook.

### 1. Nominatim Libraries

- `src/lib/nominatim-search.ts` (server, nav search): `searchAreas(searchTerm, language, { cacheOnly?, signal? })` queries `/search` and resolves to dropdown rows.
  - In-memory cache keyed by normalized term and language, 24 h TTL, at most 1000 entries. With `cacheOnly` it never calls Nominatim and returns null for a term not cached.
  - Takes its turn in the app's one Nominatim request queue (`waitForNominatimSlot` in `nominatim.ts`). A search aborted via `signal` keeps its slot and rejects when the slot comes up, without calling Nominatim.
  - Sends the server User-Agent. The fetch is `no-store`: the in-memory cache is the only cache.
  - Requests `extratags=1` and collapses results that are the same place (transitively): same `wikidata`, or same name and bounding box (Paris commune + département; a Brazilian municipality + its seat district, which has no wikidata). Keeps the higher `importance`, then the most local `admin_level` on a tie.
  - Orders results by scale using Nominatim `place_rank`: cities and below, then states/regions, then countries, keeping Nominatim's order within each scale (a strict local-first sort would rank City of London above Greater London).
  - Requests `namedetails=1` and stores every Area of a result for the search locale with `storeAreaLookups`, before the answer is cached. An answer served from the cache writes nothing. The dropdown rows carry no name translations.
- `src/lib/area-search.ts`: dedupe and ranking helpers, plus `toAreaSearchResult`, which adds row context for the dropdown — parent chain (state, country, skipping the component that is the result itself) and population when tagged. A same-named boundary Nominatim demoted to "suburb" is labelled "city".
- `src/lib/nominatim.ts` (server): one request queue for every Nominatim request (search, page lookups, dataset creation, the scheduled Area details lookups), `NOMINATIM_SEARCH_INTERVAL_MS` apart (default 1 s, never under 1 s against the public instance, whether `NOMINATIM_API_URL` is unset or points at it). A search, or a signed-in page lookup, that would queue more than 5 s throws `NominatimBusyError` (the page then serves what is stored); dataset creation and the scheduled lookups wait their turn. `lookupAreas(osmRelationIds, language)` fetches up to `LOOKUP_BATCH_SIZE` (50) relations in one `/lookup`, `no-store`, validates each result on its own (a malformed one is dropped like an unknown relation) and converts each with `fromNominatim` from `@/lib/area-conversion`; null when the request fails. `getAreaDetailsById(osmRelationId, language)` is the one-relation form. It shares `NominatimResultSchema` with search; malformed ranking hints (`importance`, `place_rank`, `extratags`) are dropped rather than failing the lookup. Search and lookup each write one `Nominatim request` log line with `kind` (`search` or `lookup`).
- `src/lib/area-details.ts` (server): `getAreaDetails(areaId, locale)` is what pages call. It reads the lookup result stored on the Area row (`areas.details`: the newest lookup, plus the name, display name, country and state of each locale seen) and calls `lookupAreas` only for a signed-in visitor, when the locale is not stored or its entry is older than `AREA_INFO_TTL_DAYS`. A failed lookup serves the stored entry, or the newest lookup when the locale is not stored. A signed-in page view can create the Area row, with no dataset.
  - A signed-out visitor never starts a lookup: the page gets the entry stored for the locale, else the newest lookup, whatever their age. With nothing stored, the Area page, its topic and category pages and the dataset page show `AreaSignInPage` (`noindex`), whose button returns to the same page after sign-in.
  - `storeAreaLookups(lookups, locale)` is the same write for search results. It creates Area rows with no dataset and makes no Overpass request.
  - `refreshStoredAreaDetails()` runs on every `update-datasets` run. An Area with a dataset gets every supported locale that is missing or older than `AREA_INFO_TTL_DAYS`; an Area row with no stored details gets the default locale once, with or without a dataset; other Areas are left alone. Due entries go oldest first, 50 Areas of one locale per lookup, at most `AREA_DETAILS_LOOKUPS_PER_RUN` lookups per run. A failed lookup stores nothing. An Area missing from a lookup response (deleted relation, invalid result) is logged and not asked for again in that locale for 24 hours. After a failed request or a failed write the Area stays due, sorted by the time of that miss, so it waits behind older entries. Misses are kept in process memory: a restart asks once more. The task reports `areaDetails: { lookups, failed, refreshed }`.

### 2. API route (`src/app/api/areas/search/route.ts`)

`GET /api/areas/search?q&lang&cached=1` returns `{ results }`. Unknown `lang` falls back to `en`, a term over 200 characters gets a 400, a full queue gets a 429 with `Retry-After`, and a backend failure gets a 502.

### 3. React Hook (`src/hooks/useAreaSearch.ts`)

`useAreaSearch({ searchTerm, language, cacheOnly, enabled })` wraps the endpoint with `@tanstack/react-query`. Null data means a cache-only search found nothing stored. A full search also writes the cache-only query, so retyping a searched term shows its results. A 429 is retried once after `Retry-After`.

## Usage

The nav search (`src/components/nav-search.tsx`) reads the cache only while the user types. A cached term opens its results. Otherwise no dropdown opens: Enter, or the Search button in the field, runs the full search, and the dropdown then shows the loading row, the results, no results or the error. On selection, the result `id` (the OSM relation ID) leads to `/area/{id}`.

## Area Page Integration

The area search feature integrates with the area page at `/area/{osmRelationId}` which displays:

- **Area Information**: Name, state, country, and OSM relation ID
- **Available Datasets**: Grid of all available data templates for the area
- **Navigation**: Breadcrumb navigation and external link to OpenStreetMap
- **Empty State**: User-friendly message when no datasets are available

The area page uses the `DatasetGrid` component to display templates as datasets, providing a seamless user experience for discovering and accessing data for any geographic area.

### Dataset Filtering

The `DatasetGrid` component (`osmforcities/src/components/ui/template-grid.tsx`) includes:

- **Category Pills**: Filter datasets by category (education, healthcare, transportation, etc.)
- **Text Search**: Search across dataset names, descriptions, and tags
- **Combined Filtering**: Both filters work together for precise results
- **Responsive Design**: Works across all screen sizes

**Potential Enhancements**: Custom category icons for better visual recognition
