# No zod in client code

Modules that client components import do not use zod ([#890]). zod v4 adds its full runtime to every page that imports it, and `src/lib/utils.ts` is imported by almost every client component. Since [#943] no client chunk ships zod.

zod stays on the server: route handlers check request bodies, and the template catalog loader checks its rows.

## What this means

- Client code checks shapes with plain code, as `parseBbox` in `src/lib/utils.ts` does.
- `src/lib/api-client.ts` does not check response bodies. The routes are ours, so their types are the contract: a route types its JSON with the shared response type from `src/types/api.ts` (for example `NextResponse.json<RefreshResponse>`), and a change on either side fails type-check.
- A shared schema module used on both sides must not be imported from client code. Import the inferred type with `import type`, which is erased at build time.

## Considered

- **`zod/mini`.** Smaller, but still a runtime on every page, for checks on our own responses.
- **Keep response checks.** They caught nothing a typed route would not, at a cost to every page.

## Revisit when

- The client reads a response from a service we do not run. Check that one at the boundary, with plain code or a lazily loaded schema.

[#890]: https://github.com/osmforcities/osmforcities/issues/890
[#943]: https://github.com/osmforcities/osmforcities/pull/943
