import { describe, expect, it } from 'vitest';
import {
  expectFieldFilledOnEachPageShape,
  expectFieldFilledSomewhere,
} from '../e2e/fieldPresence.ts';

const FIRST_PAGE = [{ score: 4.5, summary: 'rated' }, { summary: 'unrated' }];
const CONTINUATION = [{ summary: 'plain' }, { score: 3.1, summary: 'rated too' }];

describe('expectFieldFilledSomewhere', () => {
  it('passes when every field is filled on at least one item', () => {
    expect(() => {
      expectFieldFilledSomewhere('page', FIRST_PAGE, ['score', 'summary']);
    }).not.toThrow();
  });

  it('names the field that no item fills', () => {
    expect(() => {
      expectFieldFilledSomewhere('page', FIRST_PAGE, ['summary', 'currency']);
    }).toThrow('page: field "currency" is empty across all 2 items');
  });

  it('fails on an empty item list', () => {
    expect(() => {
      expectFieldFilledSomewhere('page', [], ['score']);
    }).toThrow('field "score" is empty across all 0 items');
  });
});

describe('expectFieldFilledOnEachPageShape', () => {
  it('passes when both page shapes fill every field', () => {
    expect(() => {
      expectFieldFilledOnEachPageShape(
        'cluster',
        { firstPage: FIRST_PAGE, continuation: CONTINUATION },
        ['score', 'summary'],
      );
    }).not.toThrow();
  });

  it('names the continuation when only the first page fills a field', () => {
    const hollow = CONTINUATION.map(({ summary }) => ({ summary }));

    expect(() => {
      expectFieldFilledOnEachPageShape('cluster', { firstPage: FIRST_PAGE, continuation: hollow }, [
        'score',
      ]);
    }).toThrow('cluster continuation: field "score" is empty across all 2 items');
  });

  it('names the first page when only the continuation fills a field', () => {
    const hollow = FIRST_PAGE.map(({ summary }) => ({ summary }));

    expect(() => {
      expectFieldFilledOnEachPageShape(
        'cluster',
        { firstPage: hollow, continuation: CONTINUATION },
        ['score'],
      );
    }).toThrow('cluster first page: field "score" is empty across all 2 items');
  });
});
