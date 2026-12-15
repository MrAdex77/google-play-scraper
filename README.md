# google-play-scraper

[![npm version](https://img.shields.io/npm/v/@mradex77/google-play-scraper.svg)](https://www.npmjs.com/package/@mradex77/google-play-scraper)
[![npm downloads](https://img.shields.io/npm/dm/@mradex77/google-play-scraper.svg)](https://www.npmjs.com/package/@mradex77/google-play-scraper)
[![CI](https://github.com/MrAdex77/google-play-scraper/actions/workflows/ci.yml/badge.svg)](https://github.com/MrAdex77/google-play-scraper/actions/workflows/ci.yml)
[![Live contract tests](https://github.com/MrAdex77/google-play-scraper/actions/workflows/e2e.yml/badge.svg)](https://github.com/MrAdex77/google-play-scraper/actions/workflows/e2e.yml)
[![coverage](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/MrAdex77/5aa7b737d6fb2adae68cb61693cfa123/raw/google-play-scraper-coverage.json)](https://github.com/MrAdex77/google-play-scraper/actions/workflows/ci.yml)
[![node](https://img.shields.io/node/v/@mradex77/google-play-scraper.svg)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/@mradex77/google-play-scraper.svg)](LICENSE)

**Scrape Google Play app data in Node.js and Cloudflare Workers with a fully typed TypeScript API.** Fetch app details, search results, top charts, developer pages, similar apps, reviews, permissions and data safety reports straight from the Play Store, validated at runtime and returned as typed objects.

This is a TypeScript rewrite of the unmaintained [`google-play-scraper`](https://github.com/facundoolano/google-play-scraper) package. Thanks to [facundoolano](https://github.com/facundoolano) for the years of work on the original: without it this library would not exist. Method names, options and constants match the original, so most migrations are an import swap.

[API reference](https://mradex77.github.io/google-play-scraper/) · [Examples](https://github.com/MrAdex77/google-play-scraper/tree/main/examples) · [Changelog](CHANGELOG.md) · [Migration guide](#migrating-from-google-play-scraper)

If you need a hosted ASO tool rather than a library, [AsoBeast](https://asobeast.com) tracks keyword ranks daily on Google Play and the App Store, watches competitor listings and alerts on changes, audits store listings with keyword ideas, and exposes a REST API and an MCP server. It is open source and self-hostable.

## Highlights

- Typed results. Every method returns a TypeScript type derived from the [zod](https://zod.dev) schema that validates the scraped data at runtime.
- No HTTP dependency. Runs on the native `fetch` of Node.js 22.12 and newer and of [Cloudflare Workers](#cloudflare-workers).
- Survives layout changes. Every Google Play array path sits behind ordered fallback paths, so one moved index does not break a call.
- Checked against live Google Play daily. Contract tests run in CI on a schedule and open a labeled issue when Google changes its layout.
- Typed errors. Branch on `NotFoundError`, `RateLimitError` or `SpecError` instead of parsing message strings.
- Throttling, retries and caching built in. Rate limiting, exponential backoff with `Retry-After` support and an optional memoized client.
- ESM and CommonJS builds with type declarations from a single package.

## Comparison with the original

| Capability           | @mradex77/google-play-scraper      | facundoolano/google-play-scraper           |
| -------------------- | ---------------------------------- | ------------------------------------------ |
| Language             | TypeScript in strict mode          | JavaScript                                 |
| Type definitions     | Generated from zod schemas         | Community typings                          |
| Runtime validation   | zod/mini on every input and output | None                                       |
| Error handling       | Typed error classes                | Plain `Error`                              |
| Module formats       | ESM and CommonJS with `.d.ts`      | ESM only                                   |
| Runtime dependencies | `zod`, `lru-cache`                 | `cheerio`, `got`, `memoizee`, `ramda`, ... |
| Breakage detection   | Daily live contract tests in CI    | None                                       |
| Maintenance          | Active                             | Unmaintained                               |

## Sponsors

Sponsorship funds the maintenance of this library: the daily live contract tests, and the fixes that ship when Google changes the Play Store.

Companies get their logo and a short description here and on the npm page, in front of developers who collect Google Play data at scale. [Become a sponsor](https://github.com/sponsors/MrAdex77).

## Table of contents

- [Installation](#installation)
- [Quick start](#quick-start)
- [CLI](#cli)
- [Common options](#common-options)
- [Shared client](#shared-client)
- [Methods](#methods)
- [Streaming and bulk reads](#streaming-and-bulk-reads)
- [Constants](#constants)
- [Error handling](#error-handling)
- [Throttling and requestOptions](#throttling-and-requestoptions)
- [Cloudflare Workers](#cloudflare-workers)
- [Resilience](#resilience)
- [Monitoring drift](#monitoring-drift)
- [Versioning and API stability](#versioning-and-api-stability)
- [Migrating from google-play-scraper](#migrating-from-google-play-scraper)
- [FAQ](#faq)
- [Related projects](#related-projects)
- [Contributing](#contributing)
- [Disclaimer](#disclaimer)
- [License](#license)

## Installation

```sh
npm install @mradex77/google-play-scraper
```

Requires Node.js 22.12 or newer, or a [Cloudflare Worker](#cloudflare-workers).

## Quick start

The package exposes named exports and an aggregate default export. Use whichever style you prefer.

```typescript
import gplay from '@mradex77/google-play-scraper';

const app = await gplay.app({ appId: 'com.google.android.apps.translate' });
console.log(app.title, app.score);
```

```typescript
import { app, type App } from '@mradex77/google-play-scraper';

const details: App = await app({ appId: 'com.google.android.apps.translate' });
console.log(details.installs);
```

CommonJS works too:

```javascript
const gplay = require('@mradex77/google-play-scraper').default;

gplay.search({ term: 'panda' }).then((results) => {
  console.log(results.length);
});
```

More runnable examples live in [examples/](https://github.com/MrAdex77/google-play-scraper/tree/main/examples).

## CLI

Every method with a JSON-friendly surface is also available from the command line, no install required:

```sh
npx @mradex77/google-play-scraper app com.spotify.music
npx @mradex77/google-play-scraper search "sleep tracker" --num 5 --country de
npx @mradex77/google-play-scraper reviews com.mojang.minecraftpe --sort rating --num 20
npx @mradex77/google-play-scraper reviews com.whatsapp --score 1 --device tablet --num 50
npx @mradex77/google-play-scraper availability com.adex77.WhereAmI --countries us,pl,de
```

| Command                | Positional              | Own flags                                                                        |
| ---------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| `app <appId>`          | app id                  |                                                                                  |
| `apps <appIds>`        | comma-separated app ids | `--concurrency`                                                                  |
| `search <term>`        | search term             | `--num`, `--price`, `--full-detail`                                              |
| `suggest <term>`       | search term             |                                                                                  |
| `list`                 |                         | `--collection`, `--category`, `--age`, `--num`, `--full-detail`                  |
| `developer <devId>`    | developer id            | `--num`, `--full-detail`                                                         |
| `similar <appId>`      | app id                  | `--full-detail`                                                                  |
| `reviews <appId>`      | app id                  | `--num`, `--sort`, `--score`, `--device`, `--page-size`, `--paginate`, `--token` |
| `permissions <appId>`  | app id                  | `--short`                                                                        |
| `data-safety <appId>`  | app id                  |                                                                                  |
| `categories`           |                         |                                                                                  |
| `availability <appId>` | app id                  | `--countries` (comma-separated, required), `--concurrency`                       |

Every command also accepts `--lang <code>`, `--country <code>` and `--throttle <requestsPerSecond>`, plus `--help`/`-h` (global or per command) and the global `--version`.

Results are pretty-printed JSON on stdout, so the output pipes into `jq`:

```sh
npx @mradex77/google-play-scraper app com.spotify.music | jq '{title, score, installs}'
```

Exit codes: `0` success, `1` scrape failure (not found, rate limited, blocked, network), `2` usage error (unknown command or flag, missing argument, invalid option value). A malformed app id (see [App ids](#app-ids)) exits `2` with the usage line and sends no request. `apps` is the exception: it prints the malformed entry as `rejected` and exits `0`, as it does for a missing app. Whitespace around the commas in `apps` is trimmed before validation, so `apps "com.whatsapp, com.spotify.music"` works.

## Common options

Every method accepts a single options object. These options are available on all of them:

| Option             | Type       | Default | Description                                                                                            |
| ------------------ | ---------- | ------- | ------------------------------------------------------------------------------------------------------ |
| `lang`             | `string`   | `'en'`  | Two letter language code used to fetch the page.                                                       |
| `country`          | `string`   | `'us'`  | Two letter country code. Needed for apps available only in some regions.                               |
| `throttle`         | `number`   | none    | Maximum requests per second across a single call.                                                      |
| `requestOptions`   | `object`   | none    | HTTP overrides. See [Throttling and requestOptions](#throttling-and-requestoptions).                   |
| `onDegradation`    | `function` | none    | Called when a call degrades gracefully. See [Monitoring drift](#monitoring-drift).                     |
| `onIntegrityEvent` | `function` | none    | Called when routing, parsing or pagination needs attention. See [Monitoring drift](#monitoring-drift). |

## Shared client

Each top-level function builds its own HTTP client, so a `throttle` passed to one call only limits the requests made inside that call, such as the pagination pages of one `search()`. Ten parallel `app()` calls with `throttle: 1` each get their own limiter and still reach Google Play at the same time.

`createClient` shares one rate limiter, one set of request options and one pair of `lang`/`country` defaults across every method of the client:

```typescript
import { createClient } from '@mradex77/google-play-scraper';

const client = createClient({ country: 'pl', lang: 'pl', throttle: 5 });

const ids = ['com.foo', 'com.bar', 'com.baz'];
const details = await Promise.all(ids.map((appId) => client.app({ appId })));
```

That batch never exceeds five requests per second in total, including the `fullDetail` app lookups made by `search`, `list`, `developer` and `similar`.

Precedence rules:

1. A client-level `throttle` is one shared limiter for every call, including pagination pages and `fullDetail` lookups.
2. A per-call `throttle` on a client method is superseded by the client limiter. Without a client `throttle`, it creates a call-scoped limiter, as on the top-level functions.
3. `requestOptions` merge shallowly, with per-call keys winning: `{ ...client, ...call }`.
4. Per-call `lang` and `country` win over the client defaults; the built-in `en`/`us` defaults apply last.
5. A client-level `onDegradation` or `onIntegrityEvent` applies to every call, including the lookups the client makes for you. A per-call callback replaces it for that call; callbacks do not chain.

Every method from the [reference below](#methods) is available on the client, alongside the exported constants. Two clients never share a limiter. [`memoized`](#memoized) accepts the same options and adds an LRU cache on top.

## Methods

- [app](#app): full detail of a single application
- [apps](#apps): full detail of many applications in one call
- [availability](#availability): the countries an app is sold in
- [search](#search): apps matching a search term
- [suggest](#suggest): search term autocompletions
- [list](#list): a ranked collection of apps
- [developer](#developer): other apps by the same developer
- [similar](#similar): apps related to a given app
- [reviews](#reviews): user reviews for an app
- [permissions](#permissions): permissions an app requests
- [dataSafety](#datasafety): the data safety section of an app
- [categories](#categories): the Google Play category taxonomy
- [memoized](#memoized): a shared client that caches equivalent calls

### App ids

Every `appId` is validated before any request, on every method, iterator, client and CLI command. It must be an Android package name: at least two dot-separated segments, each starting with a letter and containing only letters, digits and underscores, at most 255 characters in total. Case is significant (`com.adex77.WhereAmI` and `com.adex77.whereami` are different ids on Google Play), so ids are never lowercased. Leading or trailing whitespace is rejected rather than trimmed, so the id you pass is the id that is requested and echoed back. The rule follows the [Android application ID rules](https://developer.android.com/build/configure-app-module).

A malformed id throws `ValidationError` without reaching Google Play. The one exception is [`apps`](#apps), which reports that entry as `rejected` with a `ValidationError`, the same way it reports a missing app, and sends no request for it. An empty string in `appIds` still fails validation of the whole call.

```typescript
import { app, ValidationError } from '@mradex77/google-play-scraper';

try {
  await app({ appId: 'com.whatsapp ' });
} catch (error) {
  if (error instanceof ValidationError) {
    console.error(error.message);
  }
}
```

### Return types

`list`, `search`, `developer` and `similar` return their item type, or `App[]` when `fullDetail` is `true`. `permissions` returns `AppPermission[]`, or `string[]` when `short` is `true`. TypeScript follows the flag on every entry point (the named exports, the default export, `createClient()` and `memoized()`): pass the literal `true` and the result is typed `App[]` (or `string[]`), leave the flag out or pass `false` and it is the item type, so no cast is needed. A flag held in a `boolean` variable gives the union of both types, because the shape then depends on its value at runtime. The same happens to an options object stored in a variable before the call, since TypeScript widens its `true` to `boolean`; write the object inline or declare it `as const` to keep the narrow type.

```typescript
import { list, permissions } from '@mradex77/google-play-scraper';

const detailed = await list({ num: 5, fullDetail: true });
const firstDescription = detailed[0]?.description;

const names = await permissions({ appId: 'com.whatsapp', short: true });
const upper = names.map((name) => name.toUpperCase());
```

### app

Retrieves the full detail of an application.

| Option  | Type     | Default  | Description                                                             |
| ------- | -------- | -------- | ----------------------------------------------------------------------- |
| `appId` | `string` | required | The Google Play id (the `?id=` url parameter), see [App ids](#app-ids). |

```typescript
import { app } from '@mradex77/google-play-scraper';

const details = await app({ appId: 'com.google.android.apps.translate' });
```

Returns an `App` with 59 fields. Trimmed:

```javascript
{
  title: 'Google Translate',
  description: 'Translate between up to 133 languages...',
  descriptionHTML: 'Translate between up to 133 languages...<br>...',
  summary: 'Instantly translate text, speech and images in over 100 languages',
  summaryHTML: 'Instantly translate text, speech and images in over 100 languages',
  installs: '1,000,000,000+',
  minInstalls: 1000000000,
  score: 4.48,
  scoreText: '4.5',
  ratings: 8765432,
  reviews: 5678901,
  histogram: { '1': 123456, '2': 45678, '3': 90123, '4': 234567, '5': 4567890 },
  price: 0,
  free: true,
  currency: 'USD',
  priceText: 'Free',
  available: true,
  offersIAP: false,
  androidVersion: '8.0',
  androidVersionText: '8.0 and up',
  developer: 'Google LLC',
  developerId: '5700313618786177705',
  developerEmail: 'apps-help@google.com',
  developerWebsite: 'http://support.google.com/translate',
  genre: 'Tools',
  genreId: 'TOOLS',
  categories: [{ name: 'Tools', id: 'TOOLS' }],
  icon: 'https://play-lh.googleusercontent.com/...',
  screenshots: ['https://play-lh.googleusercontent.com/...'],
  contentRating: 'Everyone',
  adSupported: false,
  updated: 1719878400000,
  version: 'Varies with device',
  recentChanges: 'Bug fixes and improvements.\nNew offline languages',
  recentChangesHTML: 'Bug fixes and improvements.<br>New offline languages',
  comments: [],
  appId: 'com.google.android.apps.translate',
  url: 'https://play.google.com/store/apps/details?id=com.google.android.apps.translate'
}
```

`description`, `summary` and `recentChanges` are plain text: tags are removed, the entities Google uses (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&nbsp;` and numeric references) are decoded and each `<br>` becomes a newline. Escape these fields like any other text before inserting them into HTML.

Each of them has a markup twin read from the same Google cell: `descriptionHTML`, `summaryHTML` and `recentChangesHTML` keep the tags and entities as Google serves them (control characters removed), and a twin is present exactly when its plain text field is. The markup is written by the app developer and filtered by Google, so pass it through your own HTML sanitizer before inserting it into a page.

A listing that has not been released yet carries no offer. For those apps `preregister` is `true`, and `price`, `free` and `priceText` fall back to `0`, `false` and `'Free'` without describing a real offer. Rating, install and release fields are absent too. Read `preregister` before trusting any price field:

```ts
const details = await app({ appId: 'com.ironhidegames.android.kingdomrush6.genesis' });

if (details.preregister) {
  console.log(`${details.title} has no price yet`);
}
```

A `search()` row for an unreleased app is returned with `price: 0` and `free: false` in the same way, so a `price: 'free'` filter will not match it.

### apps

Fetches the full detail of many apps in one call, with a concurrency limit and per-id failure capture. One missing app never rejects the whole batch, and results stay aligned with the input order. Only library failures are captured: a [cancelled](#cancellation) call rejects with your abort reason, and a throwing callback rejects with its own error.

| Option        | Type       | Default  | Description                                                                        |
| ------------- | ---------- | -------- | ---------------------------------------------------------------------------------- |
| `appIds`      | `string[]` | required | Between `1` and `250` Google Play ids, see [App ids](#app-ids) for malformed ones. |
| `concurrency` | `number`   | `5`      | Maximum number of app lookups in flight at once, from `1` to `20`.                 |

```typescript
import { apps } from '@mradex77/google-play-scraper';

const result = await apps({
  appIds: ['com.whatsapp', 'com.spotify.music', 'com.gone.app'],
  concurrency: 5,
});
```

Each entry is a discriminated union keyed on `status`; narrow on it to read the parsed `App` or the typed error:

```typescript
for (const entry of result) {
  if (entry.status === 'fulfilled') {
    console.log(entry.appId, entry.app.title);
  } else {
    console.error(entry.appId, entry.error.name);
  }
}
```

```typescript
type AppsEntry =
  | { appId: string; status: 'fulfilled'; app: App }
  | { appId: string; status: 'rejected'; error: GooglePlayError };
```

`apps` does not deduplicate `appIds`: a list with the same id twice fetches it twice. Use a [`memoized`](#memoized) client to serve repeated ids from cache.

`concurrency` and a client [`throttle`](#throttling-and-requestoptions) are independent limits: `concurrency` bounds the lookups in flight, `throttle` bounds how many requests start per second. With `createClient({ throttle: 2 }).apps({ appIds, concurrency: 5 })`, up to five lookups can be in flight while at most two requests start per second.

### availability

Answers "in which countries is this app sold?" by probing the Google Play details page once per country. Google Play serves a listing with `200` even in a storefront that does not sell the app, so a probe reads the same flag as `app().available` from the listing's details block. It skips the fields it does not need, so a probe costs less than an `app` lookup.

| Option        | Type       | Default  | Description                                                      |
| ------------- | ---------- | -------- | ---------------------------------------------------------------- |
| `appId`       | `string`   | required | The Google Play id to probe, see [App ids](#app-ids).            |
| `countries`   | `string[]` | required | Between `1` and `50` ISO 3166-1 alpha-2 codes, case insensitive. |
| `lang`        | `string`   | `'en'`   | The `hl` language of each probe.                                 |
| `concurrency` | `number`   | `5`      | Maximum number of probes in flight at once, from `1` to `20`.    |

```typescript
import { availability } from '@mradex77/google-play-scraper';

const result = await availability({
  appId: 'com.adex77.WhereAmI',
  countries: ['us', 'pl', 'de', 'jp'],
});
```

```javascript
{
  appId: 'com.adex77.WhereAmI',
  countries: {
    us: { status: 'available' },
    pl: { status: 'available' },
    de: { status: 'available' },
    jp: { status: 'unavailable' },
  },
}
```

Each country resolves to one of three statuses:

- `available`: the probe returned `200` and the listing is sold in that storefront. A preregistration listing counts as sold.
- `unavailable`: the probe returned `404`, or the listing it returned is not sold in that storefront.
- `error`: the probe could not tell. A block (consent wall or captcha), a rate limit, any other HTTP failure, a network error, or a page whose listing data is missing or laid out differently than expected, with the original `message` preserved.

A [cancelled](#cancellation) call rejects with your abort reason instead of reporting countries as `error`. `error` is never collapsed into `unavailable`: a blocked or rate-limited probe means "could not determine", which must not read as "not sold" in data used for release decisions. Country codes are returned lowercased, duplicates (ignoring case) are rejected, and a single call probes at most `50` countries.

Google Play geoblocking depends on the caller's IP as much as on the `gl` parameter, so pair `availability` with [`createCountryFetch`](#routing-by-country). Each probe carries `gl=<country>`, so a per-country route sends the `us` probe through a US proxy and the `de` probe through a German one.

### search

Retrieves apps that match a search term.

| Option       | Type                        | Default  | Description                                                                  |
| ------------ | --------------------------- | -------- | ---------------------------------------------------------------------------- |
| `term`       | `string`                    | required | The search query.                                                            |
| `num`        | `number`                    | `20`     | Number of results, up to `250`. Best-effort above the first page, see below. |
| `price`      | `'all' \| 'free' \| 'paid'` | `'all'`  | Filter results by price.                                                     |
| `fullDetail` | `boolean`                   | `false`  | When `true`, fetch and return the full `App` for each result.                |

```typescript
import { search } from '@mradex77/google-play-scraper';

const results = await search({ term: 'panda', num: 5 });
```

Returns `SearchResult[]`, or `App[]` when `fullDetail` is `true` (see [Return types](#return-types)). Trimmed:

```javascript
[
  {
    title: 'Panda VPN',
    appId: 'com.example.pandavpn',
    url: 'https://play.google.com/store/apps/details?id=com.example.pandavpn',
    icon: 'https://play-lh.googleusercontent.com/...',
    developer: 'Panda Labs',
    currency: 'USD',
    price: 0,
    free: true,
    summary: 'Fast and secure VPN for every network.\n\nOne tap to connect...',
    summaryHTML: 'Fast and secure VPN for every network.<br><br>One tap to connect...',
    summarySource: 'description',
    description: 'Fast and secure VPN for every network.\n\nOne tap to connect...',
    descriptionHTML: 'Fast and secure VPN for every network.<br><br>One tap to connect...',
    scoreText: '4.3',
    score: 4.3,
  },
];
```

First page results have no `developerId`, except the exact match entry that Google shows first for a term naming an app. Results from a continuation page carry the id of the developer link Google serves with them, and keep `developerId` undefined when that link is missing, see [Migrating from google-play-scraper](#migrating-from-google-play-scraper).

#### Item summary and description

A `search`, `list`, `developer` or `similar` item can come from three places, and Google puts a different text in the `summary` cell of each. `summarySource` says which one you got:

| Item                                                             | `summary` holds                               | `summarySource`      | `description` / `descriptionHTML`        |
| ---------------------------------------------------------------- | --------------------------------------------- | -------------------- | ---------------------------------------- |
| First page row (every method)                                    | the app description, often thousands of chars | `'description'`      | the same text as `summary`/`summaryHTML` |
| Exact match entry that `search` shows first for an app name      | the short description (the 80 character line) | `'shortDescription'` | the app description, as `app()` reads it |
| Continuation item (`search`, `developer`, `similar` past page 1) | the short description                         | `'shortDescription'` | undefined, Google serves none            |

Read `description` for the long text and read `summary` only when `summarySource` is `'shortDescription'`. `summarySource` is present exactly when `summary` is. All of these fields are plain text: the library strips the tags, decodes the entities and turns each `<br>` into a newline. `summaryHTML` and `descriptionHTML` carry the same cells with their markup, for callers that render HTML (sanitize them first, as for [app](#app)).

On items whose `summarySource` is `'description'`, `summary` and `summaryHTML` are deprecated: they keep the original library's behavior until the next major release, which removes them from those items (see [Deprecations](#deprecations)). An item never carries the short description of a first page row: when you need it for every app, pass `fullDetail: true` and read `App.summary`.

Google Play serves a first result page of roughly 20 to 30 apps (50 for single character terms), and fewer for narrow terms. For a minority of queries it also serves a continuation token (verified October 2026: single character terms and digits, and some app names such as `minecraft` or `reddit`), and `search()` and `searchIterator()` follow it until Google ends the results, measured at no more than 250 in total. Continuation results are looser matches than the first page and carry `currency` only for paid apps. For every other term the first page is all Google serves, so a `num` above it is best-effort: the returned array may be shorter than requested, never longer, and never repeats an app.

### suggest

Given a partial term, returns up to five search completions.

| Option | Type     | Default  | Description               |
| ------ | -------- | -------- | ------------------------- |
| `term` | `string` | required | The partial search query. |

```typescript
import { suggest } from '@mradex77/google-play-scraper';

const suggestions = await suggest({ term: 'pand' });
```

Returns `string[]`:

```javascript
['panda', 'pandora', 'panda vpn', 'panda pop', 'pandora music'];
```

### list

Retrieves a ranked collection of apps, optionally scoped to a category and an age bracket.

| Option       | Type         | Default                | Description                                              |
| ------------ | ------------ | ---------------------- | -------------------------------------------------------- |
| `collection` | `Collection` | `collection.TOP_FREE`  | One of `TOP_FREE`, `TOP_PAID`, `GROSSING`.               |
| `category`   | `Category`   | `category.APPLICATION` | Any [category](#constants) constant.                     |
| `age`        | `Age`        | none                   | One of `age.FIVE_UNDER`, `age.SIX_EIGHT`, `age.NINE_UP`. |
| `num`        | `number`     | `500`                  | Number of results.                                       |
| `fullDetail` | `boolean`    | `false`                | When `true`, return the full `App` for each result.      |

```typescript
import { list, collection, category } from '@mradex77/google-play-scraper';

const items = await list({
  collection: collection.TOP_FREE,
  category: category.GAME,
  num: 5,
});
```

Returns `ListItem[]`, or `App[]` when `fullDetail` is `true` (see [Return types](#return-types)), each item shaped like a [search](#search) result.

Google Play serves at most roughly 200 list items per request (verified July 2026), so a `num` above that ceiling, including the default `500`, returns fewer items than requested.

### developer

Returns other apps published by the same developer. The `devId` is either the numeric developer id or the developer name, exactly as it appears on Google Play.

| Option       | Type      | Default  | Description                                         |
| ------------ | --------- | -------- | --------------------------------------------------- |
| `devId`      | `string`  | required | Numeric developer id or developer name.             |
| `num`        | `number`  | `60`     | Number of results.                                  |
| `fullDetail` | `boolean` | `false`  | When `true`, return the full `App` for each result. |

```typescript
import { developer } from '@mradex77/google-play-scraper';

const apps = await developer({ devId: '5700313618786177705' });
```

Returns `DeveloperApp[]`, or `App[]` when `fullDetail` is `true` (see [Return types](#return-types)), each item shaped like a [search](#search) result. Items past the first page carry `developerId` when Google serves a developer link with them (it stays undefined otherwise), and items on the first page have none, as in the original. For a developer Google links by number it is the numeric id, even when `devId` was the name (`Google LLC` items carry `5700313618786177705`). Pass `fullDetail: true` to get it for every item.

The `developerId` that [app](#app) returns (and the one a [search](#search) exact match or a continuation item of `search`, `developer` or `similar` carries) is already in this form, so it can be passed straight back: a numeric id for developers Google links by number, otherwise the plain developer name such as `WhatsApp LLC`, `H&M` or `Moon+`. It is the decoded name, never the form encoded query value (`WhatsApp+LLC`, `H%26M`) that the Google Play link holds; the library encodes it again when it builds the request.

```typescript
import { app, developer } from '@mradex77/google-play-scraper';

const whatsapp = await app({ appId: 'com.whatsapp' });
const catalogue = await developer({ devId: whatsapp.developerId });
```

### similar

Returns apps related to a given app.

| Option       | Type      | Default  | Description                                                       |
| ------------ | --------- | -------- | ----------------------------------------------------------------- |
| `appId`      | `string`  | required | The Google Play id of the reference app, see [App ids](#app-ids). |
| `fullDetail` | `boolean` | `false`  | When `true`, return the full `App` for each result.               |

```typescript
import { similar } from '@mradex77/google-play-scraper';

const apps = await similar({ appId: 'com.google.android.apps.translate' });
```

Returns `SimilarApp[]`, or `App[]` when `fullDetail` is `true` (see [Return types](#return-types)), each item shaped like a [search](#search) result. Items past the first page carry `developerId` when Google serves a developer link with them (it stays undefined otherwise), and items on the first page have none, as in the original. Pass `fullDetail: true` to get it for every item.

### reviews

Retrieves reviews for an app. Reviews always come back inside a `{ data, nextPaginationToken }` envelope so paging is uniform.

| Option                | Type       | Default       | Description                                                                                                      |
| --------------------- | ---------- | ------------- | ---------------------------------------------------------------------------------------------------------------- |
| `appId`               | `string`   | required      | The Google Play id of the app, see [App ids](#app-ids).                                                          |
| `sort`                | `Sort`     | `sort.NEWEST` | One of `sort.NEWEST`, `sort.RATING`, `sort.HELPFULNESS`.                                                         |
| `num`                 | `number`   | `150`         | Number of reviews to fetch.                                                                                      |
| `paginate`            | `boolean`  | `false`       | When `true`, fetch a single page and return its token.                                                           |
| `nextPaginationToken` | `string`   | none          | Continue from a token returned by a previous call. A token outside the base64 alphabet throws `ValidationError`. |
| `score`               | `1` to `5` | none          | Server-side star filter. Only reviews with this score are served.                                                |
| `device`              | `Device`   | none          | Server-side device filter: `device.MOBILE`, `device.TABLET`, `device.WATCH`, `device.CHROMEBOOK`, `device.TV`.   |
| `pageSize`            | `number`   | see below     | Maximum reviews per RPC call, `1` to `4500`.                                                                     |

```typescript
import { reviews, sort } from '@mradex77/google-play-scraper';

const first = await reviews({
  appId: 'com.google.android.apps.translate',
  sort: sort.NEWEST,
  paginate: true,
});

if (first.nextPaginationToken) {
  const next = await reviews({
    appId: 'com.google.android.apps.translate',
    sort: sort.NEWEST,
    paginate: true,
    nextPaginationToken: first.nextPaginationToken,
  });
}
```

Without `paginate`, `reviews` keeps requesting until it holds `num` reviews and always returns `nextPaginationToken: null`. Only a `paginate: true` call hands back a token to continue from.

Filters are applied by Google Play, so a filtered call downloads only the reviews it returns. Both filters can be combined and both are kept on every continuation request:

```typescript
import { device, reviews } from '@mradex77/google-play-scraper';

const angryTabletUsers = await reviews({
  appId: 'com.whatsapp',
  score: 1,
  device: device.TABLET,
  num: 50,
});
```

The device filter selects the form factor the review was written on. `device.WATCH` reaches Wear OS reviews, which can be a large share of a watch face or fitness listing; Google also files some reviews from 2011 to 2013, before Wear OS existed, under that value. Apps built for a single form factor, such as an Android TV launcher, return the same set for every device value, and reviews from a form factor without a `device` value appear only in the unfiltered stream, so the device sets do not add up to the unfiltered total.

When the library knows how many reviews you want, it asks Google for exactly that many, up to 4500 per request: `num: 10` costs one request of ten reviews and `num: 5000` costs two requests. A manual `paginate: true` page or an open-ended `reviewsIterator` requests 150 per page. `pageSize` overrides either default. Google serves an empty payload above `4500`, so larger values are rejected as a `ValidationError`.

`reviews` with `num` and `reviewsAll` with `maxReviews` carry a request budget of twice the ideal request count. If Google keeps serving tokens without filling pages, the call returns what it collected and emits `request-budget-exhausted` through `onIntegrityEvent` with context `reviews`. A walk of full pages never exhausts the budget.

A pagination token is a position cursor: it encodes where the previous page ended, not the filters or page size that produced it, so pass the same `score`, `device` and `pageSize` on every page of one walk. Replaying a token under a different `sort` restarts from the first page of that sort.

Returns `ReviewsResult`. Trimmed:

```javascript
{
  data: [
    {
      id: 'gp:AOqpTOH...',
      userName: 'Ada Lovelace',
      userImage: 'https://play-lh.googleusercontent.com/...',
      date: '2026-06-30T12:00:00.000Z',
      score: 5,
      scoreText: '5',
      url: 'https://play.google.com/store/apps/details?id=com.google.android.apps.translate&reviewId=gp%3AAOqpTOH...',
      title: null,
      text: 'Works offline and the camera translation is great.',
      thumbsUp: 42,
      version: '8.9.0',
      criterias: []
    }
  ],
  nextPaginationToken: 'CqYBCqMB...'
}
```

`score` is the star rating from `1` to `5`. A few legacy reviews from the early years of Google Play carry no star rating and come back with `score: 0`, matching the original `google-play-scraper`. The `score` filter never serves them.

`scoreText` is the same score as a string (`'0'` for those legacy reviews). `url` is the review's link on Google Play, built from the requested `appId` and the review `id`; the id is percent encoded (the original inserts it as is), so read it back with `new URL(review.url).searchParams.get('reviewId')` instead of comparing strings.

### permissions

Returns the permissions an app requests, one entry per permission group that lists it.

| Option  | Type      | Default  | Description                                                                         |
| ------- | --------- | -------- | ----------------------------------------------------------------------------------- |
| `appId` | `string`  | required | The Google Play id of the app, see [App ids](#app-ids).                             |
| `short` | `boolean` | `false`  | When `true`, return a flat `string[]` of common permission names, each listed once. |

```typescript
import { permissions } from '@mradex77/google-play-scraper';

const detailed = await permissions({ appId: 'com.google.android.apps.translate' });
const names = await permissions({ appId: 'com.google.android.apps.translate', short: true });
```

Returns `AppPermission[]`, or `string[]` when `short` is `true` (see [Return types](#return-types)):

```javascript
[
  { permission: 'read the contents of your USB storage', type: 0, group: 'Photos/Media/Files' },
  { permission: 'read the contents of your USB storage', type: 0, group: 'Storage' },
  { permission: 'take pictures and videos', type: 0, group: 'Camera' },
  { permission: 'view network connections', type: 1, group: 'Other' },
];
```

The `type` is `permission.COMMON` (`0`) or `permission.OTHER` (`1`).

The `group` is the name of the permission group Google Play files the permission under, in the language of the requested `lang`, or an empty string when Google Play omits the name. A few legacy permissions belong to two groups (the USB storage permissions sit under both `Photos/Media/Files` and `Storage`), so the detailed list repeats such a permission once per group. To list each permission once, drop the group:

```typescript
const unique = [...new Set(detailed.map((entry) => entry.permission))];
```

The `short` list already does this for the common permissions, in the order Google Play serves them.

### dataSafety

Returns the data safety section of an app.

| Option  | Type     | Default  | Description                                             |
| ------- | -------- | -------- | ------------------------------------------------------- |
| `appId` | `string` | required | The Google Play id of the app, see [App ids](#app-ids). |

```typescript
import { dataSafety } from '@mradex77/google-play-scraper';

const safety = await dataSafety({ appId: 'com.google.android.apps.translate' });
```

`lang` localizes the labels and `country` selects the storefront. Most reports are identical across countries, but a storefront can add regional entries (the Indian storefront adds a "UPI payments verified" security practice to payment apps). An app that Google Play withholds from a country has no report there and resolves with the empty report described under [Failure behavior](#failure-behavior). An app that does not exist resolves the same way in every language.

Returns `DataSafety`. Trimmed:

```javascript
{
  sharedData: [
    { data: 'Approximate location', optional: false, purpose: 'App functionality', type: 'Location' }
  ],
  collectedData: [
    { data: 'Email address', optional: false, purpose: 'Account management', type: 'Personal info' }
  ],
  securityPractices: [
    {
      practice: 'Data is encrypted in transit',
      description: 'Your data is transferred over a secure connection',
      descriptionHTML: 'Your data is transferred over a secure connection'
    }
  ],
  privacyPolicyUrl: 'https://policies.google.com/privacy'
}
```

Every string in the report except `descriptionHTML` is plain text. Google ends some practice descriptions with a link to the Play Families Policy or to the App Defense Alliance security standard; the library removes the tag and keeps its text, so the description reads `...against a global security standard. See details`. `descriptionHTML` keeps the description as Google serves it, link included.

### categories

Returns the Google Play category taxonomy as a list of category ids.

| Option           | Type     | Default | Description                            |
| ---------------- | -------- | ------- | -------------------------------------- |
| `throttle`       | `number` | none    | See [common options](#common-options). |
| `requestOptions` | `object` | none    | See [common options](#common-options). |

```typescript
import { categories } from '@mradex77/google-play-scraper';

const ids = await categories();
```

Returns `string[]`:

```javascript
[
  'APPLICATION',
  'ANDROID_WEAR',
  'ART_AND_DESIGN',
  'AUTO_AND_VEHICLES',
  'GAME',
  'GAME_ACTION',
  'FAMILY',
];
```

### memoized

Returns a [shared client](#shared-client) whose promise-returning methods share an in-memory LRU cache, so equivalent calls made within the TTL resolve from cache. It accepts every `createClient` option plus the two cache bounds:

| Option             | Type       | Default  | Description                                                                                                                                  |
| ------------------ | ---------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `lang`             | `string`   | `'en'`   | Language default applied to every call that does not set its own.                                                                            |
| `country`          | `string`   | `'us'`   | Country default applied to every call that does not set its own.                                                                             |
| `throttle`         | `number`   | none     | One shared limiter for every request the client makes, cache misses included.                                                                |
| `requestOptions`   | `object`   | none     | Client-level HTTP overrides, merged under per-call ones. See [requestOptions](#throttling-and-requestoptions).                               |
| `onDegradation`    | `function` | none     | Client-level degradation callback. See [Monitoring drift](#monitoring-drift).                                                                |
| `onIntegrityEvent` | `function` | none     | Client-level integrity callback. See [Monitoring drift](#monitoring-drift).                                                                  |
| `maxAgeMs`         | `number`   | `300000` | Time to live per cache entry, in milliseconds, counted from the moment the filling request completes. A positive integer up to `2147483647`. |
| `max`              | `number`   | `1000`   | Maximum number of cached entries. A positive integer up to `1000000`.                                                                        |

`max` counts entries, not bytes. A `list`, `search`, `developer` or `similar` result keeps the description of every first page row four times (`summary`, `summaryHTML`, `description` and `descriptionHTML`), so one entry for 100 items holds roughly 1 MB of text. Size `max` for the result shapes you cache.

```typescript
import { memoized } from '@mradex77/google-play-scraper';

const client = memoized({ country: 'pl', lang: 'pl', throttle: 5, maxAgeMs: 60000, max: 500 });

await client.app({ appId: 'com.google.android.apps.translate' });
await client.app({ appId: 'com.google.android.apps.translate' });
```

Invalid options throw `ValidationError` before any cache or HTTP state exists.

Entries are keyed by the options after validation and defaulting, so `{}` and `{ lang: 'en', country: 'us' }`, `country: 'US'` and `country: 'us'`, and the same options in any property order share one entry. `lang`, `country`, every feature option, and the `headers`, `timeoutMs`, `retries`, `fetchImpl` and `signal` fields of `requestOptions` separate entries. `fetchImpl` and `signal` are compared by identity: callers that share a signal share an entry and its cancellation, callers with distinct signals use separate entries, and a fresh signal on every call never hits, so prefer `timeoutMs` for per-call deadlines. `throttle`, `concurrency` and every callback are ignored by the key, so inline callbacks are fine.

The cached methods are `app`, `availability`, `search`, `suggest`, `list`, `categories`, `developer`, `similar`, `reviews`, `permissions` and `dataSafety`. Concurrent equivalent calls share one in-flight request, a hit resolves to the same object the filling call returned (treat it as read-only), and a rejected call is never cached. `apps` and the `fullDetail` lookups of `search`, `list`, `developer` and `similar` are served from the `app` entries they warm. The iterators, `reviewsAll` and `apps` are not cached themselves; they share the client's defaults, limiter and request options.

Cache hits replay their events. Degradation and integrity events recorded while an entry was fetched are delivered again, in order, to the callbacks of every call that hits it; lifecycle hooks are not, because a hit performs no request. A replayed callback that throws rejects only its own call. Events recorded before a shared request fails still reach every caller that shared it. Events from the app lookups a `fullDetail` call or an `apps` batch makes belong to that outer call: they reach its callbacks, and a cached `fullDetail` result replays them with its entry.

The client exposes cache controls without global state:

```typescript
client.cache.size;
client.cache.invalidate('app', { appId: 'com.google.android.apps.translate' });
client.cache.clear();
```

`invalidate` takes a method name and the options you would pass to it, applies the client defaults and validation (throwing `ValidationError` for options the method would reject), drops the matching entry and returns whether one existed. `size` counts live entries.

## Streaming and bulk reads

`reviews()`, `search()` and `developer()` collect a fixed `num` of items before they resolve. To walk results lazily and stop when you have seen enough, use the async iterators. They fetch nothing until the first `for await` and stop fetching the moment the consumer `break`s, so "first ten reviews then stop" costs one page request. Open-ended streams request 150 reviews per page unless you pass `pageSize`, and `score` and `device` filters are honoured on every page.

The iterators are available as standalone functions and as methods on [`createClient`](#shared-client), where they share the client's limiter and defaults.

### reviewsIterator

Streams reviews one at a time across pages.

```typescript
import { reviewsIterator } from '@mradex77/google-play-scraper';

for await (const review of reviewsIterator({ appId: 'com.whatsapp' })) {
  if (review.score < 3) {
    break;
  }
  console.log(review.userName, review.score);
}
```

Pass `nextPaginationToken` to resume a stream where a previous run left off. The token comes from a prior `reviews({ paginate: true })` call or from persisted state:

```typescript
const page = await reviews({ appId: 'com.whatsapp', paginate: true });

const resumed = reviewsIterator({
  appId: 'com.whatsapp',
  nextPaginationToken: page.nextPaginationToken ?? undefined,
});
```

### reviewsAll

Drains `reviewsIterator` into an array. Popular apps hold millions of reviews, so pass `maxReviews` to cap the read. Requests are sized to the remaining count, up to 4500 per request, so `maxReviews: 2000` costs one request. A capped read carries the same request budget as `reviews` and reports `request-budget-exhausted` when it runs out. Combine it with a client `throttle` to stay within Google Play's rate limits.

```typescript
import { createClient } from '@mradex77/google-play-scraper';

const client = createClient({ throttle: 5 });
const recent = await client.reviewsAll({ appId: 'com.whatsapp', maxReviews: 2000 });
```

Without `maxReviews`, `reviewsAll` walks the entire review history.

### searchIterator and developerIterator

```typescript
import { searchIterator, developerIterator } from '@mradex77/google-play-scraper';

for await (const result of searchIterator({ term: 'geography quiz' })) {
  console.log(result.appId);
}

for await (const item of developerIterator({ devId: 'Google LLC' })) {
  console.log(item.title);
}
```

### Non-goals

- There is no `listIterator`. `list()` sends a single batchexecute RPC that returns up to `num` items in one response, with no server-side pagination token to iterate.
- Iterators do not accept `fullDetail` or `num`. Streaming consumers call `client.app()` per item when they need full details and control the end by breaking. Use `reviewsAll({ maxReviews })` for the bounded case.

## Constants

The library exports the same constant sets as the original, frozen and typed.

| Constant     | Values                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `category`   | All app and game categories plus the `FAMILY` set (e.g. `APPLICATION`, `TOOLS`, `GAME`, `GAME_PUZZLE`, `FAMILY`).                          |
| `collection` | `TOP_FREE`, `TOP_PAID`, `GROSSING`.                                                                                                        |
| `sort`       | `NEWEST` (`2`), `RATING` (`3`), `HELPFULNESS` (`1`).                                                                                       |
| `device`     | `MOBILE` (`'mobile'`), `TABLET` (`'tablet'`), `WATCH` (`'watch'`), `CHROMEBOOK` (`'chromebook'`), `TV` (`'tv'`), the review device filter. |
| `age`        | `FIVE_UNDER` (`'AGE_RANGE1'`), `SIX_EIGHT` (`'AGE_RANGE2'`), `NINE_UP` (`'AGE_RANGE3'`).                                                   |
| `permission` | `COMMON` (`0`), `OTHER` (`1`).                                                                                                             |

```typescript
import { category, collection, sort, age, permission } from '@mradex77/google-play-scraper';
```

## Error handling

Every failure the library raises is a typed subclass of `GooglePlayError`, so you can branch on the cause instead of parsing message strings. Two rejections come from your own code instead: a [cancelled](#cancellation) call rejects with the reason you passed to `abort()`, and an `onDegradation` or `onIntegrityEvent` callback that throws surfaces its own error.

| Error             | Extends           | Thrown when                                                                                 |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------- |
| `GooglePlayError` | `Error`           | Base class for every error the library throws.                                              |
| `ValidationError` | `GooglePlayError` | The options you passed fail their zod schema, including a malformed `appId`.                |
| `HttpError`       | `GooglePlayError` | A request fails with an unsuccessful status or a network error. Carries `status` and `url`. |
| `NotFoundError`   | `HttpError`       | Google Play responds `404`, e.g. a well-formed `appId` that no listing uses.                |
| `RateLimitError`  | `HttpError`       | Google Play responds `429` after retries are exhausted.                                     |
| `BlockedError`    | `GooglePlayError` | A consent wall redirect, or a captcha challenge redirect that retries cannot clear.         |
| `ParseError`      | `GooglePlayError` | A batchexecute response cannot be parsed.                                                   |
| `SpecError`       | `ParseError`      | Extraction fails; lists every failing field and the paths that were tried.                  |

```typescript
import { app, NotFoundError, SpecError } from '@mradex77/google-play-scraper';

try {
  const details = await app({ appId: 'com.does.not.exist' });
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error('No such app');
  } else if (error instanceof SpecError) {
    console.error('Google Play changed its layout:', error.failures);
  } else {
    throw error;
  }
}
```

### Failure behavior

A malformed `appId` never reaches Google Play: it throws `ValidationError` on every method, except that `apps` reports it as a rejected entry (see [App ids](#app-ids)). An unknown but well-formed `appId` or `devId` does not fail the same way everywhere, because Google Play itself does not: HTML details surfaces respond `404`, while report surfaces serve an empty payload. Both behaviors are pinned by the live test suite.

| Behavior for a missing app        | Methods                                                                                                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Throws `NotFoundError`            | `app`, `apps` (per entry, as a `rejected` `AppsEntry` carrying the error), `similar`, `developer`                                                              |
| Resolves with a typed empty value | `search` and `suggest` (`[]`), `reviews` (`{ data: [], nextPaginationToken: null }`), `permissions` (`[]`), `dataSafety` (empty arrays, no `privacyPolicyUrl`) |
| Maps the throw to a status        | `availability` reports `unavailable`                                                                                                                           |

`dataSafety` recognizes a missing app from the structure of the error page Google Play serves, so the empty report is the same whichever `lang` you ask for. The same empty report comes back when the app is withheld from the requested `country`.

Typed empties are limited to the documented response shapes above and other schema-backed empty variants. A structurally missing or malformed response root throws `ParseError`; a missing required field inside a valid root throws `SpecError`. Neither case is converted into an empty result, `0`, `false`, `Free` or `VARY` unless that exact fallback is part of the documented field contract.

## Throttling and requestOptions

Pass `throttle` to cap requests per second, and `requestOptions` to override the HTTP layer:

| requestOptions field | Type                             | Description                                                                                                                                                               |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `headers`            | `Record<string, string>`         | Extra headers merged into every request.                                                                                                                                  |
| `fetchImpl`          | `typeof fetch`                   | A custom `fetch` implementation, useful for proxies and tests. Combine with [`createCountryFetch`](#routing-by-country) to route each storefront country separately.      |
| `timeoutMs`          | `number`                         | Timeout per request, up to `120000`. Default `30000`.                                                                                                                     |
| `retries`            | `number`                         | Retry count for `429`, `5xx` and captcha challenge redirects, `0` to `5`. Default `2`.                                                                                    |
| `signal`             | `AbortSignal`                    | Cancels the call at once, including an in-flight request, a body read, retry backoff, a `Retry-After` wait and a queued throttle slot. See [Cancellation](#cancellation). |
| `onRequest`          | `(event: RequestEvent) => void`  | Called before every attempt, including retries. See [Request lifecycle hooks](#request-lifecycle-hooks).                                                                  |
| `onResponse`         | `(event: ResponseEvent) => void` | Called for each settled response, after the body is read on success, with `status` and `durationMs`.                                                                      |
| `onRetry`            | `(event: RetryEvent) => void`    | Called when a retry is scheduled, with `delayMs` and `reason`.                                                                                                            |

```typescript
import { app } from '@mradex77/google-play-scraper';

const details = await app({
  appId: 'com.google.android.apps.translate',
  throttle: 5,
  requestOptions: {
    timeoutMs: 15000,
    retries: 3,
    headers: { 'Accept-Language': 'de' },
    fetchImpl: myProxiedFetch,
  },
});
```

Retries use exponential backoff with jitter. A well-formed `Retry-After` header (seconds or an HTTP date, as RFC 9110 allows) overrides the backoff up to a fixed ceiling of 60 seconds. A longer wait is not honoured: the call ends at once with `RateLimitError` for a `429` or `BlockedError` for a captcha challenge redirect, independent of `timeoutMs`, which bounds a single attempt. A malformed, past or negative value is ignored.

### Request lifecycle hooks

The three `on*` callbacks expose request telemetry at every level (direct calls, `createClient` and `memoized`), including what a wrapping `fetchImpl` cannot see: retries and backoff decisions.

```typescript
import { app } from '@mradex77/google-play-scraper';

const details = await app({
  appId: 'com.google.android.apps.translate',
  requestOptions: {
    onRequest: (event) => log.debug('gplay request', event),
    onResponse: (event) => metrics.timing('gplay.latency', event.durationMs),
    onRetry: (event) => metrics.increment('gplay.retry', { reason: event.reason }),
  },
});
```

Every event carries `url`, `method` and a 1-based `attempt`: the first try is attempt 1, a `RetryEvent` carries the number of the attempt that failed, and the next `RequestEvent` is that attempt plus one. `ResponseEvent` adds `status` and `durationMs`, measured from immediately before the fetch (throttle wait excluded) and, on success, through the transfer of the full body. `RetryEvent` adds the scheduled `delayMs`, a `reason` of `'status'` or `'network'`, and the HTTP `status` when the reason is a retryable status. A retry-free happy path emits one `RequestEvent` and one `ResponseEvent`.

Hooks are telemetry only. A hook that throws or returns a rejecting promise is swallowed and the request proceeds unchanged, unlike [`onDegradation` and `onIntegrityEvent`](#monitoring-drift), which rethrow because they are data-integrity signals. When a client-level and a call-level `requestOptions` set the same hook, the call-level one replaces it for that call; hooks do not chain.

### Routing requests through a proxy

The native `fetch` of Node.js ignores the `HTTP_PROXY` and `HTTPS_PROXY` environment variables by default. On Node.js 24 and newer, opt in when launching your process:

```sh
NODE_USE_ENV_PROXY=1 node app.js
```

For per-call control, or on Node.js 22, inject a proxied `fetch` from [undici](https://github.com/nodejs/undici) through `fetchImpl`:

```typescript
import { ProxyAgent, fetch as proxiedFetch, type RequestInit } from 'undici';
import { app } from '@mradex77/google-play-scraper';

const dispatcher = new ProxyAgent('http://user:password@proxy.example.com:8080');

const fetchImpl = ((input: string | URL, init?: RequestInit) =>
  proxiedFetch(input, { ...init, dispatcher })) as unknown as typeof fetch;

const details = await app({
  appId: 'com.google.android.apps.translate',
  requestOptions: { fetchImpl },
});
```

`ProxyAgent` also accepts an options object when the proxy needs more configuration, such as a `token` carrying a preformatted `Proxy-Authorization` header or TLS settings for the proxy connection.

### Rotating proxies when blocked

Google answers a burst of requests from one IP address with a redirect to its captcha challenge at `www.google.com/sorry`. The client retries that redirect like a `429`, and most challenges clear on the next attempt. When they keep coming until retries run out, or the challenge asks to wait longer than the `Retry-After` ceiling, the call rejects with a `BlockedError` whose message names the cause (`captcha challenge` or `consent wall`). That is the signal to slow down or switch to another exit IP:

```typescript
import { ProxyAgent, fetch as undiciFetch, type RequestInit } from 'undici';
import { BlockedError, createClient } from '@mradex77/google-play-scraper';

const throughProxy = (proxyUrl: string): typeof fetch => {
  const dispatcher = new ProxyAgent(proxyUrl);
  return ((input: string | URL, init?: RequestInit) =>
    undiciFetch(input, { ...init, dispatcher })) as unknown as typeof fetch;
};

const routes = [
  'http://user:password@proxy-1.example.com:8080',
  'http://user:password@proxy-2.example.com:8080',
].map((proxyUrl) =>
  createClient({ throttle: 2, requestOptions: { fetchImpl: throughProxy(proxyUrl) } }),
);

async function searchWithRotation(term: string) {
  for (const client of routes) {
    try {
      return await client.search({ term });
    } catch (error) {
      if (!(error instanceof BlockedError)) {
        throw error;
      }
    }
  }
  throw new Error('Every proxy is blocked');
}
```

The challenge is driven by request rate per IP, so each route gets its own `createClient` whose limiter spans every call through that proxy, concurrent ones included, which prevents most blocks before rotation is needed. Detection reads only the final response URL, never page text, so a search term or review that quotes a captcha message is returned as data.

### Routing by country

`createCountryFetch` builds a `fetch` implementation that picks a route per storefront country. It reads the `gl` query parameter that Google Play requests carry, matches it against `perCountry` (ISO 3166-1 alpha-2, case insensitive), and falls back to `fallback` or the global `fetch` when no route matches:

```typescript
import { ProxyAgent, fetch as undiciFetch, type RequestInit } from 'undici';
import { app, createCountryFetch } from '@mradex77/google-play-scraper';

const throughProxy = (proxyUrl: string): typeof fetch => {
  const dispatcher = new ProxyAgent(proxyUrl);
  return ((input: string | URL, init?: RequestInit) =>
    undiciFetch(input, { ...init, dispatcher })) as unknown as typeof fetch;
};

const fetchImpl = createCountryFetch({
  perCountry: {
    us: throughProxy('http://us-proxy.internal:8080'),
    de: throughProxy('http://user:password@de-proxy.internal:8080'),
  },
  fallback: throughProxy('http://default-proxy.internal:8080'),
});

const details = await app({
  appId: 'com.google.android.apps.translate',
  country: 'de',
  requestOptions: { fetchImpl },
});
```

Routes accept any `typeof fetch`, so the same helper also works for per-country rate limiting, logging or fixtures in tests. Omit `fallback` to send unmatched countries through a direct connection.

### Cancellation

Pass an `AbortSignal` to cancel long running calls, such as a `reviews` fetch that walks many pages. An aborted call rejects with the signal's reason and is never retried:

```typescript
import { reviews } from '@mradex77/google-play-scraper';

const controller = new AbortController();
setTimeout(() => controller.abort(), 10000);

const result = await reviews({
  appId: 'com.google.android.apps.translate',
  num: 5000,
  requestOptions: { signal: controller.signal },
});
```

With a `fetchImpl` that honors `init.signal`, as the native `fetch` does, cancellation is immediate at every point in the request lifecycle:

| Where the abort lands                        | What happens                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Before the call starts                       | Rejects without contacting Google Play; no `onRequest` event is emitted                   |
| During the request or the body read          | Rejects with the signal's reason, not a wrapped `HttpError`                               |
| During retry backoff or a `Retry-After` wait | Rejects before the delay expires; no further attempt is made                              |
| While queued behind a `throttle` slot        | Rejects at once; the slot is released and the other queued calls keep the configured rate |

The reason you pass to `abort()` is the value that reaches you, by identity, so a sentinel object survives the round trip:

```typescript
import { search } from '@mradex77/google-play-scraper';

const budgetExceeded = { reason: 'budget-exceeded' };
const controller = new AbortController();
setTimeout(() => controller.abort(budgetExceeded), 5000);

try {
  await search({ term: 'panda', num: 250, requestOptions: { signal: controller.signal } });
} catch (error) {
  if (error !== budgetExceeded) {
    throw error;
  }
}
```

Calling `abort()` with no argument produces the standard `AbortError` `DOMException`. A per-request timeout is separate: `timeoutMs` ends one attempt and may still be retried, while your own abort is terminal.

A custom `fetchImpl` should honor `init.signal` so an aborted request is cut short on the wire. One that ignores it cannot be interrupted mid-request, but the call still rejects with your reason as soon as that request settles, and its body is discarded.

## Cloudflare Workers

The library runs inside [Cloudflare Workers](https://developers.cloudflare.com/workers/) without extra configuration. It needs no `nodejs_compat` flag, and every compatibility date works, including dates before `2022-10-31` that still use the legacy URL parser. CI runs the published build inside workerd at three compatibility dates for every pull request.

```typescript
import { NotFoundError, app } from '@mradex77/google-play-scraper';

const DEFAULT_APP_ID = 'com.google.android.apps.translate';

export default {
  async fetch(request: Request): Promise<Response> {
    const appId = new URL(request.url).searchParams.get('id') ?? DEFAULT_APP_ID;
    try {
      const { title, score, installs } = await app({ appId });
      return Response.json({ appId, title, score, installs });
    } catch (error) {
      if (error instanceof NotFoundError) {
        return new Response('Unknown app', { status: 404 });
      }
      throw error;
    }
  },
};
```

```jsonc
{
  "name": "play-lookup",
  "main": "src/index.ts",
  "compatibility_date": "2026-10-01",
}
```

The bundled library adds about 220 KiB to a Worker, 44 KiB gzipped. A few platform limits shape how you call it:

| Topic            | What to know                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where to call it | Inside a handler. Workers reject timers, abort controllers and network requests at global scope, so a call made at module top level fails at startup. Creating a client there is fine: a module level `memoized()` or `createClient()` keeps its cache and throttle across the requests that isolate serves.                                                          |
| CPU time         | The Free plan allows 10 ms of CPU per request. One `app` call spends about 5 ms parsing on a laptop, which is not a Workers measurement, so check CPU time in the Workers dashboard before relying on the Free plan. `search` with `fullDetail`, `apps`, `availability` and `reviewsAll` parse many pages and need the Paid plan, which allows 30 seconds by default. |
| Subrequests      | Every Google Play request, retries included, is one subrequest: 50 per request on Free, 10,000 on Paid. Size `num`, `fullDetail`, `appIds` and `countries` to that budget.                                                                                                                                                                                            |
| Caching          | The `memoized` cache and `throttle` state live in one isolate. Isolates are per location and can be evicted at any time, so treat the cache as best effort and use the Cache API or Workers KV for anything shared.                                                                                                                                                   |
| Blocking         | Google sees Cloudflare's egress address. A consent wall or captcha surfaces as `BlockedError`, the same as on any other host.                                                                                                                                                                                                                                         |
| Proxies          | The `undici` proxy recipe is Node.js only. In a Worker, pass a `fetchImpl` that forwards to your proxy service.                                                                                                                                                                                                                                                       |
| CLI              | The `google-play-scraper` command is Node.js only.                                                                                                                                                                                                                                                                                                                    |

## Resilience

Google Play serves its data as deeply nested, unlabeled arrays whose positions shift a few times a year. Every positional path lives as a typed constant in a `specs.ts` file per feature with an ordered list of fallback paths, extraction reports every broken field in one `SpecError`, and data only leaves through a zod schema. The `e2e/` suite runs against live Google Play daily in GitHub Actions and opens a labeled issue on failure. Repairing a break is a spec diff in one file, described in [docs/RUNBOOK.md](docs/RUNBOOK.md).

## Monitoring drift

When a continuation page from Google stops parsing, the call keeps everything collected so far and returns instead of throwing. `onDegradation` reports every swallowed continuation failure. `onIntegrityEvent` reports routing fallbacks, skipped best-effort sections, pagination token cycles and exhausted request budgets.

Only the methods that paginate through the cluster endpoint emit degradation events: `search`, `searchIterator`, `similar`, `developer` and `developerIterator`. Each event carries the feature `context`, the `reason` (`'cluster-page-parse'`) and the underlying `ParseError`. Integrity events share that shape with their own reasons and callback:

```typescript
import { search, type DegradationEvent, type IntegrityEvent } from '@mradex77/google-play-scraper';

const report = (event: DegradationEvent | IntegrityEvent): void => {
  metrics.increment('gplay.drift', { context: event.context, reason: event.reason });
};

const results = await search({
  term: 'panda',
  num: 100,
  onDegradation: report,
  onIntegrityEvent: report,
});
```

A degraded call still resolves with the pages that parsed, so wire the callbacks to a metrics counter or log sink. If a callback throws, the error surfaces to the caller unchanged.

A degradation event never marks a normal end of results. Google ends a cluster by serving its token node as `null` or leaving it out, and the library reads either as the end of the list and keeps every app on that page.

| Callback           | Reason                     | Meaning                                                                        |
| ------------------ | -------------------------- | ------------------------------------------------------------------------------ |
| `onDegradation`    | `cluster-page-parse`       | A cluster continuation failed to parse and collected results returned.         |
| `onIntegrityEvent` | `rpc-anchor-fallback`      | An RPC anchor used its validated absolute fallback.                            |
| `onIntegrityEvent` | `optional-section-parse`   | A present best-effort section failed to parse and was skipped.                 |
| `onIntegrityEvent` | `pagination-token-cycle`   | A repeated token stopped pagination before a duplicate request.                |
| `onIntegrityEvent` | `request-budget-exhausted` | A bounded review read reached its request budget and returned the partial set. |
| `onIntegrityEvent` | `section-anchor-fallback`  | A best-effort section resolved outside its declared anchor.                    |

Boundaries to know:

- An empty continuation page emits nothing: that is the normal end-of-results signal. A continuation answered with a null payload and a not found status is read the same way. Any other error status emits `cluster-page-parse`.
- Google Play can serve an app again on a later page of `developer`, `similar` or `search`. Each app is returned once, at its first position, emits no event and does not count toward `num`, so `developerIterator` and `searchIterator` never repeat an app either. After three pages in a row that only repeat earlier apps, the call stops paginating and returns what it has.
- `developer` reads a continuation page from the layout that matches the kind of `devId` (numeric id or name). When Google serves the other layout, the page is still read and `rpc-anchor-fallback` reports it, so treat that event as a scheduled repair.
- `availability` reads each listing through the same details root as `app`, so a probe that resolves it through the fallback emits `rpc-anchor-fallback` with context `availability details`.
- `app` emits `optional-section-parse` with context `app comments` when the comment roots are structurally invalid. A valid empty comment root returns an empty list without an event. Treat a rising event rate as the signal.
- `reviews` pagination never swallows a parse failure: malformed pages reject with `ParseError`, a repeated token stops the walk and emits `pagination-token-cycle`, and an exhausted request budget returns the partial set and emits `request-budget-exhausted`.

With `memoized()`, events are recorded with the cache entry and replayed to every call that hits it, so a cached degraded result is reported as degraded to each caller. See [memoized](#memoized).

## Versioning and API stability

This package follows [Semantic Versioning](https://semver.org). Semver covers the code surface this library controls, not the data Google serves.

`DegradationEvent.reason` stays `'cluster-page-parse'`, so exhaustive switches over it keep compiling. `IntegrityReason` is a widening union: a new reason is a minor release, and an exhaustive switch over it needs a new arm.

| Change                                                                   | Release                                    |
| ------------------------------------------------------------------------ | ------------------------------------------ |
| Removing or renaming an exported function, option, or constant           | major                                      |
| Removing a field from a result schema, or changing its type              | major                                      |
| Raising the Node.js support floor or dropping a module format            | major                                      |
| Adding a new method, option, or optional result field                    | minor                                      |
| Adding a reason to `IntegrityReason`                                     | minor                                      |
| Restoring extraction of a field after a Google Play layout change        | patch                                      |
| Correcting how a documented plain text field is decoded, same type       | patch                                      |
| Turning a documented markup string field into plain text, or the reverse | minor, with a security note in the release |

What semver cannot cover is the content behind those shapes. Google Play changes its markup a few times a year, and a field can start coming back `undefined`, empty or degraded without any release of this package. The policy for that case:

- The daily live test suite fails and an issue is filed automatically, usually before user reports arrive.
- When extraction can be restored, the fix ships as a patch.
- When Google removes the underlying data permanently, the field stays in the schema as a documented degraded surface first (see [categories](#categories) for the worked example) and is only removed in the next major.

### Deprecations

| Deprecated                                                                    | Since | Replacement                                          | Removed in |
| ----------------------------------------------------------------------------- | ----- | ---------------------------------------------------- | ---------- |
| `summary` and `summaryHTML` on items whose `summarySource` is `'description'` | 1.7.0 | `description` and `descriptionHTML` on the same item | 2.0.0      |

A deprecated field keeps its value and type until it is removed. TypeScript cannot flag it in your editor, so this table and the release notes are where deprecations are announced.

To watch for drift in your own production use, wire up [`onDegradation`](#monitoring-drift) and treat [`SpecError`](#error-handling) as a layout-change signal rather than an application bug.

## Migrating from google-play-scraper

The method names, options and constants are the same, so most code keeps working after swapping the import. Watch for these differences:

- `reviews` always returns the `{ data, nextPaginationToken }` envelope, never a bare array.
- `summary` (on `app` and on every `search`, `list`, `developer` and `similar` item) and `app().recentChanges` are plain text: `<br>` becomes `\n`, other tags are dropped and entities are decoded, as for `description`. The original returns them with the markup and entities Google serves. Do not decode or strip them a second time (a developer's `Type <Username>` is now literal text), and escape them before inserting them into HTML, for example through `textContent`. Code that used `innerHTML` should read the markup twins `summaryHTML` and `recentChangesHTML` through an HTML sanitizer instead, or render the escaped text with `white-space: pre-line`. **Security:** never pass `summary` or `recentChanges` to `innerHTML` after upgrading. Text a developer typed as `<img src=x onerror=...>` now reaches you as that literal string, which `innerHTML` would execute, while the original returned it escaped.
- `search`, `list`, `developer` and `similar` items also carry `description`, `descriptionHTML` and `summarySource`, which the original does not have. `summary` reads the same cells as before: the description on first page rows, and the short description on the exact match entry and on continuation items. See [Item summary and description](#item-summary-and-description).
- `dataSafety().securityPractices[].description` is plain text. The original returns the link Google appends to some practices as raw `<a href=...>` markup; here the tag is removed and its text kept, and `descriptionHTML` keeps the original markup.
- Dates are ISO 8601 strings (review `date`, `replyDate`), and `updated` and `discountEndDate` are millisecond timestamps. The original returns `discountEndDate` as Google's display text, such as `'Sale ends in 5 days'`.
- A missing value is `undefined`, never `null`. The original returns `null` for many of them, for example review `replyDate`, `replyText` and `version`, or `installs`, `minInstalls` and `IAPRange` on preregistration listings, so code that checks `=== null` stops matching. Only review `title`, `criterias[].rating`, `categories[].id` and `nextPaginationToken` can be `null`. Code that has to work with both libraries can test `value == null` or use `??`.
- Errors are the typed classes above instead of plain `Error`.
- `appId` must be a well-formed Android package name (see [App ids](#app-ids)). The original only checks that it is present, so a malformed id throws `ValidationError` here before any request instead of answering `404`, an empty result, or for non ASCII ids the reviews of another app.
- `developerId` and `developerInternalID` are the decoded developer name (`H&M`, not `H%26M`), so encode them, for example with `URLSearchParams`, before building a Google Play link by hand.
- On `search` results, `developerId` is set on the exact match entry Google shows for a term that names an app and on continuation page results that come with a developer link. Other first page results have none: the first result page carries no developer link for them (the original copied the developer name into it, which is wrong for developers Google links by number). Read `developerId` from `app()`, or pass `fullDetail: true`, which works for named and numeric developers alike.
- `permissions` entries have `type` set to `permission.COMMON` or `permission.OTHER`, where the original put the group name in `type`. The group name now lives in `group`. `short` returns each common permission string once, where the original returned the names of the common groups.
- The package is ESM first with a CommonJS build; the default export is the aggregate client and named exports are also available.

### Deriving from the exported schemas

Every exported schema is a [zod/mini](https://zod.dev/packages/mini) schema. `.parse` and `.safeParse` behave like their classic zod counterparts, but transform methods such as `.extend`, `.pick` and `.omit` live as top-level functions on the `zod/mini` entry of the same `zod` package:

```ts
import * as z from 'zod/mini';
import { appSchema } from '@mradex77/google-play-scraper';

const slimAppSchema = z.pick(appSchema, { title: true, appId: true, score: true });
```

## FAQ

### Is there an official Google Play API for app data?

No. Google does not offer a public API for store listings, search results or reviews. Libraries like this one scrape the public web pages and internal endpoints that power play.google.com, which is the usual approach for ASO tools, market research and academic studies.

### How do I scrape Google Play reviews for an app?

Call [reviews](#reviews) with the app id. Use `paginate: true` and the returned `nextPaginationToken` to walk through all pages, or [reviewsIterator](#reviewsiterator) to stream them. Combine either with `throttle` to stay under the rate limits.

### How do I avoid getting rate limited or blocked?

Set the `throttle` option to cap requests per second, keep the default retry behavior, and reuse results through the [memoized](#memoized) client. For large jobs, spread them out over time or [route them through a proxy](#routing-requests-through-a-proxy). A `RateLimitError` or `BlockedError` tells you when Google started pushing back, and [rotating proxies](#rotating-proxies-when-blocked) shows how to react to a block.

### Does this library work in the browser?

No. Browsers cannot scrape Google Play because of CORS restrictions. Server runtimes work: Node.js 22.12 and newer, and [Cloudflare Workers](#cloudflare-workers).

## Related projects

- [facundoolano/google-play-scraper](https://github.com/facundoolano/google-play-scraper): the original Node.js library this project is a rewrite of.
- [facundoolano/app-store-scraper](https://github.com/facundoolano/app-store-scraper): the same idea for the Apple App Store.
- [plahteenlahti/app-store-scraper](https://github.com/plahteenlahti/app-store-scraper): a TypeScript rewrite of the App Store scraper.
- [JoMingyu/google-play-scraper](https://github.com/JoMingyu/google-play-scraper): a Python implementation.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup, the `pnpm` scripts, commit conventions and test workflow. Found a field that stopped resolving? Open an issue with the `SpecError` output, or follow [docs/RUNBOOK.md](docs/RUNBOOK.md) to fix the spec yourself.

## Disclaimer

This project is not affiliated with, endorsed by or sponsored by Google. It reads publicly available data only, and all app data belongs to its respective owners. Use it responsibly, respect the Google Play Terms of Service and applicable law, and throttle your requests.

## License

[MIT](LICENSE)
