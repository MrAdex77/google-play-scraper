import { describe, expect } from 'vitest';
import { clientFromOptions, type HttpClient, type ResolveClient } from '../src/core/http.ts';
import { createClient, type App, type AppItem, type AppOptions } from '../src/index.ts';
import { firstServed, listedAmong, PAID_APPS } from './anchors.ts';
import { expectOfferAgreement } from './contracts.ts';

const LIVE_TESTS_DISABLED = process.env.GP_E2E === '0';

const REQUESTS_PER_SECOND = 1;
const PRICED_SAMPLE_SIZE = 4;
const FREE_SAMPLE_SIZE = 2;

export const liveDescribe = describe.skipIf(LIVE_TESTS_DISABLED);

export const liveClient = createClient({ throttle: REQUESTS_PER_SECOND });

export function memoizingResolveClient(): ResolveClient {
  const underlying = clientFromOptions({ throttle: REQUESTS_PER_SECOND });
  const cache = new Map<string, Promise<string>>();
  const client: HttpClient = {
    request(req) {
      const key = `${req.method ?? 'GET'} ${req.url} ${req.body ?? ''}`;
      const cached = cache.get(key);
      if (cached !== undefined) {
        return cached;
      }
      const pending = underlying.request(req);
      cache.set(key, pending);
      return pending;
    },
  };
  return () => client;
}

export interface Storefront {
  country: string;
  lang: string;
}

export const US_STOREFRONT: Storefront = { country: 'us', lang: 'en' };

export function listedApps(
  appIds: readonly string[],
  options: Omit<AppOptions, 'appId'> = {},
): Promise<App[]> {
  return listedAmong(appIds, (appId) => liveClient.app({ appId, ...options }));
}

export function findPaidApp(storefront: Storefront): Promise<App> {
  return firstServed(
    PAID_APPS,
    async (appId) => {
      const listing = await liveClient.app({ appId, ...storefront });
      return listing.price > 0 ? listing : undefined;
    },
    `no listing of the paid pool reads a price on ${storefront.country}: repair the price path, or re-anchor PAID_APPS in e2e/anchors.ts if they all went on sale`,
  );
}

function pricedFirstSample(items: readonly AppItem[]): AppItem[] {
  const priced = items.filter((item) => item.currency !== undefined);
  const free = items.filter((item) => item.currency === undefined);
  return [...priced.slice(0, PRICED_SAMPLE_SIZE), ...free.slice(0, FREE_SAMPLE_SIZE)];
}

export async function expectListingOffersAgree(
  items: readonly AppItem[],
  storefront: Storefront,
  label: string,
): Promise<void> {
  const sample = pricedFirstSample(items);
  const listings = await listedApps(
    sample.map((item) => item.appId),
    storefront,
  );
  const compared = sample.flatMap((item) => {
    const listing = listings.find(({ appId }) => appId === item.appId);
    return listing === undefined ? [] : [{ item, listing }];
  });

  expect(
    compared.some(({ item }) => item.price > 0),
    `${label}: no listed app with a price to compare, re-anchor the paid sample`,
  ).toBe(true);
  for (const { item, listing } of compared) {
    expectOfferAgreement(item, listing, label);
  }
}

export async function expectDeveloperIdAgreesWithApp(
  items: readonly AppItem[],
  label: string,
): Promise<void> {
  const linked = items.filter((item) => item.developerId !== undefined);
  const listing = await firstServed(
    linked.map((item) => item.appId),
    (appId) => liveClient.app({ appId }),
    `${label}: no listed item carries a developerId, the cluster developer link drifted`,
  );
  const item = linked.find(({ appId }) => appId === listing.appId);
  expect(item?.developerId, `${label} ${listing.appId}: developerId must match app()`).toBe(
    listing.developerId,
  );
}
