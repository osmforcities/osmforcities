# Large Datasets (vector tiles + metro-scale extraction)

Architecture for datasets beyond the 25 MB interactive cap (epic [#322]).
Decided 2026-09-04 from live capacity probes against the Overpass backend
(spike record: SPIKE-CHUNKING.md at repo root, uncommitted). Chunked extraction
was designed, probed, and discarded the same day — single-query extraction wins.

Words used here (tiler, bake, archive, cap, count probe, lane, reconcile) are defined in the [glossary]. The two decisions that shape everything else are [ADR 0001] and [ADR 0002].

## Dataset lifecycle (decided 2026-09-18)

What a signed-in person sees from first opening a dataset to using its map. One page, three moods, then the map. The page takes over only while a dataset has never had a map: no stored features, no served archive, bake pending or failed.

1. **Counting.** No dataset yet; the app asks Overpass how many elements the area has. Seconds for a warm city, about a minute for the largest in-scope city, a few minutes for an area nobody has opened before (one retry on raised budgets). After 30 s the copy admits it is taking longer.
2. **Baking.** The dataset exists with a pending bake. Same page with the tiler's live stage and a five-step progress block. No wait estimate: the tiler has none to give. Checks the bake every few seconds and flips to the map in place when the archive lands, no reload.
3. **Failed.** Same page, no polling. Too large is its own screen and waits a week before the next try (a reverted bad import can bring the area back under the ceiling). Anything else retries on a growing wait: 15 minutes after the first failure, 1 hour after the second, 6 hours after the third, then daily for good. A failed count probe, a failed submit and a failed bake all count; only a finished bake resets the count. A dataset whose bake is still pending is not retried on the short waits. If the tiler does not answer when a scheduled refresh starts, that refresh is skipped for every dataset and charges none of them; pending bakes are still checked. Health reports degraded when more than five datasets are past their third failure, the tiler has been unreachable for over 30 minutes, or no tiler is configured.
4. **Ready.** The normal sidebar-and-map page, served from the archive.
5. **Rebuild.** A refresh bakes in the background; visitors keep the old archive and "fetched" time, and nothing on the page says so. Admin Sync is disabled while a bake is pending. Bakes show on the admin datasets page and as dashboard badges.

Baking, failed and too large all carry one button: follow the dataset and email me when the map is ready. Following is the notification: the scheduled refresh retries only followed datasets (a visit also retries a failed bake on its wait), and the one mail goes out when a bake with features lands, never on a failure. Unfollowing cancels it, and turning email off in Preferences covers it too.

Every first load waits for a bake, small datasets included. Cards on the area, explore and home pages do not yet show a baking dataset.

Measured 2026-10-05: a small dataset shows its map 0.3 to 3.2 s later through the tiler than with the app's own fetch ([details](#small-dataset-time-to-map-2026-10-05)).

## Decision summary

- Per-dataset static PMTiles baked by tippecanoe after each snapshot ([#487]),
  rendered by the client instead of inline RSC geojson ([#489]).
- Metro-scale creation: ONE Overpass query with a raised per-query
  `[maxsize:]` — no chunking, no Overpass server config changes. Runs async
  through the cron queue; UI shows "processing, check back later".
- Above the interactive cap, the stored representation is an nd-geojson file
  on disk, not JSONB. Snapshot stats are computed in the same streaming pass
  (all stats are accumulator-shaped).
- Refresh: full refetch at low cadence. `[adiff:]` deltas need attic data,
  which the backend does not carry; re-importing with it is not on the table
  (reasoning in the infra repo).

## Measured facts (2026-09-04, stock Overpass defaults)

Overpass `maxsize` is driven by area evaluation, not output size (a 210 MB
result fits in a 64 MiB budget). Per-query defaults: 512 MiB / `timeout:25`.

| stage | São Paulo buildings (rel 298285, 2.14M elements) |
| --- | --- |
| count probe | 64s at >= 640 MiB maxsize (fails at default 512 MiB) |
| full fetch (`out geom meta`) | 2.23 GB in 312s at 768 MiB maxsize |
| stream-convert to nd-geojson | 64s, 13 MB peak RSS |
| tippecanoe bake (`-zg --drop-densest-as-needed -P`) | 194s, 1.2 GB peak RSS |
| output | 53 MB PMTiles (42:1 vs wire) |

Pipeline total: ~10 min for a 2.1M-element metro.

Implementation constraints discovered:

- The app's count-probe HTTP timeout (30s, `src/lib/overpass/transport.ts`)
  is too short for metro counts (64s) — the async lane needs its own budget.
- Count-probe OOM/timeout must route to the async lane, not to a cached
  `timeout` verdict (today it blocks the area+template for the TTL).
- Streaming conversion: split the `elements` array on element boundaries and
  `JSON.parse` per element. Token-level streaming (stream-json) is ~40x slower
  at the same bounded memory. osmtogeojson is unusable here (superlinear,
  whole-collection).
- Per-query maxsize: 1 GiB is the working ceiling — the largest value measured
  good (SP state, 2.7M elements, counts at it). 3 GiB and above fail with an
  areas-dispatcher protocol error, and nothing between 1 and 3 GiB was
  measured, so sizing above 1 GiB buys nothing. The app sends 1 GiB as
  `LARGE_JOB_MAXSIZE_BYTES` (`src/lib/tiler/client.ts`).

## Small-dataset time to map (2026-10-05)

The question: now that every new dataset waits for the tiler, how much later does a small dataset show its first map than when the app fetched the data itself?

How it was measured: a local copy of the app, a local tiler, and the production Overpass server. Today's app does both things for each new dataset: it fetches the data itself, then sends the same query to the tiler. So one creation times both paths on the same data. The clock runs from creating the dataset until the map data is ready, on areas Overpass had counted just before (so its cache was warm). One run per dataset, and the bake ran on a laptop.

| Datasets | Elements | App's own fetch | Through the tiler |
| --- | --- | --- | --- |
| Restaurants and parks in Delft, Altamira, Leuven, Coimbra and Ithaca (10 datasets) | 8 to 311 | 3.6 to 6.0 s | 5.5 to 6.5 s |
| Altamira buildings | 2,599 | 5.4 s | 5.7 s |
| Ithaca buildings | 6,491 | 15.3 s | 18.5 s |
| Coimbra buildings | 25,920 | 13.5 s | 14.1 s |

What it shows:

- The tiler adds 0.3 to 3.2 seconds. For the smallest datasets most of that is the wait page asking for news only every 4 seconds; the bake itself takes under half a second.
- Beyond a few seconds, the time goes to Overpass: counting, then downloading. The app's own fetch pays that too.
- Buildings in Delft (39,665) and Leuven (42,279) looked small but went over the 25 MB cap partway through the download, so they can only be shown as tiles. They took 46.5 s and 25.9 s, mostly in Overpass; 14 s of Delft's time was the count alone.

Not measured: drawing the map once the data is ready (the same for both paths), and copying the geojson back from the tiler, which does not exist yet.

## Worst-case bounds

`building` is the largest OSM key (707M objects globally, 2.3x highway) —
buildings is the densest template. Density is import-driven, not
population-driven (CDMX 143k / Cairo 72k / Buenos Aires 41k vs Jakarta 1.66M /
Dar es Salaam 1.36M / Lagos 1.31M / NYC and LA ~1.1M).

No 20 GB dataset exists at metro or state level. São Paulo state = 2.7M
(~2.8 GB wire), only 26% above the municipality. Only country-level picks could
reach tens of GB. The app has no area-type gate (any Nominatim relation is
selectable, including countries), so the async lane needs an explicit upper
bound: count probe over a hard ceiling => refuse, don't attempt.

## Canonical stress datasets

| Case | Area | Relation | Buildings | Exercises |
| --- | --- | --- | --- | --- |
| standard metro | São Paulo (municipality) | 298285 | 2.14M | full async pipeline, import-dense |
| state pick | São Paulo (state) | 298204 | 2.71M | biggest known servable area |
| must fail gracefully | Tokyo Metropolis | 1543125 | >3 GiB to even count | over-ceiling refusal path |

## Rollout posture (2026-09-04): exploration only, no migration yet

Historical; the "Implemented" paragraph below is current. At the time no app code had changed; everything was probes, docs, and throwaway assets (preserved in `spikes/2026-09-04-large-datasets/`, locally git-ignored via .git/info/exclude — includes the render harness, probe scripts, streaming converter, and the baked 53 MB SP archive). The existing geojson path stays untouched until the tiler-service exploration below settles the architecture. Any future app work lands behind a flag / in a worktree / as a draft PR first.

## overpass-pmtiler: settled design (2026-09-05)

Extraction+bake service co-located with Overpass, so a multi-GB fetch is a
localhost read. Name `overpass-pmtiler`; developed in its own repo,
[osmforcities/overpass-pmtiler][tiler repo].

Decisions (brainstorm 2026-09-05):

- **The app pulls outputs.** On `done`, the app downloads the archive + stats
  to its own disk and serves them through the existing web tier. The Overpass
  side stays private; serving path identical for small and metro datasets.
- **ALL datasets bake via the tiler.** One bake path; tippecanoe never runs on
  the app host, which has neither the memory nor the disk for it. [#487] shrinks
  to "download + serve". Tiler down => snapshots queue and retry via existing
  cron, same as Overpass being down.
- **Tiler is the single Overpass data client.** Job input is the Overpass
  query; tiler fetches via localhost (the 2.2 GB metro wire transfer
  disappears), stream-converts, computes stats, bakes. App's Overpass
  transport shrinks to the creation-time count probe (with the over-ceiling
  refusal in front).

Contract (`id` supplied by app = `{datasetId}-{epochSeconds}`, which doubles as the archive file name; idempotent — POST of an existing id returns its current state):

```
POST   /pmtiler/jobs      { id, query, maxsize, timeout } -> 202 { id, state }
GET    /pmtiler/jobs/:id  -> { state: queued|fetching|converting|baking|done|failed,
                               startedAt, error?, stats? }
GET    /pmtiler/jobs/:id/output.pmtiles
GET    /pmtiler/jobs/:id/stats.json
GET    /pmtiler/jobs/:id/data.geojson  (small datasets: app pulls for the download;
                                        metro export: app proxies on demand)
DELETE /pmtiler/jobs/:id               (app acks after pull -> cleanup)
```

Internals — deliberately boring: one Python service (spike `convert_fast.py`
is ~80% of the convert stage), jobs run **one at a time** off a queue, job
state = one JSON file per job in a spool dir, no database. Fetch = streamed
localhost `POST /api/interpreter` to disk. Bake = apt tippecanoe under `nice`.
Serial execution doubles as contention control: at most one bake competes with
live Overpass queries. Cleanup: DELETE on ack + cron sweep of jobs older than
N days (~3 GB transient per metro job).

App side: snapshot flow = submit -> poll on the existing cron tick (no new
scheduler) -> pull outputs -> serve from app nginx. Dataset status maps from
job state; "processing, check back later" is `state != done`. `failed`
carries the Overpass error text through.

**Implemented (as of 2026-09-18):** `Dataset` carries `tilesJobId/tilesState/tilesUpdatedAt/tilesError` for the job being built and `tilesServedJobId` for the served archive, which moves only when a bake lands (blue/green), so a pending or failed rebuild keeps the previous archive on the map; every creation and refresh submits a bake (`src/lib/tiler/submit.ts`); the update-datasets cron reconciles pending jobs (`src/lib/tiler/poll.ts`) — pull to `TILES_DIR`, ack, keep current + previous archive (never the served one); `GET /api/tiles/{jobId}.pmtiles` serves with Range support. The map renders only from the archive ([#489], [#501]): the geojson render path and its flag are gone, and the download of an under-cap row is the bake's `data.geojson`, pulled next to the archive as `{jobId}.geojson` and pruned with it (`Dataset.geojson` serves rows baked before that). A live status route feeds the wait page and reconciles on demand. Every dataset takes the tiles-only lane: creation runs the count probe only (one retry for cold areas) and submits a bake, raised budgets when over the cap or when the retry also times out (the tiler then builds it or refuses it as too large); every refresh, cron or admin Sync, runs the count probe for the bake's budgets and submits, with no app-side fetch and no stored count until the bake lands. The reconcile is then the only writer of stats and counters. The cron also deletes uncataloged rows left without a map (data with no bake), at any age; a visit recreates one through the wait page. It keeps rows with a bake or count probe in flight, empty ones, and failed bakes, too-large refusals included, until the 30-day grace, so a visit retries them on their wait. Each run also removes the files in `TILES_DIR` whose Dataset row no longer exists (`src/lib/tiler/deleted-dataset-files.ts`), so the files of a row deleted by the cron go on the next run. The app has no fetch of its own ([#797]), so `TILER_URL` is required to create and refresh datasets. Unset, stored archives keep serving, opening a dataset that does not exist yet shows the creation error page and creates no row, the cron skips the refresh, admin Sync answers 503 and health reports degraded.

Relation/multipolygon assembly in the convert stage, skipped by the spike (15,783 relations in SP buildings), is done ([overpass-pmtiler#6]).

Open (measure before build): query-latency impact on live Overpass while a
bake runs (checklist item that still needs a probe).

## Validation status / next steps

1. ~~client tile rendering~~ **VALIDATED (2026-09-04, standalone harness)**.
   SP archive (53 MB, 2.1M features, numeric `_ts`) via MapLibre + pmtiles
   protocol, app's 4-band Viridis age ramp as a `step` expression on `_ts`:
   - full-city first idle **538 ms** (9 tiles); z14.5 center detail idle
     **645 ms** (30 tiles); z12 350 ms; **JS heap 76 MB** — vs 1.19 GB tab heap
     for inline-geojson Amsterdam (10x fewer features). [#407]-class failures
     structurally impossible: memory is O(viewport), not O(dataset).
   - `-zg` picked maxzoom 14; individual footprints crisp at z14.5; low-zoom
     overview shows drop-densest sampling (expected, reads as density map).
   - `_ts` must be numeric epoch (bake spec [#487]) — a string `_ts` silently
     breaks the `step` expression.
   - Harness + archive preserved in `spikes/2026-09-04-large-datasets/`.
2. ~~overpass-box tiler service exploration~~ **SETTLED (2026-09-05)** — design
   above; service work tracked in the [tiler repo] (milestone v0.1 =
   one SP-class job end-to-end; issues 1-8 seeded 2026-09-05).
3. Contention probe: measure live Overpass query latency while a bake runs
   alongside it (only remaining pre-build measurement).
4. Rewrite [#490] (and touch up [#487]) to the settled design; service work items
   tracked in the [tiler repo].
5. ~~app-side work ([#489] protocol + vector source)~~ **LANDED**, the only render path since [#501]; see Implemented above.

[glossary]: ../glossary.md
[ADR 0001]: ../adr/0001-tiler-is-the-only-overpass-data-client.md
[ADR 0002]: ../adr/0002-large-dataset-scope-by-size-alone.md
[#322]: https://github.com/osmforcities/osmforcities/issues/322
[#407]: https://github.com/osmforcities/osmforcities/issues/407
[#487]: https://github.com/osmforcities/osmforcities/issues/487
[#489]: https://github.com/osmforcities/osmforcities/issues/489
[#490]: https://github.com/osmforcities/osmforcities/issues/490
[#501]: https://github.com/osmforcities/osmforcities/issues/501
[#797]: https://github.com/osmforcities/osmforcities/issues/797
[tiler repo]: https://github.com/osmforcities/overpass-pmtiler
[overpass-pmtiler#6]: https://github.com/osmforcities/overpass-pmtiler/issues/6
