import { expect, it } from 'vitest';
import { createCountryFetch } from '../src/index.ts';
import { TRANSLATE } from './anchors.ts';
import { expectAppItemsContract, expectServed } from './contracts.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const trackedFetch = (calls: string[], label: string): typeof fetch => {
  return (input, init) => {
    calls.push(label);
    return fetch(input, init);
  };
};

liveDescribe('createCountryFetch live contract', () => {
  it('routes app details through the matching country fetch', async () => {
    const calls: string[] = [];
    const fetchImpl = createCountryFetch({
      perCountry: { us: trackedFetch(calls, 'us') },
      fallback: trackedFetch(calls, 'fallback'),
    });

    const appId = TRANSLATE;
    const result = await liveClient.app({ appId, country: 'us', requestOptions: { fetchImpl } });

    expect(result.appId).toBe(appId);
    expect(result.title.length).toBeGreaterThan(0);
    expect(calls).toEqual(['us']);
  });

  it('routes search requests for an unmapped country to the fallback', async () => {
    const calls: string[] = [];
    const fetchImpl = createCountryFetch({
      perCountry: { us: trackedFetch(calls, 'us') },
      fallback: trackedFetch(calls, 'fallback'),
    });

    const results = await liveClient.search({
      term: 'maps',
      country: 'de',
      num: 30,
      requestOptions: { fetchImpl },
    });

    expectServed(results, 'fallback routed search');
    expectAppItemsContract(results, 'fallback routed search');
    expect(new Set(calls)).toEqual(new Set(['fallback']));
  });
});
