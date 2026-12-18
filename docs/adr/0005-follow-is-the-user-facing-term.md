# Follow is the user-facing term

People see "Follow" and "Following" wherever the app shows their relationship to a Dataset ([#983]). Following a Dataset sends report emails when its data changes and lists it on the dashboard. The term names that email promise.

## History

- **Watch**: the first term. "Mais vistos" and "Más vistos" read as "most viewed", the wrong meaning.
- **Save** ([#318], June 2026): led with the bookmark benefit and left the emails for later. Few people who saw a Dataset saved it, and fewer came back. The home and about pages kept describing the feature as following.
- **Follow** ([#983], December 2026): the button promises what it does.

## What this means

- UI copy, emails, docs and the glossary say follow, following, followers and unfollow, in every locale.
- Following keeps the promise: a new follow, or a request for the ready email, turns report emails back on (`reportsEnabled`) for the whole account. As in Preferences, the next report then waits a full period. To stop emails about a dataset, unfollow it.
- Code keeps save for now (`DatasetSave`, `savedBy`, `saveLimit`, `/api/datasets/[id]/save`). [#320] renames identifiers, routes and the Prisma model once the new term has proved out.
- The analytics events `dataset_save` and `dataset_unsave` never change, so their series stay continuous.

## Considered

- **Keep Save and reword the tooltip.** The label still reads as a bookmark; the tooltip is seen after the decision.
- **Subscribe.** Reads as a paid plan or a newsletter.

[#318]: https://github.com/osmforcities/osmforcities/issues/318
[#320]: https://github.com/osmforcities/osmforcities/issues/320
[#983]: https://github.com/osmforcities/osmforcities/issues/983
