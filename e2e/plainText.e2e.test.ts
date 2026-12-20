import { beforeEach, it, vi } from 'vitest';
import { plainText } from '../src/core/htmlText.ts';
import { app } from '../src/features/app/app.ts';
import { createSearch, narrowSearch } from '../src/features/search/search.ts';
import { expectConvertedOnce, expectConvertedSummaries } from '../test/helpers/plainText.ts';
import { GOOGLE_DEV_ID, TRANSLATE } from './anchors.ts';
import { expectAppItemsContract, expectListingContract, splitAtFirstPage } from './contracts.ts';
import { listedApps, liveClient, liveDescribe, memoizingResolveClient } from './helpers.ts';
import { findSearchContinuationAnchor } from './searchAnchors.ts';

vi.mock(import('../src/core/htmlText.ts'), { spy: true });

const plainTextSpy = vi.mocked(plainText);

const MARKUP_LISTINGS = [
  'com.tencent.mhadv',
  'psplay.grill.com',
  'org.khankids.android',
  'net.dinglisch.android.taskerm',
  'com.robtopx.geometryjump',
];
const CHARTS = [
  { category: 'GAME_ACTION', lang: 'en', country: 'us' },
  { category: 'APPLICATION', lang: 'ja', country: 'jp' },
  { category: 'APPLICATION', lang: 'ar', country: 'sa' },
  { category: 'APPLICATION', lang: 'de', country: 'de' },
] as const;
const SEARCH_TERMS = ['chess', 'com.spotify.music'] as const;
const DEVELOPERS = [GOOGLE_DEV_ID, 'Google LLC'] as const;
const CONTINUED_RESULTS = 60;

liveDescribe('plain text live contract', () => {
  beforeEach(() => {
    plainTextSpy.mockClear();
  });

  it.for(CHARTS)('decodes the summaries of the $category chart on $country', async (chart) => {
    const items = await liveClient.list({ ...chart, collection: 'TOP_FREE' });

    expectAppItemsContract(items, `${chart.country} chart`);
    expectConvertedSummaries(plainTextSpy, items, `${chart.country} chart`);
  });

  it.for(SEARCH_TERMS)('decodes the summaries of a search for %s', async (term) => {
    const items = await liveClient.search({ term });

    expectAppItemsContract(items, `${term} search`);
    expectConvertedSummaries(plainTextSpy, items, `${term} search`);
  });

  it('decodes the summaries past the first search page', async () => {
    const resolveClient = memoizingResolveClient();
    const { query, page } = await findSearchContinuationAnchor(resolveClient);
    const label = `${query.term} search`;
    plainTextSpy.mockClear();

    const items = await narrowSearch(createSearch(app, resolveClient))({
      term: query.term,
      num: page.apps.length + CONTINUED_RESULTS,
    });

    const { continuation } = splitAtFirstPage(items, page.apps, label);
    expectConvertedSummaries(plainTextSpy, continuation, `${label} continuation`);
  });

  it('decodes the summaries of a similar cluster', async () => {
    const items = await liveClient.similar({ appId: TRANSLATE });

    expectAppItemsContract(items, 'similar cluster');
    expectConvertedSummaries(plainTextSpy, items, 'similar cluster');
  });

  it.for(DEVELOPERS)('decodes the summaries of the %s developer page', async (devId) => {
    const items = await liveClient.developer({ devId });

    expectAppItemsContract(items, `${devId} developer`);
    expectConvertedSummaries(plainTextSpy, items, `${devId} developer`);
  });

  it('decodes every text field of listings that google serves with markup', async () => {
    const listings = await listedApps(MARKUP_LISTINGS);

    for (const listing of listings) {
      expectListingContract(listing, 'markup listing');
    }
    for (const field of ['description', 'summary', 'recentChanges'] as const) {
      expectConvertedOnce(
        plainTextSpy,
        listings.map((listing) => listing[field]),
        `markup listing ${field}`,
      );
    }
  });
});
