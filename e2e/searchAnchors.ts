import { legacyBatchUrl, parseBatchResponse } from '../src/core/batchexecute.ts';
import { clusterItemSpecs } from '../src/core/clusterItem.ts';
import type { ResolveClient } from '../src/core/http.ts';
import { buildClusterBody, CLUSTER_PAGE_SIZE, CLUSTER_RPC_ID } from '../src/core/pagination.ts';
import { getPath } from '../src/core/path.ts';
import { extract } from '../src/core/spec.ts';
import {
  fetchSearchFirstPage,
  SEARCH_CONTEXT,
  type SearchFirstPage,
  type SearchQuery,
} from '../src/features/search/search.ts';
import { CLUSTER_MAPPINGS } from '../src/features/search/specs.ts';
import { findServed, firstServed } from './anchors.ts';

export const SEARCH_CONTINUATION_ANCHORS = ['a', 'b', 'c', 'ab', 'minecraft', 'gmail'] as const;
export const TOKENLESS_SEARCH_TERMS = ['game', 'panda', 'vpn', 'weather'] as const;

export type SearchStorefront = Partial<Pick<SearchQuery, 'lang' | 'country' | 'price'>>;

export interface SearchAnchor extends SearchFirstPage {
  query: SearchQuery;
}

export interface SearchContinuationAnchor extends SearchAnchor {
  token: string;
}

export interface SearchContinuationPage {
  added: string[];
  token: string | undefined;
}

export function searchQueryFor(term: string, storefront: SearchStorefront = {}): SearchQuery {
  return { term, lang: 'en', country: 'us', price: 'all', throttle: 1, ...storefront };
}

export async function findSearchContinuationAnchor(
  resolveClient: ResolveClient,
  storefront: SearchStorefront = {},
): Promise<SearchContinuationAnchor> {
  return firstServed(
    SEARCH_CONTINUATION_ANCHORS,
    async (term) => {
      const query = searchQueryFor(term, storefront);
      const first = await fetchSearchFirstPage(query, resolveClient);
      const { token } = first.page;
      return token === undefined ? undefined : { ...first, query, token };
    },
    `no search serves a continuation token for ${JSON.stringify(storefront)}: google withdrew search pagination or the token path drifted, see "Serving regime tripwires" in docs/RUNBOOK.md`,
  );
}

export async function findTokenlessSearch(
  resolveClient: ResolveClient,
): Promise<SearchAnchor | undefined> {
  return findServed(TOKENLESS_SEARCH_TERMS, async (term) => {
    const query = searchQueryFor(term);
    const first = await fetchSearchFirstPage(query, resolveClient);
    const { apps, token } = first.page;
    return token === undefined && apps.length > 0 ? { ...first, query } : undefined;
  });
}

export async function fetchSearchContinuationPage(
  anchor: SearchContinuationAnchor,
): Promise<SearchContinuationPage> {
  const { client, query, page, token } = anchor;
  const payload = parseBatchResponse(
    await client.request({
      url: legacyBatchUrl(query.lang, query.country),
      method: 'POST',
      body: buildClusterBody(CLUSTER_PAGE_SIZE, token),
    }),
    CLUSTER_RPC_ID,
  );
  const apps = getPath(payload, CLUSTER_MAPPINGS.apps);
  const nextToken = getPath(payload, CLUSTER_MAPPINGS.token);
  const firstPageIds = new Set(page.apps.map((item) => item.appId));
  const items = Array.isArray(apps)
    ? apps.map((item) => extract(item, clusterItemSpecs, SEARCH_CONTEXT))
    : [];
  const added = [...new Set(items.map((item) => item.appId))].filter(
    (appId) => !firstPageIds.has(appId),
  );
  return { added, token: typeof nextToken === 'string' ? nextToken : undefined };
}
