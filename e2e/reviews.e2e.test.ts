import { expect, it } from 'vitest';
import { createReviews } from '../src/features/reviews/reviews.ts';
import { device, sort, type Device, type IntegrityEvent, type Review } from '../src/index.ts';
import { firstServed, MISSING_APP, OWNED_APP, TRANSLATE, WHATSAPP } from './anchors.ts';
import {
  expectReviewsContract,
  expectServed,
  splitAtFirstPage,
  type PageShapes,
} from './contracts.ts';
import { expectFieldFilledSomewhere } from './fieldPresence.ts';
import { liveClient, liveDescribe, memoizingResolveClient } from './helpers.ts';
import {
  findReviewFilterAnchor,
  probeReviewFilter,
  REVIEW_FILTER_ANCHORS,
  type ReviewFilter,
} from './reviewAnchors.ts';

const ONE_STAR = 1;
const PAGE_SIZE = 20;
const DEEP_PROBE = 9000;
const POLISH_LETTER = /[ąćęłńóśźż]/i;
const MINORITY_DEVICES: readonly Device[] = [
  device.TABLET,
  device.WATCH,
  device.CHROMEBOOK,
  device.TV,
];
const SORTS = [
  { name: 'newest', sort: sort.NEWEST },
  { name: 'rating', sort: sort.RATING },
  { name: 'helpfulness', sort: sort.HELPFULNESS },
] as const;

function expectDisjoint(left: readonly Review[], right: readonly Review[], label: string): void {
  const rightIds = new Set(right.map((review) => review.id));
  expect(
    left.filter((review) => rightIds.has(review.id)),
    label,
  ).toEqual([]);
}

function twoFilteredPages(
  filter: ReviewFilter,
  label: string,
): Promise<{ appId: string; reviews: Review[] }> {
  return firstServed(
    REVIEW_FILTER_ANCHORS,
    async (appId) => {
      const anchor = await probeReviewFilter(appId, filter);
      if (anchor === undefined) {
        return undefined;
      }
      const { page, token } = anchor;
      const next = await liveClient.reviews({
        appId,
        paginate: true,
        nextPaginationToken: token,
        ...filter,
      });

      expectDisjoint(next.data, page.data, `${label}: page two repeats page one`);
      const reviews = [...page.data, ...next.data];
      expectReviewsContract(reviews, appId, label);
      return next.data.length === 0 ? undefined : { appId, reviews };
    },
    `${label}: no review filter anchor serves two pages, the filter or the token drifted, or re-anchor REVIEW_FILTER_ANCHORS in e2e/reviewAnchors.ts`,
  );
}

liveDescribe('reviews live contract', () => {
  it('follows the continuation of a flagship stream', async () => {
    const events: IntegrityEvent[] = [];
    const reviews = createReviews(memoizingResolveClient());
    const query = { appId: TRANSLATE, pageSize: PAGE_SIZE };
    const firstPage = await reviews({ ...query, paginate: true });

    const result = await reviews({
      ...query,
      num: firstPage.data.length + 1,
      onIntegrityEvent: (event) => events.push(event),
    });

    const shapes: PageShapes<Review> = splitAtFirstPage(
      result.data,
      firstPage.data,
      'accumulated reviews',
    );
    expectReviewsContract(result.data, TRANSLATE, 'accumulated reviews');
    expect(shapes.firstPage).toEqual(firstPage.data);
    expect(events).toEqual([]);
  });

  it('resumes a manual page from its token onto a disjoint page', async () => {
    const first = await liveClient.reviews({ appId: TRANSLATE, paginate: true });
    const token = first.nextPaginationToken;
    if (token === null) {
      throw new Error(
        'a flagship review page carries no continuation token, the token path drifted',
      );
    }
    const second = await liveClient.reviews({
      appId: TRANSLATE,
      paginate: true,
      nextPaginationToken: token,
    });

    expectServed(second.data, 'resumed page');
    expectDisjoint(second.data, first.data, 'the resumed page repeats the first page');
    expectReviewsContract([...first.data, ...second.data], TRANSLATE, 'manual pages');
  });

  it.for(SORTS)('serves a flagship page sorted by $name', async ({ name, sort: order }) => {
    const { data } = await liveClient.reviews({ appId: TRANSLATE, sort: order, paginate: true });

    expectServed(data, `${name} sorted reviews`);
    expectReviewsContract(data, TRANSLATE, `${name} sorted reviews`);
  });

  it('fills the optional review fields somewhere on a flagship page', async () => {
    const { data } = await liveClient.reviews({
      appId: WHATSAPP,
      sort: sort.HELPFULNESS,
      paginate: true,
    });

    expectFieldFilledSomewhere('helpfulness sorted reviews', data, [
      'text',
      'userImage',
      'version',
      'thumbsUp',
    ]);
  });

  it('returns the newest sort in non increasing date order', async () => {
    const { data } = await liveClient.reviews({ appId: WHATSAPP, paginate: true });
    const timestamps = data.map((review) => Date.parse(review.date));

    expectServed(data, 'newest sorted reviews');
    expectReviewsContract(data, WHATSAPP, 'newest sorted reviews');
    expect(timestamps).toEqual(timestamps.toSorted((left, right) => right - left));
  });

  it('serves polish reviews for a polish storefront', async () => {
    const { data } = await liveClient.reviews({
      appId: WHATSAPP,
      paginate: true,
      lang: 'pl',
      country: 'pl',
    });

    expectReviewsContract(data, WHATSAPP, 'polish storefront reviews');
    expect(
      data.some((review) => POLISH_LETTER.test(review.text ?? '')),
      'no review on the page is written in polish, the storefront options never reached google',
    ).toBe(true);
  });

  it('returns every review of the owned listing and stops', async () => {
    const result = await liveClient.reviews({ appId: OWNED_APP, num: DEEP_PROBE });

    expectServed(result.data, 'owned reviews');
    expectReviewsContract(result.data, OWNED_APP, 'owned reviews');
    expect(result.nextPaginationToken).toBeNull();
  });

  it.for(SORTS)(
    'returns only one star reviews across two pages sorted by $name',
    async ({ name, sort: order }, { annotate }) => {
      const events: IntegrityEvent[] = [];
      const label = `${name} score filter`;
      const { appId, reviews } = await twoFilteredPages(
        {
          sort: order,
          score: ONE_STAR,
          pageSize: PAGE_SIZE,
          onIntegrityEvent: (event) => events.push(event),
        },
        label,
      );

      expect(
        reviews.filter((review) => review.score !== ONE_STAR),
        `${label}: a review escaped the score filter`,
      ).toEqual([]);
      expect(events).toEqual([]);
      await annotate(`${appId} anchored the ${label}`, 'notice');
    },
  );

  it.for(MINORITY_DEVICES)(
    'keeps the %s stream apart from the mobile stream across two pages',
    async (deviceName, { annotate }) => {
      const label = `${deviceName} filter`;
      const { appId, reviews } = await twoFilteredPages(
        { device: deviceName, pageSize: PAGE_SIZE },
        label,
      );
      const mobile = await liveClient.reviews({ appId, paginate: true, device: device.MOBILE });

      expectDisjoint(
        reviews,
        mobile.data,
        `${label}: a review sits in both device streams of ${appId}, google ignored the device filter`,
      );
      await annotate(`${appId} anchored the ${label}`, 'notice');
    },
  );

  it('parses a deep watch stream with its legacy reviews', async ({ annotate }) => {
    const label = 'deep watch stream';
    const { appId } = await findReviewFilterAnchor({ device: device.WATCH }, label);
    const { data } = await liveClient.reviews({ appId, device: device.WATCH, num: DEEP_PROBE });

    expectReviewsContract(data, appId, label);
    const unrated = data.some((review) => review.score === 0);
    await annotate(`${appId} serves ${unrated ? 'some' : 'no'} unrated legacy review`, 'notice');
  });

  it.for([{}, { score: 5 }, { device: device.TABLET }] as const)(
    'returns an empty page instead of throwing for a missing app filtered by %j',
    async (filter) => {
      const result = await liveClient.reviews({ appId: MISSING_APP, ...filter });

      expect(result).toEqual({ data: [], nextPaginationToken: null });
    },
  );
});
