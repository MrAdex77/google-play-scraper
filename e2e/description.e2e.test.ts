import { expect, it } from 'vitest';
import { htmlToPlainText } from '../src/core/htmlText.ts';
import { sanitizeText } from '../src/core/text.ts';
import { cheerioText } from '../test/helpers/plainText.ts';
import { TRANSLATE, unlessDelisted, WHATSAPP } from './anchors.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const DESCRIPTION_BASKET = [
  { appId: TRANSLATE, lang: 'en', country: 'us', script: 'latin' },
  { appId: 'com.mojang.minecraftpe', lang: 'en', country: 'us', script: 'latin paid' },
  { appId: 'com.adex77.WhereAmI', lang: 'pl', country: 'pl', script: 'polish localized' },
  { appId: 'jp.naver.line.android', lang: 'ja', country: 'jp', script: 'japanese' },
  { appId: 'com.kakao.talk', lang: 'ko', country: 'kr', script: 'korean' },
  { appId: WHATSAPP, lang: 'ar', country: 'sa', script: 'arabic rtl' },
  { appId: 'org.telegram.messenger', lang: 'ru', country: 'ru', script: 'cyrillic' },
  { appId: 'com.google.android.youtube', lang: 'hi', country: 'in', script: 'devanagari' },
  { appId: 'com.waze', lang: 'he', country: 'il', script: 'hebrew rtl' },
  { appId: 'com.king.candycrushsaga', lang: 'en', country: 'us', script: 'emoji rich' },
] as const;

liveDescribe('description live parity without cheerio', () => {
  it.for(DESCRIPTION_BASKET)(
    'matches cheerio for $appId ($script, $lang-$country)',
    async ({ appId, lang, country }, ctx) => {
      const listing = await unlessDelisted(() => liveClient.app({ appId, lang, country }));
      if (listing === undefined) {
        ctx.skip(`${appId} is not listed on the ${country} storefront right now`);
        return;
      }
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
