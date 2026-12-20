import { expect, it } from 'vitest';
import { expectAppItemsContract, expectServed } from './contracts.ts';
import { expectFieldFilledSomewhere } from './fieldPresence.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const CHARTS = [
  { collection: 'TOP_FREE', category: 'SOCIAL' },
  { collection: 'TOP_FREE', category: 'PRODUCTIVITY' },
  { collection: 'TOP_FREE', category: 'GAME_TRIVIA' },
  { collection: 'TOP_FREE', category: 'FAMILY', age: 'AGE_RANGE1' },
  { collection: 'GROSSING', category: 'APPLICATION' },
] as const;
const PAID_CATEGORIES = ['APPLICATION', 'GAME'] as const;

liveDescribe('list live contract', () => {
  it.for(CHARTS)('serves the $collection chart of $category', async (chart) => {
    const label = `${chart.collection} ${chart.category}`;
    const items = await liveClient.list(chart);

    expectServed(items, label);
    expectAppItemsContract(items, label);
  });

  it('reads free offers and every optional field off the top free games', async () => {
    const items = await liveClient.list({ collection: 'TOP_FREE', category: 'GAME' });

    expectAppItemsContract(items, 'top free games');
    expect(
      items.map((item) => item.free),
      'top free games: no item reads as free, the offer path drifted',
    ).toContain(true);
    expect(
      items.filter((item) => item.price > 0),
      'top free games: an item of the free chart costs something',
    ).toEqual([]);
    expectFieldFilledSomewhere('top free games', items, [
      'score',
      'scoreText',
      'summary',
      'description',
      'currency',
    ]);
  });

  it.for(PAID_CATEGORIES)('reads paid offers off the top paid chart of %s', async (category) => {
    const label = `TOP_PAID ${category}`;
    const items = await liveClient.list({ collection: 'TOP_PAID', category });

    expectAppItemsContract(items, label);
    expect(
      items.some((item) => item.price > 0),
      `${label}: no item costs anything, the offer path drifted`,
    ).toBe(true);
  });
});
