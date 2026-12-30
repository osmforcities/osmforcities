# osmforcities

## 2.5.3

### Fixed

- Addresses of eight more replaced dataset templates redirect permanently to the new one [#1096]
- Areas that Nominatim does not return are looked up again after 24 hours, not on every run [#1099]
- Map files of deleted datasets are removed from disk [#1100]

### Security

- Updated `axios`, clearing one moderate advisory [#1095]

[#1095]: https://github.com/osmforcities/osmforcities/pull/1095
[#1096]: https://github.com/osmforcities/osmforcities/pull/1096
[#1099]: https://github.com/osmforcities/osmforcities/pull/1099
[#1100]: https://github.com/osmforcities/osmforcities/pull/1100

## 2.5.2

### Fixed

- Analytics events use the real page address, so search engines no longer find made-up ones in the page source [#1090]
- Addresses of replaced dataset templates redirect permanently to the new one [#1091]
- Structured data and Chinese descriptions on dataset pages meet Google's minimum length [#1092]

### Security

- Updated `semver`, clearing two moderate advisories [#1089]

[#1089]: https://github.com/osmforcities/osmforcities/pull/1089
[#1090]: https://github.com/osmforcities/osmforcities/pull/1090
[#1091]: https://github.com/osmforcities/osmforcities/pull/1091
[#1092]: https://github.com/osmforcities/osmforcities/pull/1092

## 2.5.1

### Changed

- Area, topic, category and dataset page titles name the place the area is in, so areas with the same name get different titles: "Rio de Janeiro, Brazil" for the state, "Rio de Janeiro, Rio de Janeiro" for the city [#1075]
- The Explore page and each of its list pages have a description of their own, in every language [#1083], [#1087]
- The French home page description and the French and German area page descriptions are shorter, so search results are less likely to cut them off [#1087]
- The sitemap lists the Explore pages [#1074]
- Links in report and map-ready emails use `NEXT_PUBLIC_APP_URL`, like page metadata, instead of `AUTH_URL`. The default is `https://osmforcities.org` [#1082], [#1084]

### Fixed

- An area address with an impossible id (zero, negative, not a number or above 2147483647) returns status 404 instead of an error page [#1073]
- Page metadata and the sitemap include the `x-default` language alternate, matching the response header [#1076]
- The home page's canonical, language alternates and sitemap entry no longer point at an address that redirects (`/en/` is now `/en`) [#1080]
- The sign-in page still shows the email form when looking up the dataset name fails [#1077]

[#1073]: https://github.com/osmforcities/osmforcities/pull/1073
[#1074]: https://github.com/osmforcities/osmforcities/pull/1074
[#1075]: https://github.com/osmforcities/osmforcities/pull/1075
[#1076]: https://github.com/osmforcities/osmforcities/pull/1076
[#1077]: https://github.com/osmforcities/osmforcities/pull/1077
[#1080]: https://github.com/osmforcities/osmforcities/pull/1080
[#1082]: https://github.com/osmforcities/osmforcities/pull/1082
[#1083]: https://github.com/osmforcities/osmforcities/pull/1083
[#1084]: https://github.com/osmforcities/osmforcities/pull/1084
[#1087]: https://github.com/osmforcities/osmforcities/pull/1087

## 2.5.0

### Changed

- The sign-in card on a dataset page holds the email form itself, and the sign-in link it sends returns to the same dataset [#1065]
- The sign-in page reached from Follow or Download says what it is for: "Sign in to follow {dataset} in {area}" or "Sign in to download {dataset} in {area}". Follow adds a line saying it sends an email when the data changes [#1066], [#1067]
- Area pages have their own title, description, canonical and hreflang, named for the area, in every language. Topic and category pages too [#1060]
- Explore pages have a canonical and hreflang, and the Explore page its own description. Topic page titles end with "- OSM for Cities" [#1069]
- The dataset title on a map page is the page's main heading (h1) [#1069]
- `robots.txt` keeps crawlers off the sign-in page [#1057]
- The About page copy is revised, with a new Translations section saying which languages are reviewed and which are machine-translated [#1064]

### Fixed

- An unknown or retired template on a dataset page returns status 404. Unknown topic and category pages are marked `noindex` [#1061]
- Signed-out visitors to the admin dataset list and template hierarchy pages are sent to sign-in, and `robots.txt` disallows them [#1058]
- Structured data escapes every `<`, so an area name containing one cannot break the page [#1052]
- The sign-in form sends with POST, so an email submitted before the page finished loading never shows up in the address [#1072]

[#1052]: https://github.com/osmforcities/osmforcities/pull/1052
[#1057]: https://github.com/osmforcities/osmforcities/pull/1057
[#1058]: https://github.com/osmforcities/osmforcities/pull/1058
[#1060]: https://github.com/osmforcities/osmforcities/pull/1060
[#1061]: https://github.com/osmforcities/osmforcities/pull/1061
[#1064]: https://github.com/osmforcities/osmforcities/pull/1064
[#1065]: https://github.com/osmforcities/osmforcities/pull/1065
[#1066]: https://github.com/osmforcities/osmforcities/pull/1066
[#1067]: https://github.com/osmforcities/osmforcities/pull/1067
[#1069]: https://github.com/osmforcities/osmforcities/pull/1069
[#1072]: https://github.com/osmforcities/osmforcities/pull/1072

## 2.4.0

### Added

- Public dataset maps, behind the `PUBLIC_DATASETS` setting (off by default): signed-out visitors see the map, the feature list and the info panel of every existing dataset, not only featured ones [#1004]
- With `PUBLIC_DATASETS` on and an hourly creation budget set (`ANON_DATASET_CREATE_PER_HOUR`), opening a dataset that does not exist yet while signed out creates it: the wait page shows, then the map. A Cloudflare Turnstile human check runs first, with no puzzle in the normal case. When the budget is used up or the check fails, the sign-in page shows. Without a budget or the check's keys, signed-out visitors create nothing [#1027], [#1028], [#1046], [#1048], [#1049]
- A daily email to admins when dataset creation reached the hourly budget in 3 or more of the last 24 hours [#1020]
- Simplified Chinese (`zh-CN`): the interface and every template name and description. Place names of two Chinese characters can be searched [#986]
- The sitemap is an index with paged files that list areas and datasets with data, in every language [#1014]
- Dataset pages that show data carry a schema.org `Dataset` block, and their title, description, feature count, dates and tag stats can be read without JavaScript [#965]
- Hovering or focusing a legend row fades every other feature on the map, so a class with few features is easy to find [#963]
- A logo for OSM for Cities: in the navbar, the favicons, the app icons, the share image and above every email [#1019], [#1037], [#1039]

### Changed

- "Save" is now "Follow". The button reads "Follow dataset by email" and turns into "Unfollow" on hover and keyboard focus. Following a dataset turns report emails back on when they were off [#998], [#1009]
- Signed out, the Follow, notify and download buttons lead to sign-in and back to the same dataset. Downloading GeoJSON needs an account [#1008]
- The sign-in page for a dataset names the dataset and the area and shows the template description. Every dataset page title ends with "- OSM for Cities" [#996]
- Signed-out page views read area details from the database only and no longer wait on Nominatim. Area search stores the areas it returns. An area with nothing stored shows a sign-in page to signed-out visitors [#1001]
- Stored area details are refreshed on a schedule, in every supported language, and all Nominatim requests share one queue [#1005]
- Signed-out dataset and area pages set no cookies. The `NEXT_LOCALE` cookie is gone: an address without a language follows the browser language, or the account language when signed in [#997]
- Area search shows a Search button in the field for a term not searched before, in place of the "Search for" row. Enter or the button runs the search [#978]
- The About page is rewritten: what the service does, how it is run and paid for, and what each credit is for. A Trademarks section says the project is not endorsed by or affiliated with the OpenStreetMap Foundation [#1019], [#1023]
- The privacy page names Cloudflare Turnstile and lists the one language cookie that remains [#997], [#1047]
- The GeoJSON download is a file copied from the tiler, no longer built in the web process. Needs overpass-pmtiler 0.1.5 or newer [#971]
- Report emails show feature and mapper counts in compact form ("9.7K features") [#1041]
- The dashboard and the admin dataset updates page load only the fields they show [#962], [#964]

### Fixed

- Deleting a user keeps the datasets they created [#959]
- A dataset whose first map build failed is kept until the 30-day cleanup, so retries wait their turn and Follow works on the failed screen [#960]
- A used, expired or broken sign-in link opens the sign-in page with a message, ready to request a new link [#961]
- New users are created in the language of the page they signed in from, so the sign-in email and the page after sign-in keep that language [#1032]
- Download file names keep accented and non-Latin area names (`Schools-Évora.geojson`, `Parks-Київ.geojson`) [#1006], [#1011]
- An area that neither Overpass nor Nominatim knows shows "not found", not a creation failure [#1026]
- The weekly report email fits phone screens without scrolling sideways, and its spacing is on the correct side in Arabic [#1043]

[#959]: https://github.com/osmforcities/osmforcities/pull/959
[#960]: https://github.com/osmforcities/osmforcities/pull/960
[#961]: https://github.com/osmforcities/osmforcities/pull/961
[#962]: https://github.com/osmforcities/osmforcities/pull/962
[#963]: https://github.com/osmforcities/osmforcities/pull/963
[#964]: https://github.com/osmforcities/osmforcities/pull/964
[#965]: https://github.com/osmforcities/osmforcities/pull/965
[#971]: https://github.com/osmforcities/osmforcities/pull/971
[#978]: https://github.com/osmforcities/osmforcities/pull/978
[#986]: https://github.com/osmforcities/osmforcities/pull/986
[#996]: https://github.com/osmforcities/osmforcities/pull/996
[#997]: https://github.com/osmforcities/osmforcities/pull/997
[#998]: https://github.com/osmforcities/osmforcities/pull/998
[#1001]: https://github.com/osmforcities/osmforcities/pull/1001
[#1004]: https://github.com/osmforcities/osmforcities/pull/1004
[#1005]: https://github.com/osmforcities/osmforcities/pull/1005
[#1006]: https://github.com/osmforcities/osmforcities/pull/1006
[#1008]: https://github.com/osmforcities/osmforcities/pull/1008
[#1009]: https://github.com/osmforcities/osmforcities/pull/1009
[#1011]: https://github.com/osmforcities/osmforcities/pull/1011
[#1014]: https://github.com/osmforcities/osmforcities/pull/1014
[#1019]: https://github.com/osmforcities/osmforcities/pull/1019
[#1020]: https://github.com/osmforcities/osmforcities/pull/1020
[#1023]: https://github.com/osmforcities/osmforcities/pull/1023
[#1026]: https://github.com/osmforcities/osmforcities/pull/1026
[#1027]: https://github.com/osmforcities/osmforcities/pull/1027
[#1028]: https://github.com/osmforcities/osmforcities/pull/1028
[#1032]: https://github.com/osmforcities/osmforcities/pull/1032
[#1037]: https://github.com/osmforcities/osmforcities/pull/1037
[#1039]: https://github.com/osmforcities/osmforcities/pull/1039
[#1041]: https://github.com/osmforcities/osmforcities/pull/1041
[#1043]: https://github.com/osmforcities/osmforcities/pull/1043
[#1046]: https://github.com/osmforcities/osmforcities/pull/1046
[#1047]: https://github.com/osmforcities/osmforcities/pull/1047
[#1048]: https://github.com/osmforcities/osmforcities/pull/1048
[#1049]: https://github.com/osmforcities/osmforcities/pull/1049

## 2.3.0

### Changed

- Analytics count a browser visit only after the first scroll, pointer move, touch or key press, so automated browsers that load pages without using them stay out of the numbers [#949]
- Links to the app in the report email and the "map is ready" email carry UTM parameters naming the email, so analytics can count the visits each email brings. The sign-in link carries none [#956]

### Fixed

- The dataset creation event reaches analytics, joined to the visitor's anonymous session, and no longer delays the page [#948]
- Accessibility: dataset cards announce "{dataset} dataset in {area}" in the page's language [#955]

[#948]: https://github.com/osmforcities/osmforcities/pull/948
[#949]: https://github.com/osmforcities/osmforcities/pull/949
[#955]: https://github.com/osmforcities/osmforcities/pull/955
[#956]: https://github.com/osmforcities/osmforcities/pull/956

## 2.2.0

### Added

- A privacy policy page: what personal data the site collects and why, how long it is kept, which services receive it, and how to request a copy or deletion. Linked from the About page and the sign-in page [#924], [#942]

### Changed

- Place search goes through the app's own server, which caches results and keeps one request rate for all visitors. While typing, only places searched before show up. Press Enter or pick "Search for" to run a new search [#918]
- Area, topic and dataset pages read area details stored in the database and ask Nominatim only for a new area, a new language or details older than 30 days. A stored area keeps loading while Nominatim is down [#919]
- The home page map is a preview: scrolling over it scrolls the page, and a click anywhere on it opens the featured dataset. The info card stays above the map attribution at any width [#917], [#941]

### Fixed

- In legends with fixed tag colors, a listed value no longer falls into Other while the legend has free rows [#915]
- Accessibility: hiding or showing the map legend with the keyboard keeps focus on the legend button [#916]

[#915]: https://github.com/osmforcities/osmforcities/pull/915
[#916]: https://github.com/osmforcities/osmforcities/pull/916
[#917]: https://github.com/osmforcities/osmforcities/pull/917
[#918]: https://github.com/osmforcities/osmforcities/pull/918
[#919]: https://github.com/osmforcities/osmforcities/pull/919
[#924]: https://github.com/osmforcities/osmforcities/pull/924
[#941]: https://github.com/osmforcities/osmforcities/pull/941
[#942]: https://github.com/osmforcities/osmforcities/pull/942

## 2.1.0

### Added

- Arabic, the first right-to-left language: the interface and every template name and description are translated, and the layout, icons and menu drawer mirror [#866], [#867], [#868], [#869]
- Icon markers: on datasets sparse enough to carry them, each feature shows a disc with the template's icon, from the zoom where the markers fit. Polygons under markers draw at their true size [#881], [#883], [#884]
- Fixed colors per tag value, the same in every city, for water, wetland, trees, surface, smoothness, road type, access, wheelchair, crossing, sport and more. Yes/no tags read green and red where yes is a service to the visitor [#896], [#901]
- Numeric tags such as speed limit and capacity use a light-to-dark color ramp, and speeds with a unit (`25 mph`) count as numbers [#899], [#901]
- The wait page shows how long the map has been building ("Waiting 2 minutes so far.") [#840], [#859]

### Changed

- Points, lines and polygons are sized by how dense the data is around them, so sparse datasets are easy to spot at city zoom and dense ones do not fuse. Tag views use the same sizes as the default view [#841], [#857], [#858], [#862]
- Features without the tag are hollow on the map and in the legend [#857], [#858]
- Hover and selection draw a ring around the feature, which keeps its color. Small polygons can be hovered and clicked at city zoom [#861]
- The "Last edited" view has a new color ramp: recent edits in red and amber over blue-gray and gray, with old lines and fills faded. Colors count from the time the map was built, so they match the legend counts [#896], [#897]
- Legend rows show translated labels for 44 more tag values [#901]
- The home page map legend sits in the top-right corner on every screen size [#898]
- Counts, percentages and report dates follow the selected language. In English `1.2k` reads `1.2K` [#865]
- Dashboard cards show "Tiles processing" while features are still being counted, and no badge during a rebuild that still serves a map [#855]
- Dataset pages no longer send the full area boundary to the browser [#854]
- The map runs on MapLibre GL 6, which needs WebGL2 [#880]
- A migration drops two unused columns from `area_size_checks`. An instance can no longer roll back to 1.x on the same database [#895]

### Fixed

- Arabic, Hebrew and Persian place names on the map read connected and in the right order [#864], [#880]
- Tag views color a semicolon list value (`isced:level=0;1`) by its first value, so it matches a legend row and that row's toggle hides it [#893]
- The map building bar no longer jumps back to zero between passes [#840]
- A failed feature count says "Counting the features failed." instead of "took too long" [#855]
- The too-large screen no longer shows loading placeholders that never resolve, and its notify button label wraps centered on phones [#843]
- The search hint is a full sentence in every language (Spanish read "carácteres") [#871]
- Dashboard cards no longer show an English-only tooltip [#878]
- Accessibility: the dashboard bar is a navigation of links with the current page marked, the warning text and "Last edited" line meet AA contrast, and legend focus rings are easier to see [#874], [#879], [#902]

### Security

- Next.js 15.5.29 and refreshed transitive dependencies, clearing the open security advisories [#882], [#889]

[#840]: https://github.com/osmforcities/osmforcities/pull/840
[#841]: https://github.com/osmforcities/osmforcities/pull/841
[#843]: https://github.com/osmforcities/osmforcities/pull/843
[#854]: https://github.com/osmforcities/osmforcities/pull/854
[#855]: https://github.com/osmforcities/osmforcities/pull/855
[#857]: https://github.com/osmforcities/osmforcities/pull/857
[#858]: https://github.com/osmforcities/osmforcities/pull/858
[#859]: https://github.com/osmforcities/osmforcities/pull/859
[#861]: https://github.com/osmforcities/osmforcities/pull/861
[#862]: https://github.com/osmforcities/osmforcities/pull/862
[#864]: https://github.com/osmforcities/osmforcities/pull/864
[#865]: https://github.com/osmforcities/osmforcities/pull/865
[#866]: https://github.com/osmforcities/osmforcities/pull/866
[#867]: https://github.com/osmforcities/osmforcities/pull/867
[#868]: https://github.com/osmforcities/osmforcities/pull/868
[#869]: https://github.com/osmforcities/osmforcities/pull/869
[#871]: https://github.com/osmforcities/osmforcities/pull/871
[#874]: https://github.com/osmforcities/osmforcities/pull/874
[#878]: https://github.com/osmforcities/osmforcities/pull/878
[#879]: https://github.com/osmforcities/osmforcities/pull/879
[#880]: https://github.com/osmforcities/osmforcities/pull/880
[#881]: https://github.com/osmforcities/osmforcities/pull/881
[#882]: https://github.com/osmforcities/osmforcities/pull/882
[#883]: https://github.com/osmforcities/osmforcities/pull/883
[#884]: https://github.com/osmforcities/osmforcities/pull/884
[#889]: https://github.com/osmforcities/osmforcities/pull/889
[#893]: https://github.com/osmforcities/osmforcities/pull/893
[#895]: https://github.com/osmforcities/osmforcities/pull/895
[#896]: https://github.com/osmforcities/osmforcities/pull/896
[#897]: https://github.com/osmforcities/osmforcities/pull/897
[#898]: https://github.com/osmforcities/osmforcities/pull/898
[#899]: https://github.com/osmforcities/osmforcities/pull/899
[#901]: https://github.com/osmforcities/osmforcities/pull/901
[#902]: https://github.com/osmforcities/osmforcities/pull/902

## 2.0.0

### Changed

- Every dataset map draws from vector tiles, so datasets of any size open in the browser, including whole-city buildings, roads and trees. The size cap that deactivated large datasets is gone [#810], [#811], [#823], [#824], [#825], [#829]
- Self-hosted instances need the [overpass-pmtiler](https://github.com/osmforcities/overpass-pmtiler) service, set with `TILER_URL`. `NEXT_PUBLIC_TILES_ENABLED` is no longer read [#810], [#823]
- Datasets deactivated for being too large are active again and get a map [#828]
- An area too large to count shows the size-limit message instead of "took too long" [#806]
- Unsaved datasets whose map failed to build are removed at the next scheduled update. Opening the page again starts a new build [#812]

### Removed

- The editor's name in the feature panel. The edit date stays [#813]
- The unused public routes `GET /api/datasets/[id]` and `/api/datasets/[id]/geojson`. Export still serves the data [#816]

### Fixed

- Datasets on retired templates are no longer refreshed, and report emails keep the deletion warning for the whole 30-day grace period [#807]

[#806]: https://github.com/osmforcities/osmforcities/pull/806
[#807]: https://github.com/osmforcities/osmforcities/pull/807
[#810]: https://github.com/osmforcities/osmforcities/pull/810
[#811]: https://github.com/osmforcities/osmforcities/pull/811
[#812]: https://github.com/osmforcities/osmforcities/pull/812
[#813]: https://github.com/osmforcities/osmforcities/pull/813
[#816]: https://github.com/osmforcities/osmforcities/pull/816
[#823]: https://github.com/osmforcities/osmforcities/pull/823
[#824]: https://github.com/osmforcities/osmforcities/pull/824
[#825]: https://github.com/osmforcities/osmforcities/pull/825
[#828]: https://github.com/osmforcities/osmforcities/pull/828
[#829]: https://github.com/osmforcities/osmforcities/pull/829

## 1.24.0

### Added

- Dataset pages show the Overpass query behind the data, with Copy and an Overpass Turbo link, and the template description on every screen, including while the data loads [#774]

### Changed

- More vector tiles groundwork behind the tiles flag (off in production): clicking a feature on a zoomed-out map shows all its tags [#799]

[#774]: https://github.com/osmforcities/osmforcities/pull/774
[#799]: https://github.com/osmforcities/osmforcities/pull/799

## 1.23.0

### Added

- Admins can set a save limit per user and change admin status from the Users page, now laid out as cards [#767]

### Fixed

- Deprecated templates without a replacement no longer get a named browser title and link preview [#762]

[#762]: https://github.com/osmforcities/osmforcities/pull/762
[#767]: https://github.com/osmforcities/osmforcities/pull/767

## 1.22.0

### Added

- Templates have a one-line description in every language, shown on area cards and the dataset page [#691], [#699], [#702], [#707], [#708], [#709], [#710], [#711], [#712], [#713], [#714], [#718]
- New templates for disaster preparedness, heritage and religion, cycle lanes and cycling infrastructure, steps, kerbs, sidewalks and car-free paths [#697], [#719], [#720], [#725], [#726], [#744]
- Area pages show facts and links: capital, population, elevation, website, Wikipedia, Wikidata and the flag [#696]
- Maps open on the template's type view (Building type, Road type) instead of "Last edited" where the data has it [#698], [#702], [#703], [#718]
- Icons on the topic and category pickers [#703]

### Changed

- The basemap is OpenFreeMap Positron, with place and street labels above the data [#743]
- Template icons come from the Pinhead map icon set [#721], [#733]
- Area pages have 11 topics: Emergency, Tourism, Education, and Culture and Religion are topics of their own. Some old topic links return 404 [#697], [#703], [#713], [#724]
- Common datasets are 12 templates picked for worldwide coverage [#715]
- Template consolidation: one Trees template replaces four, Highways is removed and Roads is now Streets and roads, agriculture goes from 24 templates to 11. Merged templates redirect to their replacement, and saved datasets of removed ones are deleted after 30 days [#694], [#695], [#716]
- Footways and paths includes pedestrian streets, and legends say "Not specified" instead of "Missing" [#744]
- Topic and category names use title case in English and Portuguese [#728]
- Dataset screens without a map (counting, too large, no data) keep the map page layout [#734], [#741]
- More vector tiles groundwork behind the tiles flag (off in production) [#689], [#692], [#732], [#735], [#753], [#758]

### Removed

- The unused password sign-in (`/login`, `/signup`) [#754]

### Fixed

- Signing in from a dataset page returns to that dataset, not the home page [#752]
- Back on a dataset page opens the category page without a flash of the full area page [#740]
- Preferences says the email checkbox covers the map-ready email and reports [#750]
- Dataset pages have a localized browser title and link preview ("Pharmacies in Lisbon") instead of raw ids [#759]

[#689]: https://github.com/osmforcities/osmforcities/pull/689
[#691]: https://github.com/osmforcities/osmforcities/pull/691
[#692]: https://github.com/osmforcities/osmforcities/pull/692
[#694]: https://github.com/osmforcities/osmforcities/pull/694
[#695]: https://github.com/osmforcities/osmforcities/pull/695
[#696]: https://github.com/osmforcities/osmforcities/pull/696
[#697]: https://github.com/osmforcities/osmforcities/pull/697
[#698]: https://github.com/osmforcities/osmforcities/pull/698
[#699]: https://github.com/osmforcities/osmforcities/pull/699
[#702]: https://github.com/osmforcities/osmforcities/pull/702
[#703]: https://github.com/osmforcities/osmforcities/pull/703
[#707]: https://github.com/osmforcities/osmforcities/pull/707
[#708]: https://github.com/osmforcities/osmforcities/pull/708
[#709]: https://github.com/osmforcities/osmforcities/pull/709
[#710]: https://github.com/osmforcities/osmforcities/pull/710
[#711]: https://github.com/osmforcities/osmforcities/pull/711
[#712]: https://github.com/osmforcities/osmforcities/pull/712
[#713]: https://github.com/osmforcities/osmforcities/pull/713
[#714]: https://github.com/osmforcities/osmforcities/pull/714
[#715]: https://github.com/osmforcities/osmforcities/pull/715
[#716]: https://github.com/osmforcities/osmforcities/pull/716
[#718]: https://github.com/osmforcities/osmforcities/pull/718
[#719]: https://github.com/osmforcities/osmforcities/pull/719
[#720]: https://github.com/osmforcities/osmforcities/pull/720
[#721]: https://github.com/osmforcities/osmforcities/pull/721
[#724]: https://github.com/osmforcities/osmforcities/pull/724
[#725]: https://github.com/osmforcities/osmforcities/pull/725
[#726]: https://github.com/osmforcities/osmforcities/pull/726
[#728]: https://github.com/osmforcities/osmforcities/pull/728
[#732]: https://github.com/osmforcities/osmforcities/pull/732
[#733]: https://github.com/osmforcities/osmforcities/pull/733
[#734]: https://github.com/osmforcities/osmforcities/pull/734
[#735]: https://github.com/osmforcities/osmforcities/pull/735
[#740]: https://github.com/osmforcities/osmforcities/pull/740
[#741]: https://github.com/osmforcities/osmforcities/pull/741
[#743]: https://github.com/osmforcities/osmforcities/pull/743
[#744]: https://github.com/osmforcities/osmforcities/pull/744
[#750]: https://github.com/osmforcities/osmforcities/pull/750
[#752]: https://github.com/osmforcities/osmforcities/pull/752
[#753]: https://github.com/osmforcities/osmforcities/pull/753
[#754]: https://github.com/osmforcities/osmforcities/pull/754
[#758]: https://github.com/osmforcities/osmforcities/pull/758
[#759]: https://github.com/osmforcities/osmforcities/pull/759

## 1.21.0

### Added

- Area pages are redesigned: a picker of 8 topics (Health, Mobility, Nature and more) and a Common datasets section, with a page per topic and per category that can be shared and reached with Back. The category sidebar is gone, and old `?category=` links redirect to the new pages [#674], [#665]
- Area pages have a dataset search that tolerates typos and missing accents and matches names, descriptions, categories and OSM tags ("bycicle", "onibus") [#679]
- While a new dataset is being counted, a wait page shows progress, says when a large area takes longer, and shows a too-large or timed-out count on the same page instead of an error page [#575]
- A deprecated template can point to its replacement: its dataset pages redirect there, and the report email links the replacement [#664]
- The sign-in page explains how signing in works: no passwords, a sign-in link by email, and other emails only about saved datasets, which can be turned off in Preferences [#587]
- A saved dataset with no features can be unsaved from its empty screen, freeing the save slot [#612]

### Changed

- The top bar search is a "Search areas" button that opens into a search box (icon only on phones), and its messages are translated [#681]
- All emails share one card layout. The report email lists each changed dataset as a row with its icon, last edit, features and mappers (at most 5, then a count), has a dashboard button, and warns inside the row when a dataset's template is leaving the catalog. Report dates are localized [#642]
- The sign-in email has a prominent sign-in link, the raw URL as a fallback, the 24-hour expiry and an "ignore if you didn't ask" line, translated in every language [#638]
- Road and building templates follow the OSM wiki: fixed queries (speed cameras, bus lanes, roads, houses, livestock buildings), clearer names (Footways and paths, Bridge outlines, Apartment buildings, Traffic signals), and Agricultural buildings merged into Farm auxiliary buildings. Dataset counts shift on the next refresh [#669]
- Template names match their OSM data (Guesthouses and hostels, Cave entrances, Drugstores), Spanish uses neutral Latin American terms, no two templates share a name in any language, and pt/fr/de wording bugs are fixed [#670], [#672]
- Language has its own section in Preferences, and changing it no longer resends the report settings [#585]
- Groundwork for serving every dataset map as vector tiles, all behind the tiles flag (off in production): creation and refresh submit a tile bake, each bake writes stats, the wait page covers the first bake, "email me when the map is ready", and fixes to retries, Sync and map styling [#625], [#627], [#629], [#632], [#634], [#635], [#636], [#637], [#649], [#650], [#577], [#614]

### Fixed

- An Overpass timeout reported inside a normal reply is treated as a timeout instead of saving the dataset as empty, and a non-JSON reply fails with a clear error [#584]
- Relative timestamps no longer cause a hydration mismatch [#621]

[#575]: https://github.com/osmforcities/osmforcities/pull/575
[#577]: https://github.com/osmforcities/osmforcities/pull/577
[#584]: https://github.com/osmforcities/osmforcities/pull/584
[#585]: https://github.com/osmforcities/osmforcities/pull/585
[#587]: https://github.com/osmforcities/osmforcities/pull/587
[#612]: https://github.com/osmforcities/osmforcities/pull/612
[#614]: https://github.com/osmforcities/osmforcities/pull/614
[#621]: https://github.com/osmforcities/osmforcities/pull/621
[#625]: https://github.com/osmforcities/osmforcities/pull/625
[#627]: https://github.com/osmforcities/osmforcities/pull/627
[#629]: https://github.com/osmforcities/osmforcities/pull/629
[#632]: https://github.com/osmforcities/osmforcities/pull/632
[#634]: https://github.com/osmforcities/osmforcities/pull/634
[#635]: https://github.com/osmforcities/osmforcities/pull/635
[#636]: https://github.com/osmforcities/osmforcities/pull/636
[#637]: https://github.com/osmforcities/osmforcities/pull/637
[#638]: https://github.com/osmforcities/osmforcities/pull/638
[#642]: https://github.com/osmforcities/osmforcities/pull/642
[#649]: https://github.com/osmforcities/osmforcities/pull/649
[#650]: https://github.com/osmforcities/osmforcities/pull/650
[#664]: https://github.com/osmforcities/osmforcities/pull/664
[#665]: https://github.com/osmforcities/osmforcities/pull/665
[#669]: https://github.com/osmforcities/osmforcities/pull/669
[#670]: https://github.com/osmforcities/osmforcities/pull/670
[#672]: https://github.com/osmforcities/osmforcities/pull/672
[#674]: https://github.com/osmforcities/osmforcities/pull/674
[#679]: https://github.com/osmforcities/osmforcities/pull/679
[#681]: https://github.com/osmforcities/osmforcities/pull/681

## 1.20.0

### Added

- The sign-in page can remember your email on this device (opt-in checkbox, stored in a cookie) and prefills it next time [#571]

### Changed

- Rebuilding a large dataset's map tiles keeps serving the current tiles until the new ones are ready, so the map never goes blank during a rebuild [#558]
- Failed tile bakes are retried automatically on a backoff schedule, and the app checks the tile service is reachable before submitting [#556]
- While a dataset's tiles are rebuilding, the admin Sync button is disabled and reads "Updating...", and the "map data is being processed" notice is gone [#554]
- Refreshed the empty-dataset page, the tile processing panel and the mobile menu as part of a design pass [#565]

### Security

- Sign-in links are validated inside the sign-in provider itself: a session is only created from a valid, unexpired link, and each link works once [#568]
- Sign-in emails are rate-limited per address (3 per 15 minutes, 10 per day) [#564]
- Test sign-in can no longer be enabled in production, and sign-in emails are validated and lower-cased so differently-cased addresses are the same account [#566]
- The public dataset API no longer returns the dataset's owner record [#563]

[#554]: https://github.com/osmforcities/osmforcities/pull/554
[#556]: https://github.com/osmforcities/osmforcities/pull/556
[#558]: https://github.com/osmforcities/osmforcities/pull/558
[#563]: https://github.com/osmforcities/osmforcities/pull/563
[#564]: https://github.com/osmforcities/osmforcities/pull/564
[#565]: https://github.com/osmforcities/osmforcities/pull/565
[#566]: https://github.com/osmforcities/osmforcities/pull/566
[#568]: https://github.com/osmforcities/osmforcities/pull/568
[#571]: https://github.com/osmforcities/osmforcities/pull/571

## 1.19.0

### Changed

- Area search shows one result per place: boundaries that are the same place (e.g. Paris commune and département) are merged, results are ordered cities before regions before countries, and each row shows its parent region, country and population to tell look-alikes apart [#533]
- Area search spaces requests at least 1 s apart per browser, following the Nominatim usage policy [#533]
- Rewrote the About page copy in all locales and added an Acknowledgments section [#488]
- Map legend counts are computed once on the server at refresh time instead of in the browser on every page load [#506], [#502]

### Fixed

- The About page no longer shows literal markdown (`**OSM for Cities**`) [#488]

[#488]: https://github.com/osmforcities/osmforcities/pull/488
[#502]: https://github.com/osmforcities/osmforcities/pull/502
[#506]: https://github.com/osmforcities/osmforcities/pull/506
[#533]: https://github.com/osmforcities/osmforcities/pull/533

## 1.18.0

### Added

- German is now a full app language alongside English, Spanish, Portuguese and French, with translated names and descriptions across the template catalog [#484]

### Changed

- The dataset refresh cron only updates cataloged datasets (featured or saved by someone), so hidden cache-row datasets no longer hit Overpass — previously ~91% of daily refresh load was waste [#485]
- Datasets nobody ever featured or saved are deleted after a 30-day grace period, and deactivated oversized datasets have their stored GeoJSON cleared [#485]

### Security

- Updated transitive dependencies to clear two moderate advisories: `@xmldom/xmldom` to 0.8.15 (XML fragment injection during serialization) and `@humanfs/node` to 0.16.8 (dev-only, recursive copy following symlinks)

[#484]: https://github.com/osmforcities/osmforcities/pull/484
[#485]: https://github.com/osmforcities/osmforcities/pull/485

## 1.17.1

### Fixed

- The basemap no longer shows CARTO's "API KEY REQUIRED" watermark — tile requests now carry a CARTO Basemaps API key, baked into the build so every environment gets it [#472], [#473]
- Clicking a polygon feature at low zoom opens its detail panel again — the proxy circles that stand in for small polygons below ~z14 are now clickable and show a pointer cursor [#469]

[#469]: https://github.com/osmforcities/osmforcities/pull/469
[#472]: https://github.com/osmforcities/osmforcities/pull/472
[#473]: https://github.com/osmforcities/osmforcities/pull/473

## 1.17.0

### Added

- French is now a full app language alongside English, Spanish and Portuguese, with translated names and descriptions across the template catalog [#458]

### Changed

- Dataset downloads are substantially smaller — GeoJSON exports are no longer pretty-printed, cutting a São Paulo bicycle-parking download from 6.5 MB to 4.0 MB [#457]
- Area boundaries are cached instead of re-read and re-simplified on every request, so dataset and area pages stop repeating the same multi-megabyte work [#457]
- The navbar now stretches to the full window width [#454]

### Fixed

- Search results show translated address labels instead of leaking raw `AddressTypes` message keys [#455]

### Security

- Updated the transitive `nanoid` dependency to 3.3.18, clearing a high-severity advisory about custom generators looping indefinitely at size zero

[#454]: https://github.com/osmforcities/osmforcities/pull/454
[#455]: https://github.com/osmforcities/osmforcities/pull/455
[#457]: https://github.com/osmforcities/osmforcities/pull/457
[#458]: https://github.com/osmforcities/osmforcities/pull/458

## 1.16.1

### Fixed

- Datasets no longer get stuck behind a false "too large" pre-flight failure: template queries now use exact tag matching on indexed keys, so size checks answer in ~1s instead of timing out, and a timed-out check is retried after 30 minutes instead of being cached for 24 hours [#446]

[#446]: https://github.com/osmforcities/osmforcities/pull/446

## 1.16.0

### Added

- New dataset templates across many domains: markets, fire hydrants, defibrillators, and a wide set of food, sport, public-amenity, tourism, and social-care templates from a wiki-grounded catalog review [#438], [#417]
- Healthcare template pass: 11 allied-health templates (opticians, physiotherapists, psychotherapists, laboratories, and more) plus blood-donation, dialysis-centres, and midwives, with a localized specialty legend [#414]

### Changed

- Curated per-template map legends ("Color by") tuned against live coverage across the whole template catalog, with demonstrator cities and refreshed category icons [#438], [#417], [#414]
- Consistent zoom control on all platform maps [#436]
- Align area and line map strokes with point-marker styling for a coherent look [#437]

### Fixed

- Judge dataset-fleet health against the real 24h refresh cadence — on both /api/health and the admin dataset-updates badge — to stop false "degraded" reports [#435], [#443]
- Stop a single failing dataset from jamming the dataset-update queue [#432]

[#414]: https://github.com/osmforcities/osmforcities/pull/414
[#417]: https://github.com/osmforcities/osmforcities/pull/417
[#432]: https://github.com/osmforcities/osmforcities/pull/432
[#435]: https://github.com/osmforcities/osmforcities/pull/435
[#436]: https://github.com/osmforcities/osmforcities/pull/436
[#437]: https://github.com/osmforcities/osmforcities/pull/437
[#438]: https://github.com/osmforcities/osmforcities/pull/438
[#443]: https://github.com/osmforcities/osmforcities/pull/443

## 1.15.0

### Added

- Redesigned dataset detail side-panel: compact tiered layout with stored stats and geometry-mix, edit/mapper recency, and tag-coverage charts, plus accessible freshness pills [#390]
- Per-template filterable-tag allow-list with a curated, localized map legend [#380]
- Template-management workflow and demonstrator-city registry, with filterableTags tuned against real data across core templates [#406]
- Education-domain templates and filterable tags (5 new templates) [#408]
- Mobility template tuning and a transit-platforms template [#415]

### Changed

- Render area names in the active locale across area and dataset pages [#381]
- Geometry-mix legend shows full grouped numbers (e.g. `22,986 m²`) with an icon-led section header [#404]

### Fixed

- Localize the dataset breadcrumb back-link area name from the server-resolved name [#416]
- Prevent hero map clipping on short windows [#382]

### Security

- Dependency security sweep [#400]

[#380]: https://github.com/osmforcities/osmforcities/pull/380
[#381]: https://github.com/osmforcities/osmforcities/pull/381
[#382]: https://github.com/osmforcities/osmforcities/pull/382
[#390]: https://github.com/osmforcities/osmforcities/pull/390
[#400]: https://github.com/osmforcities/osmforcities/pull/400
[#404]: https://github.com/osmforcities/osmforcities/pull/404
[#406]: https://github.com/osmforcities/osmforcities/pull/406
[#408]: https://github.com/osmforcities/osmforcities/pull/408
[#415]: https://github.com/osmforcities/osmforcities/pull/415
[#416]: https://github.com/osmforcities/osmforcities/pull/416

## 1.14.0

### Added

- Full-bleed, map-first layout for dataset pages [#349]
- Featured dataset hero map with info card on the home page [#356]
- Public pages for featured datasets [#373]
- Interactive map legend with curated color themes [#374]
- Zoom-responsive map rendering with a viridis-based data-age palette [#372]
- Dataset size cap at 25 MB with cached size-check verdicts [#363]

### Changed

- Center dataset and featured hero maps on the OSM admin_centre for large areas [#369], [#371]
- Slim the featured hero-map GeoJSON payload — Sao Paulo 10 MB -> 2.5 MB, Amsterdam 5.1 MB -> 2.3 MB [#377]
- Per-template map icons with category fallback [#365]
- Add filter-dimension computation helper (groundwork for the filter panel, epic #184) [#355]
- Audit and slim down the Playwright test suite [#351]

### Fixed

- Consistent zoom-to-area for the featured hero card [#376]
- Count only real dataset views by firing analytics events client-side, excluding scrapers [#353]
- Broken dataset links in report emails [#352]
- Lazy TTL refresh on area info to avoid stale/blocking lookups [#371]

[#349]: https://github.com/osmforcities/osmforcities/pull/349
[#351]: https://github.com/osmforcities/osmforcities/pull/351
[#352]: https://github.com/osmforcities/osmforcities/pull/352
[#353]: https://github.com/osmforcities/osmforcities/pull/353
[#355]: https://github.com/osmforcities/osmforcities/pull/355
[#356]: https://github.com/osmforcities/osmforcities/pull/356
[#363]: https://github.com/osmforcities/osmforcities/pull/363
[#365]: https://github.com/osmforcities/osmforcities/pull/365
[#369]: https://github.com/osmforcities/osmforcities/pull/369
[#371]: https://github.com/osmforcities/osmforcities/pull/371
[#372]: https://github.com/osmforcities/osmforcities/pull/372
[#373]: https://github.com/osmforcities/osmforcities/pull/373
[#374]: https://github.com/osmforcities/osmforcities/pull/374
[#376]: https://github.com/osmforcities/osmforcities/pull/376
[#377]: https://github.com/osmforcities/osmforcities/pull/377

## 1.13.0

### Added

- Admin-only manual dataset refresh with last-fetched timestamp caption [#346]
- Analytics: track sign-in, sign-out, downloads, page views, and featured-toggle events [#335], [#336], [#344], [#345]

### Changed

- Send visitor IP via `x-umami-client-ip` so server-side events resolve the right city [#344]
- Bound Umami fetch timeout and make event tracking non-blocking in routes [#335], [#336]
- Batch cron refresh tracking and gate manual dataset refresh to admins [#346]

### Fixed

- Featured dataset toggle now reflects the dataset's real featured state on the detail page. The dataset query omitted `isFeatured`, so the button always initialized as "not featured" (requiring two clicks to enable and showing the wrong state after reload) [#335]
- Admin status now refreshes from the database on every session check. Previously `isAdmin` was only written to the session token at sign-in, so an admin whose session predated their promotion (or whose token claims were reset by the next-auth upgrade) saw admin-only controls — including the featured toggle — hidden until signing out and back in [#335]
- Token refresh now fails closed on deleted users and uses edge-runtime-safe logging [#335]

### Security

- Bump js-yaml to 4.2.0 (DoS fix in the merge operator) [#337]

[#335]: https://github.com/osmforcities/osmforcities/pull/335
[#336]: https://github.com/osmforcities/osmforcities/pull/336
[#337]: https://github.com/osmforcities/osmforcities/pull/337
[#344]: https://github.com/osmforcities/osmforcities/pull/344
[#345]: https://github.com/osmforcities/osmforcities/pull/345
[#346]: https://github.com/osmforcities/osmforcities/pull/346

## 1.12.0

### Added

- Area page redesign: unified data-type browser with status filters, explore-style sections, and category discovery [#330]
- Template parent-child hierarchy support [#325]
- Save-limit quota UX [#328]

### Changed

- Renamed "Watch" to "Save" across UI strings, icons, schema, and the `dataset_watches` table (now `dataset_saves`) [#321], [#324], [#328]
- Explore listings restricted to featured or saved datasets [#327]
- Cache active templates query by locale [#332]
- CI: removed Cloudflare-blocked post-deploy health checks [#329]

### Security

- Resolved pnpm audit vulnerabilities [#333]

[#321]: https://github.com/osmforcities/osmforcities/pull/321
[#324]: https://github.com/osmforcities/osmforcities/pull/324
[#325]: https://github.com/osmforcities/osmforcities/pull/325
[#327]: https://github.com/osmforcities/osmforcities/pull/327
[#328]: https://github.com/osmforcities/osmforcities/pull/328
[#329]: https://github.com/osmforcities/osmforcities/pull/329
[#330]: https://github.com/osmforcities/osmforcities/pull/330
[#332]: https://github.com/osmforcities/osmforcities/pull/332
[#333]: https://github.com/osmforcities/osmforcities/pull/333

## 1.11.0

### Added

- Explore page sections: recently added, largest, most edited, most contributors [#311]
- MapLibre expression builders for auto-detected themes with blue-orange boolean palette and legend generation [#298]
- Workflow requirement: develop as source branch for main PRs [#313]

### Changed

- Dataset stats promoted to first-class indexed columns [#312]
- Explore page: extracted reusable components, simplified section pages, prioritized recently edited section [#311]
- Map themes: code quality improvements and translations [#298]

### Fixed

- Explore page: removed locale prefix from navigation links [#311]
- Explore page query performance with geojson exclusion and indexes [#309]
- Migration: added IF EXISTS guard to DROP INDEX [#309]
- Dataset stats: narrowed processDatasetStats parameter type [#312]
- i18n: added translation key for age option in theme selector [#298]

[#298]: https://github.com/osmforcities/osmforcities/pull/298
[#309]: https://github.com/osmforcities/osmforcities/pull/309
[#311]: https://github.com/osmforcities/osmforcities/pull/311
[#312]: https://github.com/osmforcities/osmforcities/pull/312
[#313]: https://github.com/osmforcities/osmforcities/pull/313

## 1.10.0

Featured datasets and a new Explore page make public discovery actionable:
users can browse highlighted datasets and navigate the catalog without signing in.

### Added

- Featured datasets: isFeatured field, admin toggle API, and badge on dataset detail page [#260], [#262]
- /explore page with improved dataset cards, category groups, and countryCode flags [#283]
- Map themes: auto-detect categorical vs. intensity visualization styles from dataset values [#281]
- Category model with parent/child relationships and YAML-to-DB sync [#280]
- Map tile provider config via env var; CartoDB with multi-subdomain fallback [#261]
- i18n review script with auto-discovered locales and word-boundary matching [#301]

### Changed

- DatasetCard redesign with stats slot and improved accessibility [#282]
- Homepage: replace multi-color accent rotation with consistent olive palette [#300]
- Area conversion: deep AreaConversion module with Zod validation [#299]
- Overpass snapshot pipeline deepened with structured logging [#284]
- Dataset transform service extracted from datasets API route [#274]

### Fixed

- Accessibility: missing aria-label/aria-labelledby on breadcrumbs, search, and dashboard grid [#248]
- Category relation included in all dataset API responses [#296]
- Overpass errors no longer exposed to clients [#247]
- Feature toggle: atomic TOCTOU fix [#262]

[#247]: https://github.com/osmforcities/osmforcities/pull/247
[#248]: https://github.com/osmforcities/osmforcities/pull/248
[#260]: https://github.com/osmforcities/osmforcities/pull/260
[#261]: https://github.com/osmforcities/osmforcities/pull/261
[#262]: https://github.com/osmforcities/osmforcities/pull/262
[#274]: https://github.com/osmforcities/osmforcities/pull/274
[#280]: https://github.com/osmforcities/osmforcities/pull/280
[#281]: https://github.com/osmforcities/osmforcities/pull/281
[#282]: https://github.com/osmforcities/osmforcities/pull/282
[#283]: https://github.com/osmforcities/osmforcities/pull/283
[#284]: https://github.com/osmforcities/osmforcities/pull/284
[#296]: https://github.com/osmforcities/osmforcities/pull/296
[#299]: https://github.com/osmforcities/osmforcities/pull/299
[#300]: https://github.com/osmforcities/osmforcities/pull/300
[#301]: https://github.com/osmforcities/osmforcities/pull/301

## 1.9.2

### Patch Changes

- Migrate to fetchDatasetSnapshot, delete useOverpassQuery [#234]
- Add dataset staleness check to /api/health endpoint [#214]
- Fix Umami session fingerprinting [#233]

[#234]: https://github.com/osmforcities/osmforcities/pull/234
[#214]: https://github.com/osmforcities/osmforcities/pull/214
[#233]: https://github.com/osmforcities/osmforcities/pull/233

## 1.9.1

### Added

- Responsive mobile layout for hero section with scaled typography (#229)

### Changed

- Centralize analytics event constants and enhance Umami tracking with client info (#230)
- Cleaner search placeholder behavior (#228)

## 1.9.0

### Minor Changes

- Public discovery: search and area pages now accessible without authentication. Logged-out users see dataset upsell CTA.

## 1.8.0

### Added

- SEO infrastructure: meta tags, structured data (JSON-LD), sitemap.xml, robots.txt (#168, #223)
- Branding assets: favicons, Apple touch icon, PWA icons, OG image, PWA manifest (#222)
- AOI bounds display on dataset pages with boundary API endpoint (#221)
- Hotels template (tourism=hotel) with translations (#219)

### Changed

- Reposition SEO from "monitor changes" to "browse and download city data" across all locales (#224)

## 1.7.0

### Minor Changes

### Added

- Feature detail panel on dataset map: click a map feature to open a panel showing its OSM tags and metadata (#208)
- Highlight selected feature on the map while detail panel is open
- Pointer cursor on hoverable map features

## 1.6.5

### Patch Changes

### Added

- Self-hosted Umami analytics with server-side event tracking:
  - User funnel: sign-up, follow
  - Dataset lifecycle: refresh, data count change, deprecation
  - Dataset engagement: map view, GeoJSON export
- MIT license

### Changed

- Cap max follows per user at 10; returns 403 with `follow_limit_reached` on excess

### Fixed

- Use app hostname (not analytics server) in Umami payload

## 1.6.4

### Patch Changes

- Emit additional server-side Umami events for dataset lifecycle (create, follow, unfollow, user refresh, cron refresh), page views (area template discovery, dataset detail, watched dashboard), and GeoJSON download via `GET /api/datasets/[id]/export`.

### Fixed

- Dataset GeoJSON download falls back to client-side blob when the export API returns a non-success response (#205).
- Fix session cookie domain isolation between staging and production (#201)

## 1.6.3

### Patch Changes

### Changed

- Refactor email internationalization to use `use-intl/core` translator APIs.
- Switch default Overpass API endpoint to VK Maps with opt-in User-Agent behavior.

### Fixed

- Fix email formatting and translation interpolation issues introduced during i18n refactor.
- Fix deprecated dataset notice handling in user reports (correct template at `daysRemaining = 0` and include all deprecated dataset notices).
- Improve email test stability by clearing translation message cache between test runs.

## 1.6.2

### Patch Changes

- Fix email gender agreement - use correct grammatical gender based on user profile setting

## 1.6.1

### Patch Changes

- Fix user report submission concurrency issues

## 1.6.0

### Minor Changes

- Release v1.6.0

  - Move dashboard to /dashboard route with locale-aware navigation (#156)
  - Add Storybook v10 with component testing (#157)
  - Localize email notifications with ICU plural format (#176)
  - Add email notification translations (#174)
  - Add template sync and 30-day soft deprecation (#172)
  - Add template translations (#160)
  - Fix auth redirects, search input, CI deploy workflow
  - Require tests to pass before deployment

## 1.5.1

### Patch Changes

- Fix Create Account button to link to /enter route

## 1.5.0

### Minor Changes

- Revamp homepage with hero section, features showcase, dataset showcase, use cases, and final CTA sections. Add reusable Heading component with typography scale and CategoryCard component. Integrate Design Atlas tokens for consistent styling. Improve dashboard empty state with search functionality. Fix translation/i18n issues including date placeholders, spacing, and missing translations. Enhance test infrastructure with Playwright improvements and CI stability fixes.

## 1.4.3

### Patch Changes

- Fix React Server Components security vulnerabilities (CVE-2025-55183, CVE-2025-55184, CVE-2025-67779) and ensure Next.js production builds pass in CI.

  - Upgrade Next.js 15.3.6 → 15.5.9
  - Upgrade React 19.2.1 → 19.2.3
  - Upgrade react-dom 19.2.1 → 19.2.3
  - Fix [locale] layout type signature for Next 15.5.9 compatibility
  - Add Next.js production build step to CI checks workflow

## 1.4.2

### Patch Changes

- Patch critical React Server Components security vulnerability (CVE-2025-55182)

  - Upgrade Next.js 15.3.3 → 15.3.6
  - Upgrade React 19.1.0 → 19.2.1
  - Upgrade react-dom 19.1.0 → 19.2.1
  - Upgrade eslint-config-next 15.3.3 → 15.3.6

  Fixes unauthenticated remote code execution vulnerability (CVSS 10.0)

## 1.4.1

### Patch Changes

- Fix email subscription logic to prevent reports when no recent dataset activity

## 1.4.0

### Minor Changes

- Add CI/CD deployment automation for production environment and API metadata endpoint

## 1.3.0

### Minor Changes

- ## Features

  - Enhanced session persistence and cross-domain authentication
  - Require email verification for user reports

  ## Fixes

  - Fix user reports to include watched datasets instead of owned
  - Update deprecated /watched link to dashboard in user reports
  - Change cookie prefix from **Host- to**Secure- for better compatibility

## 1.2.0

### Minor Changes

- ## Features

  - Complete tab navigation layout consistency with accessibility improvements
  - Simplify dashboard to focus on followed datasets
  - Add consistent User-Agent headers for OSM API requests
  - Remove deprecated area generation code

  ## Fixes

  - Remove logout noise and enable email sending in development
  - Prevent immediate email when users enable or change email report preferences
  - Update authentication variables and configuration

  ## Infrastructure

  - Complete Postmark email migration for improved deliverability
  - Enhance deployment playbook with explicit branch checkout
  - Seamless Area Discovery Migration for better UX

  ## Developer Experience

  - Remove hardcoded Overpass API URL
  - Migrate navbar to React Aria with Design Atlas tokens
  - Add age-based visual highlighting for better data visualization

## 1.1.0

### Minor Changes

- Postmark email migration, enhanced dataset explorer, minimal area page, navigation improvements, and enhanced testing

## 1.0.0

### Patch Changes

- Add changesets for version management
