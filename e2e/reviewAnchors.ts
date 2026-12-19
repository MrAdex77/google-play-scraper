import type { Device, ReviewsOptions, ReviewsResult } from '../src/index.ts';
import { firstServed } from './anchors.ts';
import { liveClient } from './helpers.ts';

export const REVIEW_FILTER_ANCHORS = [
  'com.whatsapp',
  'com.google.android.youtube',
  'com.netflix.mediaclient',
  'com.facebook.katana',
] as const;

type ReviewFilterOptions = Omit<
  ReviewsOptions,
  'appId' | 'paginate' | 'num' | 'nextPaginationToken'
>;

export type ReviewFilter = ReviewFilterOptions &
  ({ device: Device } | { score: NonNullable<ReviewsOptions['score']> });

export interface ReviewFilterAnchor {
  appId: string;
  page: ReviewsResult;
  token: string;
}

type FetchReviews = (options: ReviewsOptions) => Promise<ReviewsResult>;

function describeFilter(filter: ReviewFilter): string {
  const { device, score, sort, pageSize } = filter;
  return JSON.stringify({ device, score, sort, pageSize });
}

export async function probeReviewFilter(
  appId: string,
  filter: ReviewFilter,
  fetchReviews: FetchReviews = liveClient.reviews,
): Promise<ReviewFilterAnchor | undefined> {
  const page = await fetchReviews({ appId, paginate: true, ...filter });
  const token = page.nextPaginationToken;
  return page.data.length === 0 || token === null ? undefined : { appId, page, token };
}

export async function findReviewFilterAnchor(
  filter: ReviewFilter,
  label: string,
  fetchReviews: FetchReviews = liveClient.reviews,
): Promise<ReviewFilterAnchor> {
  return firstServed(
    REVIEW_FILTER_ANCHORS,
    (appId) => probeReviewFilter(appId, filter, fetchReviews),
    `${label}: no review filter anchor serves a page with a token for ${describeFilter(filter)}: google changed the review filter regime, re-anchor REVIEW_FILTER_ANCHORS in e2e/reviewAnchors.ts`,
  );
}
