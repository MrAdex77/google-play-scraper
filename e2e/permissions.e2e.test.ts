import { expect, it } from 'vitest';
import { permission, type AppPermission } from '../src/index.ts';
import { MISSING_APP, OWNED_APP, TRANSLATE, WHATSAPP } from './anchors.ts';
import { expectPermissionsContract, expectServed } from './contracts.ts';
import { liveClient, liveDescribe } from './helpers.ts';

const PERMISSION_BASKET = [TRANSLATE, WHATSAPP, OWNED_APP];
const OTHER_ONLY_PREREGISTRATION = 'jp.kadokawa.gb.machisuba';

const uniqueCommonPermissions = (entries: readonly AppPermission[]): string[] => [
  ...new Set(
    entries.filter((entry) => entry.type === permission.COMMON).map((entry) => entry.permission),
  ),
];

liveDescribe('permissions live contract', () => {
  it('reads common and other permissions across the basket', async () => {
    const entries: AppPermission[] = [];
    for (const appId of PERMISSION_BASKET) {
      const served = await liveClient.permissions({ appId });
      expectPermissionsContract(served, appId);
      entries.push(...served);
    }

    expect(
      new Set(entries.map((entry) => entry.type)),
      'the common and the other section resolve on their own, so a missing type means its path drifted',
    ).toEqual(new Set([permission.COMMON, permission.OTHER]));
  });

  it('returns localized permission names for a german storefront', async () => {
    const result = await liveClient.permissions({ appId: TRANSLATE, lang: 'de' });

    expectServed(result, 'german permissions');
    expectPermissionsContract(result, 'german permissions');
  });

  it.each([...PERMISSION_BASKET, OTHER_ONLY_PREREGISTRATION])(
    'returns each short permission of %s once and in the order of the detailed entries',
    async (appId) => {
      const detailed = await liveClient.permissions({ appId });
      const short = await liveClient.permissions({ appId, short: true });

      expectPermissionsContract(detailed, appId);
      expect(short).toEqual(uniqueCommonPermissions(detailed));
    },
  );

  it('returns an empty list instead of throwing for a missing app', async () => {
    await expect(liveClient.permissions({ appId: MISSING_APP })).resolves.toEqual([]);
  });
});
