# The map looks read local density, counted on a grid

The map draws sparse datasets with large dots and dense ones with small dots ([#789]). It picks the look from one number per geometry kind, the local density: `geometryMix.pointsPerKm2` and `geometryMix.areasPerKm2`. The tiler computes it at bake time ([definition]), the app only stores and reads it.

How it works: put a grid of about 500 m cells over the features. Ask each feature how many features share its cell, itself included. Average the answers over the features and divide by the cell area. Busy cells weigh more because more features live in them, so empty space and a few far outliers do not make a town read as sparse. Ecology calls this Lloyd's mean crowding plus one, since a feature alone in its cell counts as 1 (not our `cellOverlap`).

## Considered

Timed on 2026-11-29 in plain Python, same input for both methods:

| Input | Features | Local density | Nearest neighbour |
| --- | --- | --- | --- |
| Amsterdam buildings | 197,696 | 2,840/km2 in 0.03 s | 4,015/km2 in 2.2 s |
| Phoenix pools (points) | 110,769 | 271/km2 in 0.02 s | 302/km2 in 0.4 s |
| Phoenix pools (polygons) | 6,544 | 119/km2 in under 0.01 s | 43/km2 in 0.04 s |

- **Count over the bounding box.** Dropped: a town inside a large box reads as sparse. Kept only as the fallback for stats baked before the tiler had local density, times 4, because it reads 4 to 20 times lower on the gallery datasets.
- **Nearest neighbour** (average distance to the closest feature, turned into a density). Dropped: 20 to 75 times slower on the larger inputs, about 10 times the memory, and it assumes features are spread at random. Clumped polygons read too sparse: Phoenix pool polygons land below the dense line (75/km2) instead of above it.
- **Kernel density.** Dropped: it gives a smooth surface, not one number, and costs more.

For scale, the tiler adds 1.9 s and about 200 MB on São Paulo buildings (2.14M) ([tiler PR #81]).

## Lines are not counted

Lines have one look for every dataset, so nothing would read the number. A long road also crosses many cells but would count in one. If lines need it later, measure line length per km2, not a count.

## Consequences

- The cell size of about 500 m is a choice. Two features on either side of a cell edge do not see each other.
- A polygon counts at the first corner of its outline, not its centre. Fine for buildings, off for a large park.
- Older stats use the fallback until their next bake.
- Later, with their own tickets: show the number in the dataset panel, and add more numbers on a dataset's shape for similarity search.

## Revisit when

- A gallery review finds a wrong look caused by the number, not by the threshold.
- Lines get their own looks.

[#789]: https://github.com/osmforcities/osmforcities/issues/789
[definition]: https://github.com/osmforcities/overpass-pmtiler/blob/main/API.md
[tiler PR #81]: https://github.com/osmforcities/overpass-pmtiler/pull/81
