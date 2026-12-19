# Play Store Contract Breakage Runbook

Google Play changes its page structure without notice. When it does, the recorded
fixtures still parse but the live pages no longer match the paths in `specs.ts`.
This runbook turns that break into a fifteen minute patch.

1. **Signal.** The scheduled `Live contract tests` workflow fails and an issue
   labeled `contract-breakage` appears, or users report a `SpecError`. The issue
   names every failing suite in its title and lists each failing test with the
   `SpecError` field lines (broken fields and the paths that were tried) inline,
   so triage starts without opening the run log.

2. **Refresh and reproduce.** Run `pnpm fixtures:update`, then `pnpm test`. The
   failing tests throw `SpecError`s that name every broken field and the paths
   that were tried. Scope the refresh to the features named in the issue title
   with `pnpm fixtures:update <feature>` (for example `pnpm fixtures:update app`)
   to skip re-recording unaffected suites.

   `search/biedronka-pl.html` is recorded from the `pl` storefront on purpose: it
   is the only fixture whose exact match card sits outside the first section, so
   it is the offline reproduction of issue #113. A refresh that flattens it fails
   the shape gate in `src/features/search/search.test.ts` with a message naming
   the re-record task. Re-record it from a query that still serves a card outside
   the first section rather than deleting the gate.

   `cluster/offer-items.json` is a frozen live snapshot that `pnpm fixtures:update`
   never touches: it holds 16 raw continuation items captured on 2026-10-02,
   including a sale to zero that no longer exists to record. Keep it as is, and
   add a new entry beside it when a fresh offer shape needs pinning.

3. **Repair the paths.** Open the matching `src/features/<name>/specs.ts`, inspect
   the refreshed fixture (search the expected value in the raw HTML or batch
   payload to find its new indexes), and update only the paths. Prefer appending
   the new path before the old one so both page generations keep working during
   rollout.

4. **Check moved blocks.** When a whole `ds:` block moved, inspect
   `AF_dataServiceRequests` in the refreshed fixture. One RPC ID may bind several
   `ds:` blocks. The parser evaluates every block bound to the declared RPC ID
   and selects the only candidate that passes the root's structural schema. If
   the RPC ID changed, update the root spec's `rpcId`. Do not change it merely
   because the absolute block key moved.

5. **Verify and ship.** Verify with `pnpm test && pnpm test:e2e`, commit as
   `fix(<feature>): repair <field> paths after play store change`, merge, and let
   Release Please cut the patch.

6. **Close out.** Close the breakage issue with a link to the fix commit.

## RPC anchor diagnostics

An `rpc-anchor-fallback` integrity event means no block reached through the
declared RPC ID passed structural validation, but a declared absolute `ds:`
fallback did. Treat the event as an early contract-drift warning even when the
public result still looks correct.

1. Refresh only the affected fixture with `pnpm fixtures:update <feature>` and
   reproduce with `pnpm test`.
2. Inspect `AF_dataServiceRequests` and list every key bound to the event's RPC
   ID. Compare each block with the root schema and the recorded fixture before
   changing the anchor.
3. Update the `rpcId` only when Google changed the stable RPC ID for the same
   response semantics.
4. Update an absolute fallback only after confirming that the new block carries
   the same semantic root. Keep still-valid fallbacks during a rollout.
5. Add or update an in-memory routing mutation that moves the root, reverses
   routing order, and proves no fallback event is emitted on the repaired route.

An ambiguity `ParseError` names two or more routed keys because more than one
candidate passed the structural root schema. Routing-table order must not decide
the winner. Inspect the candidates and tighten the schema around stable root
structure until exactly one validates; do not pick the first key or delete a
valid route to silence the error.

A `developer` continuation raises the same event with a message of the form
`continuation apps resolved at <path> instead of <path>`. It means the page carrying the apps
sat at the declared fallback layout rather than at the primary one, so the public result is
still complete. The primary layout follows the kind of `devId`: `NUMERIC_CLUSTER_LAYOUT` for
numeric ids and `NAME_CLUSTER_LAYOUT` for names, both in `src/features/developer/specs.ts`.

1. Record the continuation with `pnpm fixtures:update developer-continuation` and compare the
   apps and token positions with both layouts.
2. Promote the layout Google now serves to primary for that kind of `devId` and keep the other
   as the fallback during the rollout.
3. Extend the recorded fixture tests so the repaired route emits no event.

The other integrity reasons have narrower responses:

- `optional-section-parse`: refresh the fixture and inspect the named
  best-effort section. Required fields and roots must still fail loudly.
- `pagination-token-cycle`: preserve the captured request sequence, confirm the
  repeated token, and inspect the pagination response before changing token
  extraction. Tokens must never be written to logs or event messages.
- `section-anchor-fallback`: the exact match card resolved outside its declared
  anchor. The event message names the section and index where it was found.
  Refresh the search fixture, move `EXACT_MATCH_MAPPINGS.card` to the reported
  index, and confirm the event stops. The public result is already correct, so
  this is a scheduled repair rather than an outage for consumers, but leaving it
  unrepaired means the next drift has no anchor left to fall back from. The
  exact match tripwire below therefore fails the live run on it, the same way
  the suite already fails on `rpc-anchor-fallback`, so that the repair is
  actually scheduled rather than accumulated.

### Cluster continuation end

The last continuation page of a cluster serves its token node (`[0, 0, 7]` for
`similar`) as `null`, or omits it. That is the normal end of the list, and the
optional raw path schemas read `null` like an absent value. A
`cluster-page-parse` event whose message names the token response means the
node held something that is neither `null`, absent nor a `[?, token]` pair, so
treat it as a path drift and diff the `PAGINATION_MAPPINGS` and
`CLUSTER_MAPPINGS` constants against a fresh recorded continuation
(`pnpm fixtures:update similar-continuation`).

A continuation that Google answers with a null payload and status `5` (a
`wrb.fr` frame whose data slot is `null` and whose status slot reads
`[5, null, [[...PlayDataError, [1]]]]`) ends the list the same way and raises no
event: the server had nothing more to serve for that token. Any other status
with a null payload still raises `cluster-page-parse`. Status `3` is what Google
returns when the request body itself is malformed, so treat it as a drift in
`buildClusterBody` or `clusterUrl` rather than in the response paths.

## Live contract assertion rules

The scheduled suite exists to catch scraper breakage, not catalogue movement. An
assertion that fails because Google reshuffled its catalogue creates a false
`contract-breakage` issue and trains everyone to ignore the signal. Five rules
keep every assertion under `e2e/` true whatever Google serves today:

1. **Never assert how many.** No floor, ceiling, equality or fill ratio on
   returned data, and no comparison of two lengths. See "Counting rules".
2. **Require a non empty result only where empty means drift.** A drifted item
   path reads as an empty list, so `expectServed` sits on unfiltered flagship
   surfaces, the owned listing and continuations whose token was just served.
   Anywhere else an empty result is a legal answer.
3. **Never depend on one third party listing.** Any of them can be delisted, so it
   goes into a pool. `listedAmong` and `firstServed` in
   `e2e/anchors.ts` skip a listing that answers `NotFoundError` and fail only
   when the whole pool is exhausted. Issue #215 came from two tests that each
   named one third party app: its publisher removed it, the scraper correctly
   threw `NotFoundError`, and the daily run was red until the pin went away.
   About 4% of 437 listings sampled in October 2026 were gone eleven weeks later.
4. **Optional fields are filled somewhere, never everywhere.** See "Optional
   field presence".
5. **Take the expectation from the same run.** Compare a continuation with the
   first page it continued from, a search item with its own listing, a short
   permission list with the detailed one.

Within those rules an assertion is one of four kinds:

- **Shape.** A field exists with the right type, a url resolves to the store
  origin, an icon is served over https.
- **Cross-field consistency.** Two fields that come from _different_ page nodes
  agree: `free` against `price` and `currency`, `score` against `scoreText`,
  `installs` against `minInstalls`. These are the sharpest detectors in the
  suite, because a drifted path breaks the agreement immediately while catalogue
  movement never does. Agreement is an invariant only where the page derives one
  field from the other. Two quantities Google computes separately are not in a
  subset relation even when one reads as a subset of the other in every sample:
  issue #175 came from requiring the review count to stay at or below the rating
  count.
- **Cross-surface agreement.** The same app read through two surfaces in one run
  carries the same title, developer and offer.
- **Immutable fact.** A release date already in the past on the owned listing, a
  category id that is part of the taxonomy constant.

Concretely, do not pin whether a specific third party app exists, has reviews,
is in preregistration or ranks for a term, how many apps Google recommends or a
developer publishes, whether a category is empty, or whether a class of item is
currently served inside a Google served set. Issue #161 required an unrated
legacy review behind the watch filter and issue #169 required any review at all
behind a device filter; both were served again within hours. When a state still
deserves live coverage, assert the contract on whatever is served and report the
state with vitest's `annotate`:

```ts
expectReviewsContract(data, appId, label);
const unrated = data.some((review) => review.score === 0);
await annotate(`${appId} serves ${unrated ? 'some' : 'no'} unrated legacy review`, 'notice');
```

Two kinds of anchor may be named alone. The owned listing `com.adex77.WhereAmI`
changes only when the person reading the failure changes it, so prefer it
whenever it can carry the state. The flagship constants in `e2e/anchors.ts`
(`TRANSLATE`, `WHATSAPP`, `INSTAGRAM` and the Google developer id) stand in for a
busy app with a long review stream. Losing one of those would be news, and one
constant moves every test that uses it. No other listing may fail a run alone.

### Counting rules

Counts never detect a parse break. Item extraction is all or nothing: a
malformed item throws a `SpecError`, and every path that skips data on purpose
reports it through `onDegradation` or `onIntegrityEvent`. A drifted path shows
up as an error, an event, an empty result or an empty field, never as a few
items fewer. The one known exception is `screenshots`, which drops a node it
cannot read without an event; a fixed count could not tell that from a publisher
removing a picture. What a count does detect is Google resizing a page, which
the parser survives: issue #116 pinned a hundred apps on a developer page and
issue #119 pinned 200 on a top chart that served 199.

What a count was once used to prove is proven by identity instead:

- **A continuation was followed.** `splitAtFirstPage` splits the result by the
  ids of the first page of the same run, requires that page whole and in order, and
  requires something past it.
- **Nothing was repeated.** The same helper rejects an id that is served twice, and a
  stream equals the list read from the same pages.
- **A result without a token is whole.** The ids equal those of its only page.
- **A filter reached Google.** Every review carries the requested score, a paid
  search holds an app that costs something, and a device stream shares no review with
  the mobile stream of the same app.

For search, similar and developer the anchor and the call under test have to read
the same first page, because Google can serve one cluster with a token on one
request and without it on the next (issue #197). Build both on one
`memoizingResolveClient()`.

The similar and suggestion caps and the number of requests an iterator issues are
properties of this library, so the offline suite proves them deterministically.
It also proves that `num` and `pageSize` are written into the request. Whether
Google still honours the size it is sent is a known gap: only a count could show
it, and a page of another size parses correctly.

### Shared invariants

Reach for these helpers before writing a bespoke loop of assertions, and add to
them when a new agreement turns up.

In `e2e/contracts.ts`:

- `expectAppItemsContract` for search, list, similar and developer items.
- `expectListingContract` for a full `app()` result, which composes the offer,
  offer node, rating, installs, purchase and discount invariants.
- `expectHistogramTracksRatings` for flagship listings only.
- `expectReviewsContract`, `expectPermissionsContract` and
  `expectSafetyReportContract` for the report surfaces.
- `expectTaxonomyMembership` for a listing's `genreId` and category ids.
- `expectServed` for a surface where empty means drift.
- `splitAtFirstPage` for an aggregate that crossed a page boundary.
- `expectListingAgreement` and `expectOfferAgreement` for an item measured
  against the same app's listing.

In `e2e/helpers.ts`:

- `listedApps` and `findPaidApp` for `app()` results read through a pool.
- `expectListingOffersAgree` samples priced items first, then free ones, and
  requires an item priced above zero in that sample, so a surface that reads the
  price from anything but the offer micros cannot pass on free apps alone.
- `expectDeveloperIdAgreesWithApp` for the developer link of a continuation item.

The offer fields deserve their own note, because they are the one place where
absence carries meaning. `price`, `currency` and `priceText` are three sibling
indices of a single offer node, and `originalPrice` and `discountEndDate` hang
off the same parent. When Google serves no offer node the parser falls back to
`price` 0, `free` false and `priceText` "Free", so an undefined `currency` is
the signal that the whole node was missing. `expectOfferNodeConsistency` asserts
that implication on every listing: it fires the moment one of those indices
drifts while its siblings still resolve, and never fires when a listing changes
what it costs.

A consequence worth stating plainly: `free` false is not the claim "this app
costs money", because an offerless listing also reads as `free` false with
`price` 0. Read `currency` first when deciding which state a listing is in.

Continuation items (`similar` and `developer` past their first page) read
`price` and `free` from the offer micros like first page items do, never from
the display text, because the text is
locale formatted: `4,69 €` and `R$ 19,99` carry a decimal comma, `￥1,300` a
thousands comma, and an Arabic storefront serves Eastern Arabic digits. A
listing on sale to zero is `price` 0 and `free` true on every surface, the same
as its `app()` result. A continuation item with no offer node at all reads
`free` true, because Google drops the node for free apps on those pages, while
a first page item with no offer node reads `free` false like a search row. So
an undefined `currency` on a continuation item does not separate a free app
from an offerless listing; call `app()` when that distinction matters.

Two tolerances in the suite are measured, not guessed, and both sit between
fields the page derives from one another:

- The histogram tracks the rating count to within 10% on the flagships. The
  buckets and the count are one identity read at two moments, and the tolerance
  absorbs the lag. Measured on 2026-09-17 the gap was under 0.01% above a million
  ratings. It grows as listings shrink (2 of 13, 3 of 26), so a small listing is
  never measured.
- `scoreText` is the score rounded to one decimal, so it agrees to within 0.051
  once the locale decimal comma is normalized.

Two localized formats decide whether a check runs at all. The install count
comparison only runs when the string is plain grouped ASCII digits, so a
storefront that abbreviates the tier (`10万+`) or uses Arabic-Indic digits skips
the equality instead of comparing a value it cannot read. The `IAPRange` shape
check accepts any Unicode decimal digit, because the Arabic storefront serves
`‏١٢٫٩٩ ج.م.‏ - ‏١٢٬٢٤٩٫٩٩ ج.م.‏ لكل عنصر` and the Japanese one serves
`￥50～￥57,800/アイテム`.

Re-measure with a scratch probe before moving any of them.

### Maintained anchor pools

A pool guards a state that only Google or a publisher decides. It fails when no
entry carries the state, and the message names both possible causes: the path
drifted, or the pool needs new entries. Probe a few well known candidates with
the library first. If one of them carries the state, replace the stale entries
and commit as `test(e2e): re-anchor the <name> pool`. If none does, treat it as a
drift. Never delete a pool assertion, since it is the only live gate on its path.

| Pool                                                  | File                         | State at least one entry carries                          |
| ----------------------------------------------------- | ---------------------------- | --------------------------------------------------------- |
| `PAID_APPS`                                           | `e2e/anchors.ts`             | costs something on the `us`, `de` and `jp` storefronts    |
| `NUMERIC_DEVELOPER_ANCHORS`, `NAME_DEVELOPER_ANCHORS` | `e2e/developerAnchors.ts`    | developer page with a continuation token                  |
| `PAID_DEVELOPER_ANCHORS`                              | `e2e/developerAnchors.ts`    | the same, with paid apps past the first page              |
| `SEARCH_CONTINUATION_ANCHORS`                         | `e2e/searchAnchors.ts`       | search with a continuation token                          |
| `SIMILAR_CONTINUATION_ANCHORS`                        | `e2e/similarAnchors.ts`      | similar cluster with a continuation token                 |
| `PAID_SIMILAR_CONTINUATION_ANCHORS`                   | `e2e/similarAnchors.ts`      | the same, with a paid app past the first page on `de`     |
| `REVIEW_FILTER_ANCHORS`                               | `e2e/reviewAnchors.ts`       | filtered review page with a token, per device and score   |
| `EXACT_MATCH_CARD_CANDIDATES`                         | `e2e/search.e2e.test.ts`     | exact match card for its package id                       |
| `PLAY_PASS_CANDIDATES`                                | `e2e/edgeCases.e2e.test.ts`  | included in Play Pass                                     |
| `REGION_RESTRICTED_ANCHORS`                           | `e2e/edgeCases.e2e.test.ts`  | sold on its home storefront and withheld abroad           |
| `ID_SHAPES`                                           | `e2e/appId.e2e.test.ts`      | app with that id shape that has reviews                   |
| `STOREFRONT_TERMS`                                    | `e2e/suggest.e2e.test.ts`    | prefix that completes on its storefront                   |
| `STOREFRONT_SENSITIVE_ANCHORS`                        | `e2e/datasafety.e2e.test.ts` | data safety practices that differ between two storefronts |

`SPARSE_LISTINGS` and `PREREGISTRATION_CANDIDATES` in
`e2e/edgeCases.e2e.test.ts` carry no state gate. Listings gain ratings and
launch, so the suite asserts the contract on each and annotates which ones are
still in that state. Both branches are covered offline in
`src/features/app/app.test.ts`.

`TOKENLESS_SEARCH_TERMS` and `SPARSE_SIMILAR_ANCHORS` carry no gate either. They
are walked with `findServed`, and a test that needs one skips with a reason on the
day Google paginates every probed term or no sparse cluster. The token paths
themselves are gated by the continuation pools above.

Preregistration and the offer node are independent, and conflating them broke
the scheduled run once already. Measured on 2026-08-28,
`com.ironhidegames.android.kingdomrush6.genesis` preregistered while serving a
full `[0, "USD", ""]` offer tuple, while three other candidates preregistered
with no offer node at all. Carrying an offer node is the publisher's choice, not
a property of the release state, so never assert one from the other.

Refresh that list from Google's own preregistration shelf, which search does not
surface:

```
https://play.google.com/store/apps/collection/promotion_3000000d51_pre_registration_games?hl=en&gl=us
```

Scrape the `id=` parameters out of that page, confirm `preregister` on a handful
with `app()`, and commit the replacements as
`test(e2e): refresh the preregistration candidates`.

### Similar continuation pool

A similar cluster is a set Google recommends, so its size, what it holds and
whether its first page carries a continuation token are served state. Issue #197
came from pinning them on single third party apps: measured on 2026-11-12, the
German cluster of `com.mojang.minecraftpe` served no token on five requests and
a token on a sixth, minutes apart. Every tokenless page parsed cleanly and held
no token anywhere in its HTML, so the parser read exactly what Google served.

`SPARSE_SIMILAR_ANCHORS` holds clusters that have ended after one continuation,
which is the only live route onto a final page with a null token node. Where a
cluster ends is served state too, so the sparse probe annotates what the token
node held and never asserts it. The `similar-continuation` fixture recorder walks
the same pool and records the first cluster that ends on a null token node, and
skips a listing that answers 404, so one delisted app cannot abort
`pnpm fixtures:update`. `test/fixtures/similar/mhadv-continuation-last.txt` keeps
the name of the listing it was first recorded from, and the offline tests pin its
20 apps and the `DHGAMES` developer link, so update them together with any fresh
recording.

When the pool fails because no anchor serves a token:

1. Probe a handful of flagship listings with `fetchSimilarFirstPage` and read
   `token`. If any of them serves one, replace the pool whose app ids the
   message lists in `e2e/similarAnchors.ts` with listings that do and commit as
   `test(e2e): re-anchor the similar continuation pool`.
2. If none does, either Google stopped paginating similar clusters or the first
   page token moved off `CLUSTER_PAGE_MAPPINGS.token`. Record a cluster page
   with `pnpm fixtures:update similar` and search it for a string beginning
   `IAB`, which is how every continuation token has started so far. A token
   found at another index is a path drift to repair in
   `src/features/similar/specs.ts`; no token on a cluster the browser still
   scrolls means the pagination contract changed and has to be ported again.

## Serving regime tripwires

Two pools in the search suite fail when Google changes what it serves rather than
where it serves it.

The exact match pool is the only live gate on the card path. The card is parsed
by `exactMatchSpecs`, which shares no path with the ordinary result specs, and
four of its fields have a single source each in the page, so a drift there
deletes the top result silently. On the first result page `developerId` is
produced by `exactMatchSpecs` alone (continuation results read it from the
cluster item link), so a first result carrying one proves the card path ran
rather than the list happening to rank the app first. No owned listing can carry
this state: measured on 2026-09-11, a package id search for
`com.adex77.WhereAmI` serves a list and no card in both the `us` and `pl`
storefronts.

Search pagination is opportunistic. Google serves a continuation token only for
some terms, so `findSearchContinuationAnchor` walks
`SEARCH_CONTINUATION_ANCHORS` and fails only when no term serves one:

1. Probe a few single character terms and app names with `fetchSearchFirstPage`
   and read `page.token`. If any of them still serves one, replace the pool in
   `e2e/searchAnchors.ts` with terms that do and commit as
   `test(e2e): re-anchor the search continuation pool`.
2. If none does, Google withdrew search pagination again, as it did in
   July 2026. Open `play.google.com/store/search?q=a&c=apps` in a browser with
   the network panel filtered to `batchexecute` and scroll to the bottom of the
   results. Note the `rpcids` of any request that returns app items: in July
   2026 only `teXCtc` fired and it returns related-search chips, not apps.
3. Do not touch the continuation tests until step 1 or 2 has decided whether the
   regime changed. A continuation that is still served but fails to parse shows
   up as a `cluster-page-parse` degradation event instead of an exhausted pool.
   Search continuation items use the cluster item shape
   (`src/core/clusterItem.ts`), the same one `similar` and `developer` read, so
   diff a fresh recorded continuation
   (`pnpm fixtures:update search-continuation`) against
   `test/fixtures/search/fl-studio-mobile-continuation.txt`.

Page sizes are recorded here for reference only and asserted nowhere. On
2026-09-10 the numeric developer first page served 10 apps and a token, the
similar cluster's first page 50 apps and a token, an English search first page
30 results for "geography quiz" and 20 for "panda", and a reviews page 150
reviews. On 2026-10-02 a search first page carried a continuation token for the
single character terms and digits and for a minority of app names, and for none
of 89 randomly drawn app titles. On 2026-09-22 the reviews RPC honoured every
page size from 1 to 4500 exactly, served an empty payload with no token for 4501
and above, applied the score filter on all three sorts and the device filter for
the four exposed device ids across two pages, and treated a continuation token as
a position cursor independent of the filters and page size that minted it.

Never answer a failure here by weakening the assertion (hard rule 11): re-anchor
the pool, or port the changed contract again.

## Optional field presence

An optional field (`score`, `scoreText`, `summary`, `currency`, review `text`,
`userImage`) legally parses as `undefined`, so a path that drifts onto nothing
produces a green run with hollow data instead of a `SpecError`. The live
suites guard that through `expectFieldFilledSomewhere`, which requires each
listed field to be filled on at least one item of the result set, and
`expectFieldFilledOnEachPageShape`, which runs the same check on the first page and
on the continuation that `splitAtFirstPage` returned. An empty array counts as
unfilled. Those are the two signatures a drift has: a moved path fills nothing on
any item, and a continuation shape that broke fills nothing past the first page.
How many items fill a field is catalogue state, so no suite asserts a fill ratio.

For `app()` and `dataSafety` the set is a basket of listings. No single listing
has to fill every field: the owned listing carries most of them, and the others
cover what it lacks.

A failing gate names the page shape in its label, and that label is the
triage:

- **A `... first page` label, or a surface without a continuation** means a
  moved path. Run `pnpm coverage:live` to see which other anchors starve the
  same field, then fix the matching `src/features/<name>/specs.ts` per the
  steps above and refresh the fixtures with `pnpm fixtures:update`.
- **A `... continuation` label while the `... first page` gate of the same
  test is green** means the continuation shape broke, so start at
  `src/core/clusterItem.ts`. The report script reads whole aggregates and
  cannot show this split, which is why the gate carries it.

Never satisfy a presence gate by dropping the field from the list or by turning
it into a ratio (hard rule 11): the fix is a re-port of the path.

## Rate limit and cancellation semantics

Two symptoms in this area look like breakage and are not.

**A `RateLimitError` with no retries.** The client honors a `Retry-After` header
only up to `MAX_RETRY_AFTER_MS`, 60 seconds, in `src/core/http.ts`. A longer
value ends the call immediately with the mapped status error rather than parking
it for minutes; the ceiling is fixed and independent of `timeoutMs`. One fetch, no retry, and a `429` in the
error's `status` is the expected shape, not a bug. If Google starts routinely
serving values above the cap, that is a serving regime change: record the
measured values in a pull request before touching the constant, and never raise
it to green a run.

**A wait that ignores the header.** `Retry-After` is parsed to RFC 9110's
grammar, `1*DIGIT` or an HTTP date beginning with a day name. Anything else,
including an empty header, `1e3`, `0x10`, `1.5` and a past or present date, falls
back to jittered exponential backoff. A server sending a non-conforming value
will therefore appear to be ignored, which is correct.

Cancellation is terminal and immediate at every stage: before the call, during
the request or body read, during backoff or a `Retry-After` wait, and while
queued behind a throttle slot. An aborted call performs no fetch, consumes no
rate slot, and leaves no listener on the caller's signal. It emits no lifecycle
hook event past the point of abort, with one exception: a custom `fetchImpl`
that ignores `init.signal` still yields an `onResponse` event when its late
response settles, and the call then rejects with the caller's reason. `e2e/client.e2e.test.ts` gates the queued
case live: with a throttle of one request per second, four calls sharing one
signal must all settle inside the first throttle window. Before the fix that run
took 3002 ms; after it, 205 ms. A regression there means the signal stopped
reaching the limiter, not that Google changed anything.

## Cache semantics

Three symptoms around `memoized()` look like breakage and are not.

**A degradation or integrity event on a call that made no request.** Cache
hits replay the events recorded when the entry was fetched, in their original
order, to the callbacks of the call that hit. That is by design: a cached
degraded payload must be reported as degraded to every caller, or the
`onDegradation` and `onIntegrityEvent` channels stop being observability the
moment a cache sits in front of them. `src/core/cache.ts` records the events on
the entry; `src/core/cache.test.ts` pins the replay across a callback boundary.
Lifecycle hooks are not replayed, because no request happened.

**`cache.size` falling without any call.** Entries expire on `maxAgeMs` through
lru-cache's `ttlAutopurge`, whose timers are unref'd and never hold the process
open. A falling `size` between calls is expiry, not eviction of live data.

**Two callers with different inline callbacks hitting one entry.** Callbacks,
lifecycle hooks, `throttle` and `concurrency` are excluded from the cache key on
purpose, and the key is built from the options after validation and defaulting.
If a change to a feature's options schema starts fragmenting the cache, the
`createKeyBuilder` tests in `src/core/cache.test.ts` are where it shows.
`country` is lowercased in the key because Google serves byte-identical listings
for `gl=us` and `gl=US`; that equivalence was measured live on 2026-09-22 on
prices, install bands and search ranking, and is the only normalization the key
applies beyond sorting properties.

## Workers runtime parity

`pnpm test:workers` builds the package, bundles `workers/probe.ts` with the
conditions Wrangler uses (`workerd`, `worker`, `browser`), and runs every
scenario in `workers/scenarios.ts` twice against the same recorded fixtures: in
Node.js from `src/`, and in workerd from `dist/` at each date in
`COMPATIBILITY_DATES`. A test is named `<scenario> matches Node.js` under the
date that failed. `e2e/workers.e2e.test.ts` runs a subset of the scenarios
against live Google Play from inside workerd.

| Symptom                                                                         | Cause                                                                             | Fix                                                                                                                                                   |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| The whole file fails in `beforeAll` with esbuild `Could not resolve "node:..."` | A Node.js only module reached the published build                                 | `pnpm lint` names the file when it is under `src/`. Otherwise a dependency now resolves its `node` build: pin or replace it                           |
| Only `2022-01-01` fails                                                         | Code uses an API the legacy URL parser or an older runtime lacks                  | Route it through a runtime neutral helper such as `parseUrl` in `src/core/url.ts` and add the API to `no-restricted-properties` in `eslint.config.js` |
| Every date fails for one scenario                                               | Node.js and workerd disagree on a web API the scenario reaches                    | Compare the two `outcome` and `requests` values in the diff, then fix the code, never the scenario                                                    |
| `<scenario> consumes exactly the responses it was served` fails                 | A refreshed fixture or a code change altered how many requests the scenario makes | Update `SERVED` in `workers/parity.workers.test.ts` to the new request sequence                                                                       |
| Only the live file fails while the Node.js e2e file for the same method passes  | A runtime difference that the fixtures do not cover                               | Reproduce it offline by adding a scenario, then fix the code                                                                                          |

Raise `COMPATIBILITY_DATES.current` only to a date the installed workerd
accepts: workerd rejects dates newer than its own build, and Miniflare
`4.20260730.0` accepts up to `2026-08-06`.
