import { expect, it } from 'vitest';
import type { IntegrityEvent } from '../src/index.ts';
import { firstServed, TRANSLATE, unlessDelisted } from './anchors.ts';
import {
  expectAppItemsContract,
  expectListingContract,
  expectPermissionsContract,
  expectReviewsContract,
  expectSafetyReportContract,
} from './contracts.ts';
import { listedApps, liveClient, liveDescribe } from './helpers.ts';

const SPARSE_LISTINGS = [
  'app.hobby_tracker_app',
  'com.geoguess.app',
  'org.asccp.app2019',
  'com.hDel.codeblue',
];
const PREREGISTRATION_CANDIDATES = [
  'com.ironhidegames.android.kingdomrush6.genesis',
  'com.devolver.reignsbeyond',
  'com.com2usholdings.agwiv.android.google.global.normal',
  'com.Pocketpair.NeverGrave',
  'com.wanda.jojo.gp.global',
  'com.bytro.warhammer40ksupremacy',
  'com.dreamloft.grumpykingdom',
];
const SURFACE_ANCHORS = [...SPARSE_LISTINGS, ...PREREGISTRATION_CANDIDATES.slice(0, 2)];

const REGION_RESTRICTED_ANCHORS = [
  { appId: 'com.google.android.apps.nbu.paisa.user', home: 'in', abroad: 'us' },
  { appId: 'com.venmo', home: 'us', abroad: 'pl' },
  { appId: 'com.squareup.cash', home: 'us', abroad: 'de' },
] as const;

const PLAY_PASS_CANDIDATES = [
  'com.noodlecake.altosodyssey',
  'com.ustwo.monumentvalley',
  'com.ustwo.monumentvalley2',
  'com.playdead.limbo.full',
  'net.dinglisch.android.taskerm',
];

const SPARSE_PAID_CATEGORIES = ['DATING', 'COMICS'] as const;

const NON_LATIN_STOREFRONTS = [
  { lang: 'ja', country: 'jp' },
  { lang: 'ar', country: 'eg' },
] as const;
const NON_ASCII = /[^\x20-\x7e]/;

function expectOnlyAppCommentEvents(events: readonly IntegrityEvent[]): void {
  expect(
    events.filter((event) => event.context !== 'app comments'),
    'only the best effort comments section may raise an integrity event on a listing',
  ).toEqual([]);
}

liveDescribe('low profile listings live contract', () => {
  it('resolves every sparse listing without ratings, reviews or neighbours', async ({
    annotate,
  }) => {
    const events: IntegrityEvent[] = [];
    const listings = await listedApps(SPARSE_LISTINGS, {
      onIntegrityEvent: (event) => events.push(event),
    });

    for (const listing of listings) {
      expectListingContract(listing, 'sparse listing');
    }
    expectOnlyAppCommentEvents(events);
    const unrated = listings.filter((listing) => listing.ratings === undefined);
    await annotate(
      `unrated sparse listings: ${unrated.map((listing) => listing.appId).join(', ') || 'none'}`,
      'notice',
    );
  });

  it('resolves every preregistration candidate in whatever state it is', async ({ annotate }) => {
    const events: IntegrityEvent[] = [];
    const listings = await listedApps(PREREGISTRATION_CANDIDATES, {
      onIntegrityEvent: (event) => events.push(event),
    });

    for (const listing of listings) {
      expectListingContract(listing, 'preregistration candidate');
    }
    expectOnlyAppCommentEvents(events);
    const preregistering = listings.filter((listing) => listing.preregister);
    await annotate(
      `still preregistering: ${preregistering.map((listing) => listing.appId).join(', ') || 'none'}`,
      'notice',
    );
  });

  it.for(SURFACE_ANCHORS)(
    'serves %s on every other surface without an integrity event',
    async (appId) => {
      const events: IntegrityEvent[] = [];
      const options = {
        appId,
        onIntegrityEvent: (event: IntegrityEvent) => events.push(event),
      };
      const reviews = await liveClient.reviews(options);
      const permissions = await liveClient.permissions(options);
      const safety = await liveClient.dataSafety(options);
      const similar = await unlessDelisted(() => liveClient.similar(options));

      expectReviewsContract(reviews.data, appId, appId);
      expectPermissionsContract(permissions, appId);
      expectSafetyReportContract(safety, appId);
      expectAppItemsContract(similar ?? [], `${appId} similar cluster`);
      expect(events).toEqual([]);
    },
  );
});

liveDescribe('availability and catalogue edges live contract', () => {
  it('reads a listing withheld from a storefront as unavailable there and sold at home', async ({
    annotate,
  }) => {
    const { appId, home, abroad } = await firstServed(
      REGION_RESTRICTED_ANCHORS,
      async (anchor) => {
        const sold = await liveClient.app({ appId: anchor.appId, country: anchor.home });
        const withheld = await liveClient.app({ appId: anchor.appId, country: anchor.abroad });
        expectListingContract(sold, 'home storefront listing');
        expectListingContract(withheld, 'withheld storefront listing');
        return sold.available && !withheld.available ? anchor : undefined;
      },
      'no region restricted listing is sold at home and withheld abroad: the availability path drifted, or re-anchor REGION_RESTRICTED_ANCHORS in e2e/edgeCases.e2e.test.ts',
    );
    const { countries } = await liveClient.availability({ appId, countries: [home, abroad] });

    expect(countries).toEqual({
      [home]: { status: 'available' },
      [abroad]: { status: 'unavailable' },
    });
    await annotate(`${appId} is sold on ${home} and withheld on ${abroad}`, 'notice');
  });

  it.for(SPARSE_PAID_CATEGORIES)(
    'parses the sparse paid chart of %s whatever it holds',
    async (category) => {
      const items = await liveClient.list({ category, collection: 'TOP_PAID' });

      expectAppItemsContract(items, `${category} paid chart`);
    },
  );

  it('reads the play pass flag on a subscription title', async ({ annotate }) => {
    const listings = await listedApps(PLAY_PASS_CANDIDATES);
    const bundled = listings.filter((listing) => listing.isAvailableInPlayPass);

    expect(
      listings.map((listing) => listing.isAvailableInPlayPass),
      'no play pass title reports the subscription flag: its path drifted, or re-anchor PLAY_PASS_CANDIDATES in e2e/edgeCases.e2e.test.ts',
    ).toContain(true);
    await annotate(`bundled: ${bundled.map((listing) => listing.appId).join(', ')}`, 'notice');
  });

  it.for(NON_LATIN_STOREFRONTS)(
    'serves google labels in the script of $lang',
    async ({ lang, country }) => {
      const listing = await liveClient.app({ appId: TRANSLATE, lang, country });

      expectListingContract(listing, `${lang} listing`);
      expect(listing.genre).toMatch(NON_ASCII);
    },
  );
});
