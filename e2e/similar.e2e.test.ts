import { expect, it } from 'vitest';
import { legacyBatchUrl, parseBatchResponse } from '../src/core/batchexecute.ts';
import { buildClusterBody, CLUSTER_PAGE_SIZE, CLUSTER_RPC_ID } from '../src/core/pagination.ts';
import { getPath } from '../src/core/path.ts';
import { app } from '../src/features/app/app.ts';
import {
  createSimilar,
  fetchSimilarFirstPage,
  narrowSimilar,
} from '../src/features/similar/similar.ts';
import { PAGINATION_MAPPINGS } from '../src/features/similar/specs.ts';
import { NotFoundError, type AppItem, type DegradationEvent } from '../src/index.ts';
import { findServed, firstServed, MISSING_APP, OWNED_APP } from './anchors.ts';
import {
  expectAppItemsContract,
  expectSummarySourceOnEachPageShape,
  splitAtFirstPage,
  type PageShapes,
} from './contracts.ts';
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
import {
  PAID_SIMILAR_CONTINUATION_ANCHORS,
  probeSimilarContinuation,
  SIMILAR_CONTINUATION_ANCHORS,
  similarQueryFor,
  SPARSE_SIMILAR_ANCHORS,
  type SimilarContinuationAnchor,
} from './similarAnchors.ts';

const TOKEN_NODE_PATH = PAGINATION_MAPPINGS.token.slice(0, -1);
const REPAIR_HINT =
  'repair the token or price path, or re-anchor the pool in e2e/similarAnchors.ts, see "Similar continuation pool" in docs/RUNBOOK.md';
const PAID_WALK_TIMEOUT_MS = 90_000;
const GERMAN_STOREFRONT: Storefront = { country: 'de', lang: 'de' };

interface ContinuedCluster extends PageShapes<AppItem> {
  anchor: SimilarContinuationAnchor;
  label: string;
}

function describeTokenNode(tokenNode: unknown): string {
  if (tokenNode === null) {
    return 'ends on a null token node';
  }
  if (tokenNode === undefined) {
    return 'ends without a token node';
  }
  return 'carries a token node to a further page';
}

async function continueCluster(
  appId: string,
  storefront: Storefront,
): Promise<ContinuedCluster | undefined> {
  const events: DegradationEvent[] = [];
  const resolveClient = memoizingResolveClient();
  const anchor = await probeSimilarContinuation(appId, resolveClient, storefront);
  if (anchor === undefined) {
    return undefined;
  }
  const label = `${storefront.country} ${appId} similar cluster`;

  const items = await narrowSimilar(createSimilar(app, resolveClient))({
    appId,
    ...storefront,
    onDegradation: (event) => events.push(event),
  });

  expect(events, `${label} degraded`).toEqual([]);
  expectAppItemsContract(items, label);
  return { anchor, label, ...splitAtFirstPage(items, anchor.apps, label) };
}

function flagshipContinuedCluster(): Promise<ContinuedCluster> {
  return firstServed(
    SIMILAR_CONTINUATION_ANCHORS,
    (appId) => continueCluster(appId, US_STOREFRONT),
    `no similar cluster serves a continuation token: ${REPAIR_HINT}`,
  );
}

function paidContinuedCluster(storefront: Storefront): Promise<ContinuedCluster> {
  return firstServed(
    PAID_SIMILAR_CONTINUATION_ANCHORS,
    async (appId) => {
      const cluster = await continueCluster(appId, storefront);
      return cluster?.continuation.some((item) => item.price > 0) === true ? cluster : undefined;
    },
    `no similar cluster prices an app past its first page on ${storefront.country}: ${REPAIR_HINT}`,
  );
}

liveDescribe('similar live contract', () => {
  it('returns the cluster of the owned listing', async ({ annotate }) => {
    const events: DegradationEvent[] = [];
    const resolveClient = memoizingResolveClient();
    const { apps, token } = await fetchSimilarFirstPage(similarQueryFor(OWNED_APP), resolveClient);

    const items = await narrowSimilar(createSimilar(app, resolveClient))({
      appId: OWNED_APP,
      onDegradation: (event) => events.push(event),
    });

    expect(events).toEqual([]);
    expectAppItemsContract(items, 'owned similar cluster');
    if (token === undefined) {
      expect(
        new Set(items.map((item) => item.appId)),
        'a first page without a token must be the whole result',
      ).toEqual(new Set(apps.map((item) => item.appId)));
    }
    await annotate(`the first page ${token === undefined ? 'ends' : 'continues'}`, 'notice');
  });

  it('follows the cluster continuation for a flagship source app', async ({ annotate }) => {
    const { anchor, label, ...shapes } = await flagshipContinuedCluster();

    expectFieldFilledOnEachPageShape(label, shapes, ['score', 'scoreText', 'summary']);
    expectSummarySourceOnEachPageShape(label, shapes);
    await expectDeveloperIdAgreesWithApp(shapes.continuation, `${label} continuation`);
    await annotate(`${anchor.query.appId} anchored the flagship continuation`, 'notice');
  });

  it('follows a sparse cluster to its end without a degradation event', async (ctx) => {
    const cluster = await findServed(SPARSE_SIMILAR_ANCHORS, (appId) =>
      continueCluster(appId, US_STOREFRONT),
    );
    if (cluster === undefined) {
      ctx.skip('no sparse cluster serves a continuation token right now');
      return;
    }
    const { client, query, token } = cluster.anchor;
    const continuationPage = parseBatchResponse(
      await client.request({
        url: legacyBatchUrl(query.lang, query.country),
        method: 'POST',
        body: buildClusterBody(CLUSTER_PAGE_SIZE, token),
      }),
      CLUSTER_RPC_ID,
    );

    await ctx.annotate(
      `${query.appId} continuation page ${describeTokenNode(getPath(continuationPage, TOKEN_NODE_PATH))}`,
      'notice',
    );
  });

  it(
    'agrees with the app details on continuation offers in a comma decimal storefront',
    { timeout: PAID_WALK_TIMEOUT_MS },
    async ({ annotate }) => {
      const { anchor, label, continuation } = await paidContinuedCluster(GERMAN_STOREFRONT);

      await expectListingOffersAgree(continuation, GERMAN_STOREFRONT, `${label} continuation`);
      await annotate(`${anchor.query.appId} anchored the german offer continuation`, 'notice');
    },
  );

  it('rejects a nonexistent source app with a NotFoundError', async () => {
    await expect(liveClient.similar({ appId: MISSING_APP })).rejects.toBeInstanceOf(NotFoundError);
  });
});
