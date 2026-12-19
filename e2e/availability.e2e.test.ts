import { expect, it } from 'vitest';
import { MISSING_APP, OWNED_APP } from './anchors.ts';
import { liveClient, liveDescribe } from './helpers.ts';

liveDescribe('availability live contract', () => {
  it('reports the canonical app as available in us and pl', async () => {
    const result = await liveClient.availability({
      appId: OWNED_APP,
      countries: ['us', 'pl'],
    });

    expect(result.appId).toBe(OWNED_APP);
    expect(result.countries.us).toEqual({ status: 'available' });
    expect(result.countries.pl).toEqual({ status: 'available' });
  });

  it('reports a nonsense app as unavailable in every probed country', async () => {
    const result = await liveClient.availability({
      appId: MISSING_APP,
      countries: ['us', 'pl', 'de'],
    });

    for (const country of ['us', 'pl', 'de'] as const) {
      expect(result.countries[country]).toEqual({ status: 'unavailable' });
    }
  });
});
