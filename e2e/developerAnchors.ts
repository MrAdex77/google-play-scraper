import type { ResolveClient } from '../src/core/http.ts';
import {
  fetchDeveloperFirstPage,
  type DeveloperFirstPage,
} from '../src/features/developer/developer.ts';
import { firstServed, GOOGLE_DEV_ID } from './anchors.ts';
import { US_STOREFRONT, type Storefront } from './helpers.ts';

export const NUMERIC_DEVELOPER_ANCHORS = [GOOGLE_DEV_ID, '6720847872553662727'] as const;
export const NAME_DEVELOPER_ANCHORS = [
  'Google LLC',
  'Microsoft Corporation',
  'SayGames Ltd',
  'Amazon Mobile LLC',
] as const;
export const PAID_DEVELOPER_ANCHORS = ['8792077038568095073', 'Kairosoft'] as const;

export interface DeveloperContinuationAnchor extends DeveloperFirstPage {
  devId: string;
}

export async function probeDeveloperContinuation(
  devId: string,
  resolveClient: ResolveClient,
  storefront: Storefront,
): Promise<DeveloperContinuationAnchor | undefined> {
  const query = { devId, ...storefront, throttle: 1 };
  const first = await fetchDeveloperFirstPage(query, resolveClient);
  return first.token === undefined ? undefined : { ...first, devId };
}

export async function findDeveloperContinuationAnchor(
  devIds: readonly string[],
  resolveClient: ResolveClient,
): Promise<DeveloperContinuationAnchor> {
  return firstServed(
    devIds,
    (devId) => probeDeveloperContinuation(devId, resolveClient, US_STOREFRONT),
    'no developer page serves a continuation token: re-anchor that pool in e2e/developerAnchors.ts or repair the token path',
  );
}
