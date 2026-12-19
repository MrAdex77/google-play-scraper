import { expect, it } from 'vitest';
import { firstServed } from './anchors.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const STOREFRONT_TERMS = [
  { lang: 'en', country: 'us', terms: ['pand', 'where am', 'calc'] },
  { lang: 'pl', country: 'pl', terms: ['gra', 'pog', 'kalk'] },
] as const;
const NONSENSE_TERM = 'zzqqxxzzqqxxzz';

liveDescribe('suggest live contract', () => {
  it.for(STOREFRONT_TERMS)(
    'completes a common prefix on the $country storefront',
    async ({ lang, country, terms }, { annotate }) => {
      const { term, suggestions } = await firstServed(
        terms,
        async (prefix) => {
          const served = await liveClient.suggest({ term: prefix, lang, country });
          return served.length === 0 ? undefined : { term: prefix, suggestions: served };
        },
        `no common prefix completes on ${country}, the suggestions path drifted`,
      );

      expect(suggestions).not.toContain('');
      await annotate(`"${term}": ${suggestions.join(', ')}`, 'notice');
    },
  );

  it('answers a nonsense term without throwing', async ({ annotate }) => {
    const results = await liveClient.suggest({ term: NONSENSE_TERM });

    expect(results).not.toContain('');
    await annotate(`"${NONSENSE_TERM}": ${results.join(', ') || 'no completion'}`, 'notice');
  });
});
