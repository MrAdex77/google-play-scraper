import { expect, it } from 'vitest';
import { htmlToPlainText } from '../src/core/htmlText.ts';
import { sanitizeText } from '../src/core/text.ts';
import { cheerioText } from '../test/helpers/plainText.ts';
import { firstServed, OWNED_APP, TRANSLATE, WHATSAPP } from './anchors.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const DESCRIPTION_BASKET = [
  { appIds: [TRANSLATE, WHATSAPP], lang: 'en', country: 'us', script: 'latin' },
  {
    appIds: ['com.mojang.minecraftpe', 'com.and.games505.TerrariaPaid'],
    lang: 'en',
    country: 'us',
    script: 'latin paid',
  },
  { appIds: [OWNED_APP], lang: 'pl', country: 'pl', script: 'polish localized' },
  {
    appIds: ['jp.naver.line.android', 'jp.ne.paypay.android.app'],
    lang: 'ja',
    country: 'jp',
    script: 'japanese',
  },
  {
    appIds: ['com.kakao.talk', 'com.nhn.android.search'],
    lang: 'ko',
    country: 'kr',
    script: 'korean',
  },
  { appIds: [WHATSAPP, TRANSLATE], lang: 'ar', country: 'sa', script: 'arabic rtl' },
  { appIds: ['org.telegram.messenger', TRANSLATE], lang: 'ru', country: 'ru', script: 'cyrillic' },
  {
    appIds: ['com.google.android.youtube', WHATSAPP],
    lang: 'hi',
    country: 'in',
    script: 'devanagari',
  },
  { appIds: ['com.waze', WHATSAPP], lang: 'he', country: 'il', script: 'hebrew rtl' },
  {
    appIds: ['com.king.candycrushsaga', 'com.supercell.clashofclans'],
    lang: 'en',
    country: 'us',
    script: 'emoji rich',
  },
] as const;

liveDescribe('description live parity without cheerio', () => {
  it.for(DESCRIPTION_BASKET)(
    'matches cheerio for a $script description on $lang-$country',
    async ({ appIds, lang, country, script }) => {
      const listing = await firstServed(
        appIds,
        (appId) => liveClient.app({ appId, lang, country }),
        `no ${script} listing is served on the ${country} storefront, re-anchor DESCRIPTION_BASKET in e2e/description.e2e.test.ts`,
      );
      const html = listing.descriptionHTML;

      expect(html).not.toBe('');
      expect(htmlToPlainText(html)).toBe(cheerioText(html));
      expect(listing.description).toBe(sanitizeText(htmlToPlainText(html)));
      expect(listing.description).not.toContain('\r');
      if (html.includes('<br>')) {
        expect(listing.description).toContain('\n');
      }
    },
  );
});
