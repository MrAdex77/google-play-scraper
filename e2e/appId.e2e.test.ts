import { expect, it } from 'vitest';
import { appIdSchema } from '../src/core/options.ts';
import { category, collection, createClient, ValidationError } from '../src/index.ts';
import { firstServed, OWNED_APP } from './anchors.ts';
import { expectReviewsContract, expectServed } from './contracts.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const ID_SHAPES = [
  {
    shape: 'uppercase segments',
    pool: [
      'com.miHoYo.GenshinImpact',
      'com.HoYoverse.hkrpgoversea',
      'com.gameloft.android.ANMP.GloftA9HM',
    ],
  },
  {
    shape: 'underscores',
    pool: ['com.bandainamcoent.dblegends_ww', 'com.ea.game.pvz2_row', 'com.ea.games.r3_row'],
  },
];
const FOLDED_UNICODE_ID = 'com.żółw.app';
const REVIEW_PROBE = 3;
const SEARCH_TERMS = ['calculator', '2048', 'vpn'] as const;

const isValidAppId = (appId: string): boolean => appIdSchema.safeParse(appId).success;

liveDescribe('app id validation live contract', () => {
  it.for(ID_SHAPES)(
    'still serves details and reviews for an id with $shape',
    async ({ shape, pool }, { annotate }) => {
      const { appId, listing, page } = await firstServed(
        pool,
        async (id) => {
          const listed = await liveClient.app({ appId: id });
          const reviews = await liveClient.reviews({ appId: id, num: REVIEW_PROBE });
          return reviews.data.length === 0
            ? undefined
            : { appId: id, listing: listed, page: reviews };
        },
        `no app with ${shape} in its id serves a listing with reviews`,
      );

      expect(listing.appId).toBe(appId);
      expect(listing.url).toContain(`id=${appId}&`);
      expectReviewsContract(page.data, appId, shape);
      await annotate(`${appId} anchored the ids with ${shape}`, 'notice');
    },
  );

  it('still serves the report surfaces for a mixed case id', async () => {
    const safety = await liveClient.dataSafety({ appId: OWNED_APP });
    const permissions = await liveClient.permissions({ appId: OWNED_APP });
    const reach = await liveClient.availability({ appId: OWNED_APP, countries: ['us'] });

    expectServed(safety.securityPractices, 'owned security practices');
    expectServed(permissions, 'owned permissions');
    expect(reach.countries.us).toEqual({ status: 'available' });
  });

  it('rejects a unicode id on every method before any request leaves the process', async () => {
    let requests = 0;
    const countingFetch: typeof fetch = (input, init) => {
      requests += 1;
      return fetch(input, init);
    };
    const client = createClient({ requestOptions: { fetchImpl: countingFetch } });
    const appId = FOLDED_UNICODE_ID;

    await expect(client.app({ appId })).rejects.toBeInstanceOf(ValidationError);
    const entries = await client.apps({ appIds: [appId] });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ appId, status: 'rejected' });
    expect(entries[0]?.status === 'rejected' && entries[0].error).toBeInstanceOf(ValidationError);
    await expect(client.similar({ appId })).rejects.toBeInstanceOf(ValidationError);
    await expect(client.permissions({ appId })).rejects.toBeInstanceOf(ValidationError);
    await expect(client.dataSafety({ appId })).rejects.toBeInstanceOf(ValidationError);
    await expect(client.reviews({ appId, num: 5 })).rejects.toBeInstanceOf(ValidationError);
    await expect(client.reviewsAll({ appId })).rejects.toBeInstanceOf(ValidationError);
    await expect(client.availability({ appId, countries: ['us'] })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(() => client.reviewsIterator({ appId })).toThrow(ValidationError);

    expect(requests).toBe(0);
  });

  it('accepts every app id Google serves in charts, search and similar listings', async ({
    annotate,
  }) => {
    const served = new Set<string>();
    const charts = [
      { category: category.APPLICATION, country: 'us' },
      { category: category.GAME, country: 'jp' },
      { category: category.FINANCE, country: 'br' },
    ] as const;
    for (const chart of charts) {
      const items = await liveClient.list({
        ...chart,
        collection: collection.TOP_FREE,
      });
      expectServed(items, `${chart.country} ${chart.category} chart`);
      items.forEach((item) => served.add(item.appId));
    }
    for (const term of SEARCH_TERMS) {
      const items = await liveClient.search({ term });
      expectServed(items, `${term} search`);
      items.forEach((item) => served.add(item.appId));
    }
    const related = await liveClient.similar({ appId: OWNED_APP });
    related.forEach((item) => served.add(item.appId));

    const rejected = [...served].filter((appId) => !isValidAppId(appId));

    expect(rejected).toEqual([]);
    await annotate(`${served.size.toString()} served app ids satisfy the schema`, 'notice');
  });
});
