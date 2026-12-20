import { expect, it } from 'vitest';
import { app } from '../src/features/app/app.ts';
import { createDeveloper, narrowDeveloper } from '../src/features/developer/developer.ts';
import { createDeveloperIterator } from '../src/features/developer/developerIterator.ts';
import { createReviews } from '../src/features/reviews/reviews.ts';
import { createReviewsIterator } from '../src/features/reviews/reviewsIterator.ts';
import { createSearchIterator } from '../src/features/search/searchIterator.ts';
import type { DegradationEvent, IntegrityEvent } from '../src/index.ts';
import { MISSING_APP, OWNED_APP, WHATSAPP } from './anchors.ts';
import {
  expectAppItemsContract,
  expectReviewsContract,
  expectServed,
  identityOf,
  splitAtFirstPage,
  type Identified,
} from './contracts.ts';
import {
  findDeveloperContinuationAnchor,
  NAME_DEVELOPER_ANCHORS,
  NUMERIC_DEVELOPER_ANCHORS,
} from './developerAnchors.ts';
import { liveClient, liveDescribe, memoizingResolveClient } from './helpers.ts';
import { findReviewFilterAnchor, type ReviewFilter } from './reviewAnchors.ts';
import {
  fetchSearchContinuationPage,
  findSearchContinuationAnchor,
  findTokenlessSearch,
} from './searchAnchors.ts';

const STREAM_PAGE_SIZE = 20;
const FIVE_STARS = 5;
const WHOLE_CATALOGUE = 500;

async function drain<Item>(stream: AsyncIterable<Item>): Promise<Item[]> {
  const items: Item[] = [];
  for await (const item of stream) {
    items.push(item);
  }
  return items;
}

async function streamPastFirstPage<Item extends Identified>(
  stream: AsyncIterable<Item>,
  firstPage: readonly Identified[],
  label: string,
): Promise<Item[]> {
  const firstPageIds = new Set(firstPage.map(identityOf));
  const items: Item[] = [];
  for await (const item of stream) {
    items.push(item);
    if (!firstPageIds.has(identityOf(item))) {
      break;
    }
  }
  splitAtFirstPage(items, firstPage, label);
  return items;
}

liveDescribe('iterators live contract', () => {
  it('streams reviews across the first page boundary', async () => {
    const events: IntegrityEvent[] = [];
    const resolveClient = memoizingResolveClient();
    const query = { appId: WHATSAPP, pageSize: STREAM_PAGE_SIZE };
    const page = await createReviews(resolveClient)({ ...query, paginate: true });

    const streamed = await streamPastFirstPage(
      createReviewsIterator(resolveClient)({
        ...query,
        onIntegrityEvent: (event) => events.push(event),
      }),
      page.data,
      'reviews stream',
    );

    expectReviewsContract(streamed, WHATSAPP, 'reviews stream');
    expect(events).toEqual([]);
  });

  it('streams developer apps across the first page boundary', async () => {
    const events: DegradationEvent[] = [];
    const resolveClient = memoizingResolveClient();
    const { devId, apps } = await findDeveloperContinuationAnchor(
      NUMERIC_DEVELOPER_ANCHORS,
      resolveClient,
    );

    const streamed = await streamPastFirstPage(
      createDeveloperIterator(resolveClient)({
        devId,
        onDegradation: (event) => events.push(event),
      }),
      apps,
      `${devId} developer stream`,
    );

    expectAppItemsContract(streamed, `${devId} developer stream`);
    expect(events).toEqual([]);
  });

  it('streams a name developer to its end and agrees with developer()', async () => {
    const degradations: DegradationEvent[] = [];
    const integrity: IntegrityEvent[] = [];
    const resolveClient = memoizingResolveClient();
    const { devId, apps } = await findDeveloperContinuationAnchor(
      NAME_DEVELOPER_ANCHORS,
      resolveClient,
    );
    const query = {
      devId,
      onDegradation: (event: DegradationEvent) => degradations.push(event),
      onIntegrityEvent: (event: IntegrityEvent) => integrity.push(event),
    };

    const streamed = await drain(createDeveloperIterator(resolveClient)(query));
    const listed = await narrowDeveloper(createDeveloper(app, resolveClient))({
      ...query,
      num: WHOLE_CATALOGUE,
    });

    expectAppItemsContract(streamed, `${devId} developer stream`);
    splitAtFirstPage(streamed, apps, `${devId} developer stream`);
    expect(streamed, 'the stream and the list must read the same catalogue').toEqual(listed);
    expect(degradations).toEqual([]);
    expect(integrity).toEqual([]);
  });

  it('drains a search stream through its continuation', async () => {
    const events: DegradationEvent[] = [];
    const resolveClient = memoizingResolveClient();
    const anchor = await findSearchContinuationAnchor(resolveClient);
    const continuation = await fetchSearchContinuationPage(anchor);
    const { term } = anchor.query;

    const streamed = await drain(
      createSearchIterator(resolveClient)({ term, onDegradation: (event) => events.push(event) }),
    );
    const streamedIds = streamed.map((item) => item.appId);

    expectAppItemsContract(streamed, `${term} search stream`);
    splitAtFirstPage(streamed, anchor.page.apps, `${term} search stream`);
    expect(streamedIds).toEqual(expect.arrayContaining(continuation.added));
    expect(events).toEqual([]);
  });

  it('ends a search stream at a first page without a token', async (ctx) => {
    const resolveClient = memoizingResolveClient();
    const anchor = await findTokenlessSearch(resolveClient);
    if (anchor === undefined) {
      ctx.skip('google serves a continuation token for every probed term right now');
      return;
    }

    const streamed = await drain(createSearchIterator(resolveClient)({ term: anchor.query.term }));

    expect(streamed.map((item) => item.appId)).toEqual(anchor.page.apps.map((item) => item.appId));
  });

  it('terminates the reviews stream without items for a missing app', async () => {
    await expect(drain(liveClient.reviewsIterator({ appId: MISSING_APP }))).resolves.toEqual([]);
  });

  it('drains every review of the owned listing', async () => {
    const reviews = await liveClient.reviewsAll({ appId: OWNED_APP });

    expectServed(reviews, 'drained owned reviews');
    expectReviewsContract(reviews, OWNED_APP, 'drained owned reviews');
  });

  it('streams only the requested score', async () => {
    const resolveClient = memoizingResolveClient();
    const filter: ReviewFilter = { score: FIVE_STARS, pageSize: STREAM_PAGE_SIZE };
    const { appId, page } = await findReviewFilterAnchor(
      filter,
      'filtered stream',
      createReviews(resolveClient),
    );
    const stream = createReviewsIterator(resolveClient)({ appId, ...filter });

    for (const expected of page.data) {
      const { value } = await stream.next();
      expect(value).toEqual(expected);
      expect(expected.score).toBe(FIVE_STARS);
    }
    await stream.return(undefined);
  });
});
