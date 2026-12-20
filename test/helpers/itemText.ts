import { expect } from 'vitest';
import type { AppItem } from '../../src/core/appItem.ts';

export const SHORT_DESCRIPTION_MAX_LENGTH = 80;

export function expectDescriptionRows(items: readonly AppItem[], label: string): void {
  expect(items.length, `${label}: there must be rows to check`).toBeGreaterThan(0);
  for (const item of items) {
    const scoped = `${label} ${item.appId}`;
    expect(item.summarySource, `${scoped}: a row summary is the description`).toBe('description');
    expect(item.description, `${scoped}: a row carries its description`).toBeDefined();
    expect(item.description, `${scoped}: description and summary share a cell`).toBe(item.summary);
    expect(item.descriptionHTML, `${scoped}: the markup twins share a cell`).toBe(item.summaryHTML);
  }
}

export function expectShortSummaries(items: readonly AppItem[], label: string): void {
  expect(items.length, `${label}: there must be items to check`).toBeGreaterThan(0);
  for (const item of items) {
    const scoped = `${label} ${item.appId}`;
    expect(item.description, `${scoped}: a cluster item has no description`).toBeUndefined();
    expect(item.descriptionHTML, `${scoped}: a cluster item has no description`).toBeUndefined();
    if (item.summary === undefined) {
      expect(item.summarySource, `${scoped}: no summary, no source`).toBeUndefined();
      continue;
    }
    expect(item.summarySource, `${scoped}: a cluster summary is short`).toBe('shortDescription');
    expect(
      item.summary.length,
      `${scoped}: a short description fits the limit`,
    ).toBeLessThanOrEqual(SHORT_DESCRIPTION_MAX_LENGTH);
  }
}
