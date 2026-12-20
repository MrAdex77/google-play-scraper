import { expect } from 'vitest';
import type { PageShapes } from './contracts.ts';
import { fieldCoverage } from './coverage.ts';

export function expectFieldFilledSomewhere(
  context: string,
  items: readonly Record<string, unknown>[],
  fields: readonly string[],
): void {
  for (const field of fields) {
    const { filled, total } = fieldCoverage(items, field);
    const message = `${context}: field "${field}" is empty across all ${total.toString()} items, the optional path drifted onto nothing`;
    expect(filled, message).toBeGreaterThan(0);
  }
}

export function expectFieldFilledOnEachPageShape(
  context: string,
  { firstPage, continuation }: PageShapes<Record<string, unknown>>,
  fields: readonly string[],
): void {
  expectFieldFilledSomewhere(`${context} first page`, firstPage, fields);
  expectFieldFilledSomewhere(`${context} continuation`, continuation, fields);
}
