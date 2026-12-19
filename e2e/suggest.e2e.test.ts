import { expect, it } from 'vitest';
import { expectServed } from './contracts.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const COMPLETING_TERMS = [
  { term: 'where am', lang: 'en', country: 'us' },
  { term: 'pand', lang: 'en', country: 'us' },
  { term: 'gra', lang: 'pl', country: 'pl' },
] as const;
const NONSENSE_TERM = 'zzqqxxzzqqxxzz';

liveDescribe('suggest live contract', () => {
  it.for(COMPLETING_TERMS)(
    'completes "$term" on the $country storefront',
    async (options, { annotate }) => {
      const results = await liveClient.suggest(options);

      expectServed(results, `${options.term} suggestions`);
      expect(results).not.toContain('');
      await annotate(`"${options.term}": ${results.join(', ')}`, 'notice');
    },
  );

  it('answers a nonsense term without throwing', async ({ annotate }) => {
    const results = await liveClient.suggest({ term: NONSENSE_TERM });

    expect(results).not.toContain('');
    await annotate(`"${NONSENSE_TERM}": ${results.join(', ') || 'no completion'}`, 'notice');
  });
});
