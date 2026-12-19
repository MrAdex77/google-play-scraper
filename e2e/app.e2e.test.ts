import { expect, it } from 'vitest';
import { NotFoundError, type App, type IntegrityEvent } from '../src/index.ts';
import { INSTAGRAM, MISSING_APP, OWNED_APP, TRANSLATE, WHATSAPP } from './anchors.ts';
import {
  expectHistogramTracksRatings,
  expectListingContract,
  expectTaxonomyMembership,
} from './contracts.ts';
import { expectFieldFilledSomewhere } from './fieldPresence.ts';
import { findPaidApp, listedApps, liveClient, liveDescribe } from './helpers.ts';

const FLAGSHIPS = [TRANSLATE, WHATSAPP, INSTAGRAM];
const LISTING_BASKET = [
  ...FLAGSHIPS,
  OWNED_APP,
  'com.mojang.minecraftpe',
  'com.king.candycrushsaga',
  'com.roblox.client',
];

const OPTIONAL_FIELDS = [
  'summary',
  'installs',
  'minInstalls',
  'maxInstalls',
  'score',
  'scoreText',
  'ratings',
  'reviews',
  'currency',
  'developerEmail',
  'developerWebsite',
  'privacyPolicy',
  'headerImage',
  'screenshots',
  'categories',
  'contentRating',
  'contentRatingDescription',
  'released',
  'recentChanges',
  'video',
  'videoImage',
  'previewVideo',
  'IAPRange',
] as const;

const LEGAL_FIELDS = [
  'developerLegalName',
  'developerLegalEmail',
  'developerLegalAddress',
  'developerLegalPhoneNumber',
] as const;

const FLAGS = ['available', 'adSupported', 'offersIAP'] as const;

const PAID_STOREFRONTS = [
  { country: 'us', lang: 'en', currency: 'USD', hasMinorUnits: true },
  { country: 'de', lang: 'de', currency: 'EUR', hasMinorUnits: true },
  { country: 'jp', lang: 'ja', currency: 'JPY', hasMinorUnits: false },
] as const;

function asRecord(listing: App): Record<string, unknown> {
  return listing;
}

liveDescribe('app live contract', () => {
  it('resolves the flagship listings without an integrity event', async () => {
    const events: IntegrityEvent[] = [];
    const listings = await listedApps(FLAGSHIPS, {
      onIntegrityEvent: (event) => events.push(event),
    });

    for (const listing of listings) {
      expectListingContract(listing, 'flagship listing');
      expectHistogramTracksRatings(listing, 'flagship listing');
      expectTaxonomyMembership(listing, 'flagship listing');
    }
    expect(events).toEqual([]);
  });

  it('reads the immutable facts of the owned listing', async () => {
    const result = await liveClient.app({ appId: OWNED_APP });

    expectListingContract(result, 'owned listing');
    expect(result.appId).toBe(OWNED_APP);
    expect(result.released).toBe('Jan 2, 2021');
    expect(result.available).toBe(true);
    expect(result.preregister).toBe(false);
  });

  it('serves the owned listing for another language and country', async () => {
    const result = await liveClient.app({ appId: OWNED_APP, lang: 'pl', country: 'pl' });

    expectListingContract(result, 'localized owned listing');
    expect(result.appId).toBe(OWNED_APP);
    expect(result.currency).toBe('PLN');
  });

  it.for(PAID_STOREFRONTS)(
    'reads a paid price in $currency on the $country storefront',
    async ({ country, lang, currency, hasMinorUnits }, { annotate }) => {
      const result = await findPaidApp({ country, lang });

      expectListingContract(result, `${country} paid listing`);
      expect(result.free).toBe(false);
      expect(result.currency).toBe(currency);
      if (!hasMinorUnits) {
        expect(Number.isInteger(result.price), `${currency} has no minor units`).toBe(true);
      }
      await annotate(`${result.appId} costs ${result.priceText}`, 'notice');
    },
  );

  it('fills every optional field somewhere across the listing basket', async () => {
    const listings = await listedApps(LISTING_BASKET);

    for (const listing of listings) {
      expectListingContract(listing, 'basket listing');
    }
    expectFieldFilledSomewhere('app', listings.map(asRecord), OPTIONAL_FIELDS);
    for (const flag of FLAGS) {
      expect(
        listings.map((listing) => listing[flag]),
        `app: no basket listing reports ${flag}, its path drifted`,
      ).toContain(true);
    }
  });

  it('exposes the trader legal fields on an eu storefront', async () => {
    const listings = await listedApps(FLAGSHIPS, { lang: 'de', country: 'de' });

    expectFieldFilledSomewhere('eu storefront', listings.map(asRecord), LEGAL_FIELDS);
  });

  it('rejects a nonexistent package with a NotFoundError', async () => {
    await expect(liveClient.app({ appId: MISSING_APP })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects when the caller signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      liveClient.app({ appId: TRANSLATE, requestOptions: { signal: controller.signal } }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
