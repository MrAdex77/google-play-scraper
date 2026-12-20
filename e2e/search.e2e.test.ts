import { expect, it } from 'vitest';
import { app } from '../src/features/app/app.ts';
import { createSearch, narrowSearch } from '../src/features/search/search.ts';
import { filterByPrice } from '../src/features/search/specs.ts';
import type { DegradationEvent, IntegrityEvent, SearchResult } from '../src/index.ts';
import { OWNED_APP, unlessDelisted } from './anchors.ts';
import {
  expectAppItemsContract,
  expectListingAgreement,
  expectListingContract,
  expectServed,
  expectSummarySourceOnEachPageShape,
  splitAtFirstPage,
  type PageShapes,
} from './contracts.ts';
import { expectFieldFilledOnEachPageShape, expectFieldFilledSomewhere } from './fieldPresence.ts';
import {
  expectDeveloperIdAgreesWithApp,
  expectListingOffersAgree,
  liveClient,
  liveDescribe,
  memoizingResolveClient,
} from './helpers.ts';
import {
  fetchSearchContinuationPage,
  findSearchContinuationAnchor,
  findTokenlessSearch,
  type SearchContinuationAnchor,
  type SearchStorefront,
} from './searchAnchors.ts';

const BROAD_SEARCHES = [
  { term: 'panda', lang: 'en', country: 'us' },
  { term: 'unusual traffic', lang: 'en', country: 'us' },
  { term: 'ポケモン', lang: 'en', country: 'us' },
  { term: 'übersetzer', lang: 'de', country: 'de' },
] as const;
const NONSENSE_TERM = 'zxqwkjhzxqwkjhqpz';
const MAX_RESULTS = 250;
const EXACT_MATCH_CARD_CANDIDATES = [
  'com.spotify.music',
  'com.whatsapp',
  'com.duolingo',
  'com.pandaexpress.app',
];

async function expectCardTextAgreesWithApp(card: SearchResult): Promise<void> {
  const label = `exact match card ${card.appId}`;
  const listing = await unlessDelisted(() => liveClient.app({ appId: card.appId }));
  if (listing === undefined) {
    return;
  }

  expect(card.summarySource, `${label}: the card summary is the short description`).toBe(
    'shortDescription',
  );
  expect(card.summary, `${label}: the card summary must equal app().summary`).toBe(listing.summary);
  expect(card.description, `${label}: the card description must equal app().description`).toBe(
    listing.description,
  );
}

async function rowsBelowProvenCard(firstPage: SearchResult[]): Promise<SearchResult[]> {
  const [first, ...rows] = firstPage;
  if (first?.summarySource !== 'shortDescription') {
    return firstPage;
  }
  await expectCardTextAgreesWithApp(first);
  return rows;
}

interface ContinuedSearch extends PageShapes<SearchResult> {
  anchor: SearchContinuationAnchor;
  label: string;
}

async function continuedSearch(storefront: SearchStorefront = {}): Promise<ContinuedSearch> {
  const events: DegradationEvent[] = [];
  const resolveClient = memoizingResolveClient();
  const anchor = await findSearchContinuationAnchor(resolveClient, storefront);
  const { term } = anchor.query;
  const label = `${term} ${JSON.stringify(storefront)} search`;

  const results = await narrowSearch(createSearch(app, resolveClient))({
    term,
    ...storefront,
    num: MAX_RESULTS,
    onDegradation: (event) => events.push(event),
  });

  expect(events, `${label} degraded`).toEqual([]);
  expectAppItemsContract(results, label);
  return {
    anchor,
    label,
    ...splitAtFirstPage(results, filterByPrice(anchor.page.apps, anchor.query.price), label),
  };
}

liveDescribe('search live contract', () => {
  it.for(BROAD_SEARCHES)('serves valid apps for "$term" in $lang', async (options) => {
    const events: IntegrityEvent[] = [];
    const label = `${options.term} search`;
    const results = await liveClient.search({
      ...options,
      onIntegrityEvent: (event) => events.push(event),
    });

    expectServed(results, label);
    expectAppItemsContract(results, label);
    expect(events).toEqual([]);
  });

  it('agrees with the listing surface of its first result', async () => {
    const storefront = { lang: 'de', country: 'de' } as const;
    const [first] = await liveClient.search({ term: 'übersetzer', ...storefront });
    if (first === undefined) {
      throw new Error('the german search served no result');
    }
    const listing = await liveClient.app({ appId: first.appId, ...storefront });

    expectListingAgreement(first, listing, 'german search');
  });

  it('agrees with the listing surface for the owned app', async (ctx) => {
    const listing = await liveClient.app({ appId: OWNED_APP });
    const results = await liveClient.search({ term: listing.title });
    const match = results.find((item) => item.appId === OWNED_APP);
    if (match === undefined) {
      ctx.skip(`${OWNED_APP} is not indexed for its own title right now`);
      return;
    }

    expectListingAgreement(match, listing, 'owned title search');
    expect(match.free, 'both surfaces must agree on the offer').toBe(listing.free);
  });

  it('answers a nonsense term without throwing', async ({ annotate }) => {
    const results = await liveClient.search({ term: NONSENSE_TERM });

    expectAppItemsContract(results, 'nonsense search');
    await annotate(
      `"${NONSENSE_TERM}": ${results.map((item) => item.appId).join(', ') || 'no result'}`,
      'notice',
    );
  });

  it('returns only free apps when the price filter is free', async () => {
    const results = await liveClient.search({ term: 'vpn', price: 'free' });

    expectServed(results, 'free filtered search');
    expectAppItemsContract(results, 'free filtered search');
    expect(results.filter((item) => !item.free)).toEqual([]);
  });

  it('returns only paid apps when the price filter is paid', async () => {
    const results = await liveClient.search({ term: 'minecraft', price: 'paid' });

    expectAppItemsContract(results, 'paid filtered search');
    expect(results.filter((item) => item.free)).toEqual([]);
    expect(
      results.some((item) => item.price > 0),
      'paid filtered search: no result costs anything, the offer path or the price filter drifted',
    ).toBe(true);
  });

  it('returns exactly the first page when it carries no token', async (ctx) => {
    const events: DegradationEvent[] = [];
    const resolveClient = memoizingResolveClient();
    const anchor = await findTokenlessSearch(resolveClient);
    if (anchor === undefined) {
      ctx.skip('google serves a continuation token for every probed term right now');
      return;
    }
    const results = await narrowSearch(createSearch(app, resolveClient))({
      term: anchor.query.term,
      num: MAX_RESULTS,
      onDegradation: (event) => events.push(event),
    });

    expect(results.map((item) => item.appId)).toEqual(anchor.page.apps.map((item) => item.appId));
    expectFieldFilledSomewhere('tokenless search', results, [
      'score',
      'scoreText',
      'summary',
      'description',
      'currency',
    ]);
    expect(events).toEqual([]);
  });

  it('confirms google still serves an exact match card for a package id search', async ({
    annotate,
  }) => {
    const events: IntegrityEvent[] = [];

    const surfaced: string[] = [];
    for (const appId of EXACT_MATCH_CARD_CANDIDATES) {
      const results = await liveClient.search({
        term: appId,
        onIntegrityEvent: (event) => events.push(event),
      });

      expectAppItemsContract(results, 'exact match search');
      const first = results[0];
      if (first?.appId === appId && first.developerId !== undefined) {
        surfaced.push(appId);
        await expectCardTextAgreesWithApp(first);
      }
    }

    expect(
      events.map((event) => event.reason),
      'exact match card drift: section-anchor-fallback means re-pin EXACT_MATCH_MAPPINGS.card in src/features/search/specs.ts, optional-section-parse means a card field or its description moved',
    ).toEqual([]);
    expectServed(
      surfaced,
      'exact match cards: repair the card paths in src/features/search/specs.ts, or re-anchor the pool if google stopped serving cards for these package ids',
    );
    await annotate(`cards served for ${surfaced.join(', ')}`, 'notice');
  });

  it('follows the search continuation past its first page', async ({ annotate }) => {
    const { anchor, label, ...shapes } = await continuedSearch();
    const { query } = anchor;
    const { added } = await fetchSearchContinuationPage(anchor);

    expect(shapes.continuation.map((item) => item.appId)).toEqual(expect.arrayContaining(added));
    expectFieldFilledOnEachPageShape(label, shapes, ['score', 'scoreText', 'summary']);
    expectSummarySourceOnEachPageShape(label, {
      ...shapes,
      firstPage: await rowsBelowProvenCard(shapes.firstPage),
    });
    await expectDeveloperIdAgreesWithApp(shapes.continuation, `${label} continuation`);
    await annotate(`"${query.term}" anchored the continuation`, 'notice');
  });

  it('keeps only paid apps past the first page and prices them exactly', async () => {
    const storefront = { lang: 'de', country: 'de' } as const;
    const { label, firstPage, continuation } = await continuedSearch({
      ...storefront,
      price: 'paid',
    });

    expect([...firstPage, ...continuation].filter((item) => item.free)).toEqual([]);
    expect(continuation.map((item) => item.currency)).toContain('EUR');
    await expectListingOffersAgree(continuation, storefront, `${label} continuation`);
  });

  it('resolves full app details for exactly the results of the same page', async () => {
    const search = narrowSearch(createSearch(app, memoizingResolveClient()));
    const query = { term: 'panda', num: 3 };

    const summaries = await search(query);
    const details = await search({ ...query, fullDetail: true });

    expectServed(summaries, 'full detail search');
    expect(details.map((item) => item.appId)).toEqual(summaries.map((item) => item.appId));
    for (const listing of details) {
      expectListingContract(listing, 'full detail search');
    }
  });
});
