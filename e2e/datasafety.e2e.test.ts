import { expect, it } from 'vitest';
import type { DataSafety, IntegrityEvent } from '../src/index.ts';
import { firstServed, INSTAGRAM, MISSING_APP, OWNED_APP, TRANSLATE, WHATSAPP } from './anchors.ts';
import { expectSafetyReportContract, expectServed } from './contracts.ts';
import { expectFieldFilledSomewhere } from './fieldPresence.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const REPORT_BASKET = [
  TRANSLATE,
  WHATSAPP,
  INSTAGRAM,
  OWNED_APP,
  'com.spotify.music',
  'com.google.android.gms',
  'com.chucklefish.stardewvalley',
];
const LINKED_PRACTICES_APP = 'com.google.android.apps.youtube.kids';
const REPORT_STOREFRONTS = [
  { lang: 'pt', country: 'br' },
  { lang: 'ja', country: 'jp' },
  { lang: 'ar', country: 'sa' },
  { lang: 'ru', country: 'us' },
  { lang: 'de', country: 'de' },
] as const;
const MISSING_APP_LANGUAGES = ['en', 'pt', 'de', 'ja', 'ar', 'ru', 'fr', 'zh', 'pl', 'ko'];
const STOREFRONT_SENSITIVE_ANCHORS = [
  { appId: 'com.vkontakte.android', countries: ['us', 'de'] },
  { appId: 'com.phonepe.app', countries: ['us', 'in'] },
  { appId: 'net.one97.paytm', countries: ['de', 'in'] },
] as const;

const EMPTY_REPORT: DataSafety = {
  sharedData: [],
  collectedData: [],
  securityPractices: [],
  privacyPolicyUrl: undefined,
};

function practicesOf(report: DataSafety): string[] {
  return report.securityPractices.map((entry) => entry.practice).sort();
}

liveDescribe('datasafety live contract', () => {
  it('fills every part of the report somewhere across the basket', async () => {
    const events: IntegrityEvent[] = [];
    const reports: DataSafety[] = [];
    for (const appId of REPORT_BASKET) {
      const report = await liveClient.dataSafety({
        appId,
        onIntegrityEvent: (event) => events.push(event),
      });
      expectSafetyReportContract(report, appId);
      reports.push(report);
    }

    const entries = reports.flatMap((report) => [...report.sharedData, ...report.collectedData]);
    expectFieldFilledSomewhere('safety report', reports, Object.keys(EMPTY_REPORT));
    expectFieldFilledSomewhere('safety data entry', entries, ['purpose']);
    expect(
      new Set(entries.map((entry) => entry.optional)),
      'safety data entry: the optional marker reads the same everywhere, its path drifted',
    ).toEqual(new Set([true, false]));
    expectFieldFilledSomewhere(
      'security practice',
      reports.flatMap((report) => report.securityPractices),
      ['description', 'descriptionHTML'],
    );
    expect(events).toEqual([]);
  });

  it.each(REPORT_STOREFRONTS)(
    'reads the report of a flagship in $lang on the $country storefront',
    async ({ lang, country }) => {
      const events: IntegrityEvent[] = [];
      const label = `translate ${lang}-${country}`;
      const report = await liveClient.dataSafety({
        appId: TRANSLATE,
        lang,
        country,
        onIntegrityEvent: (event) => events.push(event),
      });

      expectServed(report.collectedData, `${label} collected data`);
      expectServed(report.securityPractices, `${label} security practices`);
      expectSafetyReportContract(report, label);
      expect(events).toEqual([]);
    },
  );

  it('localizes the report labels', async () => {
    const english = await liveClient.dataSafety({ appId: OWNED_APP });
    const polish = await liveClient.dataSafety({ appId: OWNED_APP, lang: 'pl' });

    expectServed(practicesOf(english), 'english security practices');
    expectServed(practicesOf(polish), 'polish security practices');
    expect(practicesOf(polish)).not.toEqual(practicesOf(english));
  });

  it('decodes the practice descriptions that google serves with links', async ({ annotate }) => {
    const report = await liveClient.dataSafety({ appId: LINKED_PRACTICES_APP });
    const linked = report.securityPractices.filter(
      (entry) => entry.descriptionHTML?.includes('<a href=') === true,
    );

    expectSafetyReportContract(report, 'linked practices');
    await annotate(
      `${LINKED_PRACTICES_APP} links ${linked.map((entry) => entry.practice).join(', ') || 'nothing'}`,
      'notice',
    );
  });

  it.each(MISSING_APP_LANGUAGES)(
    'returns an empty report instead of throwing for a missing app in %s',
    async (lang) => {
      const result = await liveClient.dataSafety({ appId: MISSING_APP, lang });

      expect(result).toEqual(EMPTY_REPORT);
    },
  );

  it('honors the storefront country', async ({ annotate }) => {
    const anchored = await firstServed(
      STOREFRONT_SENSITIVE_ANCHORS,
      async ({ appId, countries: [left, right] }) => {
        const leftReport = await liveClient.dataSafety({ appId, country: left });
        const rightReport = await liveClient.dataSafety({ appId, country: right });
        const differs = practicesOf(leftReport).join() !== practicesOf(rightReport).join();
        return differs ? `${appId} differs between ${left} and ${right}` : undefined;
      },
      'no storefront sensitive app changes its report with the country: the country never reached google, or re-anchor STOREFRONT_SENSITIVE_ANCHORS in e2e/datasafety.e2e.test.ts',
    );

    await annotate(anchored, 'notice');
  });
});
