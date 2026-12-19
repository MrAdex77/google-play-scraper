import { expect, it } from 'vitest';
import { categories, category } from '../src/index.ts';
import { expectAppItemsContract, expectServed } from './contracts.ts';
import { liveClient, liveDescribe } from './helpers.ts';

liveDescribe('categories live contract', () => {
  it('returns exactly the category taxonomy constant', async () => {
    const result = await categories();

    expect(result).toEqual(Object.values(category));
  });

  it('returns codes that resolve to real Google Play category listings', async () => {
    const all = await categories();
    const sample = ['GAME_PUZZLE', 'MAPS_AND_NAVIGATION', 'PHOTOGRAPHY'] as const;

    for (const cat of sample) {
      expect(all).toContain(cat);
      const items = await liveClient.list({
        collection: 'TOP_FREE',
        category: cat,
      });
      expectServed(items, `${cat} chart`);
      expectAppItemsContract(items, `${cat} chart`);
    }
  });
});
