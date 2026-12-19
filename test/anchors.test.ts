import { describe, expect, it } from 'vitest';
import { findServed, firstServed, listedAmong, unlessDelisted } from '../e2e/anchors.ts';
import { NotFoundError, ParseError } from '../src/index.ts';

const DELISTED = 'com.example.delisted';
const LISTED = 'com.example.listed';
const SECOND_LISTED = 'com.example.second';

function loadListing(appId: string): Promise<string> {
  return appId === DELISTED
    ? Promise.reject(new NotFoundError('App not found (404)', 404, 'https://play.google.com'))
    : Promise.resolve(`${appId} listing`);
}

describe('unlessDelisted', () => {
  it('returns what a listed app serves', async () => {
    await expect(unlessDelisted(() => loadListing(LISTED))).resolves.toBe(`${LISTED} listing`);
  });

  it('reads a delisted app as undefined', async () => {
    await expect(unlessDelisted(() => loadListing(DELISTED))).resolves.toBeUndefined();
  });

  it('rethrows every other failure', async () => {
    const drift = new ParseError('title drifted');

    await expect(unlessDelisted(() => Promise.reject(drift))).rejects.toBe(drift);
  });
});

describe('listedAmong', () => {
  it('keeps the listed members of a pool in order', async () => {
    await expect(listedAmong([LISTED, DELISTED, SECOND_LISTED], loadListing)).resolves.toEqual([
      `${LISTED} listing`,
      `${SECOND_LISTED} listing`,
    ]);
  });

  it('fails when every member of the pool is delisted', async () => {
    await expect(listedAmong([DELISTED], loadListing)).rejects.toThrow(
      `every listing of the pool answers 404: ${DELISTED}`,
    );
  });

  it('never hides a parse failure behind the listed members', async () => {
    const drift = new ParseError('title drifted');

    await expect(
      listedAmong([LISTED, SECOND_LISTED], (appId) =>
        appId === SECOND_LISTED ? Promise.reject(drift) : loadListing(appId),
      ),
    ).rejects.toBe(drift);
  });
});

describe('findServed', () => {
  it('reads an exhausted pool as undefined', async () => {
    await expect(findServed([DELISTED], loadListing)).resolves.toBeUndefined();
  });
});

describe('firstServed', () => {
  it('returns the first anchor whose probe serves the wanted state', async () => {
    const probed: string[] = [];
    const served = await firstServed(
      [DELISTED, LISTED, SECOND_LISTED],
      (appId) => {
        probed.push(appId);
        return loadListing(appId);
      },
      'unused',
    );

    expect(served).toBe(`${LISTED} listing`);
    expect(probed).toEqual([DELISTED, LISTED]);
  });

  it('walks past an anchor that does not serve the wanted state', async () => {
    await expect(
      firstServed(
        [LISTED, SECOND_LISTED],
        (appId) => Promise.resolve(appId === LISTED ? undefined : appId),
        'unused',
      ),
    ).resolves.toBe(SECOND_LISTED);
  });

  it('fails with the maintenance task when no anchor serves the state', async () => {
    await expect(
      firstServed([DELISTED], loadListing, 'no token is served, re-anchor TOKEN_POOL'),
    ).rejects.toThrow('no token is served, re-anchor TOKEN_POOL (tried com.example.delisted)');
  });

  it('never walks past a parse failure', async () => {
    const drift = new ParseError('token drifted');

    await expect(
      firstServed([LISTED, SECOND_LISTED], () => Promise.reject(drift), 'unused'),
    ).rejects.toBe(drift);
  });
});
