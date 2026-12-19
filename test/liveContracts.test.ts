import { describe, expect, it } from 'vitest';
import { expectServed, splitAtFirstPage } from '../e2e/contracts.ts';

const FIRST_PAGE = [{ appId: 'one' }, { appId: 'two' }];

describe('expectServed', () => {
  it('accepts any amount of served items', () => {
    expect(() => {
      expectServed([{ appId: 'one' }], 'chart');
    }).not.toThrow();
  });

  it('names the surface that served nothing', () => {
    expect(() => {
      expectServed([], 'chart');
    }).toThrow('chart: nothing was served');
  });
});

describe('splitAtFirstPage', () => {
  it('separates the continuation from the first page by app id', () => {
    const items = [...FIRST_PAGE, { appId: 'three' }];

    expect(splitAtFirstPage(items, FIRST_PAGE, 'cluster')).toEqual({
      firstPage: FIRST_PAGE,
      continuation: [{ appId: 'three' }],
    });
  });

  it('separates reviews by review id', () => {
    const items = [{ id: 'r1' }, { id: 'r2' }];

    expect(splitAtFirstPage(items, [{ id: 'r1' }], 'reviews').continuation).toEqual([{ id: 'r2' }]);
  });

  it('fails when nothing past the first page was returned', () => {
    expect(() => splitAtFirstPage(FIRST_PAGE, FIRST_PAGE, 'cluster')).toThrow(
      'cluster continuation: nothing was served',
    );
  });
});
