import { expect, it } from 'vitest';
import { app } from '../src/features/app/app.ts';
import { createDeveloper, narrowDeveloper } from '../src/features/developer/developer.ts';
import {
  NotFoundError,
  type DegradationEvent,
  type DeveloperApp,
  type IntegrityEvent,
} from '../src/index.ts';
import { firstServed, GOOGLE_DEV_ID, OWNED_APP, unlessDelisted, WHATSAPP } from './anchors.ts';
import {
  expectAppItemsContract,
  expectListingAgreement,
  expectServed,
  expectSummarySourceOnEachPageShape,
  splitAtFirstPage,
  type PageShapes,
} from './contracts.ts';
import {
  NAME_DEVELOPER_ANCHORS,
  NUMERIC_DEVELOPER_ANCHORS,
  PAID_DEVELOPER_ANCHORS,
  probeDeveloperContinuation,
} from './developerAnchors.ts';
import { expectFieldFilledOnEachPageShape } from './fieldPresence.ts';
import {
  expectDeveloperIdAgreesWithApp,
  expectListingOffersAgree,
  liveClient,
  liveDescribe,
  memoizingResolveClient,
  US_STOREFRONT,
  type Storefront,
} from './helpers.ts';

const CONTINUED_APPS = 60;
const REPAIR_HINT =
  'repair the token or price path, or re-anchor the pool in e2e/developerAnchors.ts';
const DEVELOPER_POOLS = [
  { kind: 'numeric', devIds: NUMERIC_DEVELOPER_ANCHORS },
  { kind: 'name', devIds: NAME_DEVELOPER_ANCHORS },
] as const;
const PAID_STOREFRONTS = [
  { country: 'de', lang: 'de', currency: 'EUR', shape: 'comma decimal' },
  { country: 'sa', lang: 'ar', currency: 'SAR', shape: 'arabic digit' },
] as const;
const ROUND_TRIP_ANCHORS = [
  { appId: OWNED_APP, shape: 'the owned name' },
  { appId: WHATSAPP, shape: 'a name with a space' },
  { appId: 'com.tdr3.hs.android', shape: 'a comma name' },
  { appId: 'com.hm.ged', shape: 'a name with an ampersand' },
  { appId: 'com.flyersoft.moonreaderp', shape: 'a name with a literal plus' },
  { appId: 'com.mojang.minecraftpe', shape: 'a numeric id' },
] as const;

interface ContinuedDeveloper extends PageShapes<DeveloperApp> {
  devId: string;
}

async function continueDeveloper(
  devId: string,
  storefront: Storefront,
): Promise<ContinuedDeveloper | undefined> {
  const degradations: DegradationEvent[] = [];
  const integrity: IntegrityEvent[] = [];
  const resolveClient = memoizingResolveClient();
  const anchor = await probeDeveloperContinuation(devId, resolveClient, storefront);
  if (anchor === undefined) {
    return undefined;
  }

  const items = await narrowDeveloper(createDeveloper(app, resolveClient))({
    devId,
    ...storefront,
    num: anchor.apps.length + CONTINUED_APPS,
    onDegradation: (event) => degradations.push(event),
    onIntegrityEvent: (event) => integrity.push(event),
  });

  expect(degradations, `${devId} degraded`).toEqual([]);
  expect(integrity, `${devId} resolved away from its anchor`).toEqual([]);
  expectAppItemsContract(items, `${devId} developer`);
  return { devId, ...splitAtFirstPage(items, anchor.apps, `${devId} developer`) };
}

function continuedDeveloper(devIds: readonly string[]): Promise<ContinuedDeveloper> {
  return firstServed(
    devIds,
    (devId) => continueDeveloper(devId, US_STOREFRONT),
    `no developer page serves a continuation token: ${REPAIR_HINT}`,
  );
}

function paidContinuedDeveloper(storefront: Storefront): Promise<ContinuedDeveloper> {
  return firstServed(
    PAID_DEVELOPER_ANCHORS,
    async (devId) => {
      const developer = await continueDeveloper(devId, storefront);
      return developer?.continuation.some((item) => item.price > 0) === true
        ? developer
        : undefined;
    },
    `no developer page prices an app past its first page on ${storefront.country}: ${REPAIR_HINT}`,
  );
}

liveDescribe('developer live contract', () => {
  it.for(DEVELOPER_POOLS)(
    'follows the continuation of a $kind developer page',
    async ({ devIds }, { annotate }) => {
      const { devId, ...shapes } = await continuedDeveloper(devIds);
      const label = `${devId} developer`;

      expectFieldFilledOnEachPageShape(label, shapes, ['score', 'scoreText', 'summary']);
      expectSummarySourceOnEachPageShape(label, shapes);
      await expectDeveloperIdAgreesWithApp(shapes.continuation, `${label} continuation`);
      await annotate(`${devId} anchored the continuation`, 'notice');
    },
  );

  it.for(PAID_STOREFRONTS)(
    'prices continuation items exactly in a $shape storefront',
    async ({ country, lang, currency }) => {
      const storefront = { country, lang };
      const { devId, continuation } = await paidContinuedDeveloper(storefront);

      expect(continuation.map((item) => item.currency)).toContain(currency);
      await expectListingOffersAgree(continuation, storefront, `${country} ${devId} continuation`);
    },
  );

  it.for(ROUND_TRIP_ANCHORS)(
    'feeds app().developerId straight back into developer() for $shape',
    async ({ appId }, ctx) => {
      const listing = await unlessDelisted(() => liveClient.app({ appId }));
      if (listing === undefined) {
        ctx.skip(`${appId} is not listed right now`);
        return;
      }
      const items = await liveClient.developer({ devId: listing.developerId });

      expectServed(items, `${listing.developerId} developer page`);
      expectAppItemsContract(items, `${appId} round trip`);
      for (const item of items) {
        expect(item.developer).toBe(listing.developer);
      }
      const match = items.find((item) => item.appId === appId);
      if (match !== undefined) {
        expectListingAgreement(match, listing, `${appId} round trip`);
      }
    },
  );

  it('links every item that carries a developer link to the requested developer', async () => {
    const items = await liveClient.developer({ devId: GOOGLE_DEV_ID });

    expect(new Set(items.flatMap((item) => item.developerId ?? []))).toEqual(
      new Set([GOOGLE_DEV_ID]),
    );
  });

  it.each(['9999999999999999999', 'DefinitelyNotARealDeveloper8317'])(
    'rejects the unknown developer %s with a NotFoundError',
    async (devId) => {
      await expect(liveClient.developer({ devId })).rejects.toBeInstanceOf(NotFoundError);
    },
  );
});
