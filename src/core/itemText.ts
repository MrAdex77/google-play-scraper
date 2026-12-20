import { appItemSchema, type SummarySource } from './appItem.ts';
import { htmlText, plainText } from './htmlText.ts';
import type { Path } from './path.ts';
import { optional, type SpecMap } from './spec.ts';

export interface TextReaders {
  text: (value: unknown) => unknown;
  html: (value: unknown) => unknown;
}

export const MARKUP_READERS: TextReaders = { text: plainText, html: htmlText };

const shape = appItemSchema.shape;

export function summarySpecs<P extends Path>(path: P, source: SummarySource) {
  const cell = { paths: [path], missing: optional() };
  return {
    summary: { ...cell, schema: shape.summary, transform: plainText },
    summaryHTML: { ...cell, schema: shape.summaryHTML, transform: htmlText },
    summarySource: { ...cell, schema: shape.summarySource, transform: () => source },
  } satisfies SpecMap;
}

export function descriptionSpecs<P extends Path>(
  paths: P[],
  readers: TextReaders = MARKUP_READERS,
) {
  const cell = { paths, missing: optional() };
  return {
    description: { ...cell, schema: shape.description, transform: readers.text },
    descriptionHTML: { ...cell, schema: shape.descriptionHTML, transform: readers.html },
  } satisfies SpecMap;
}

export const NO_DESCRIPTION = descriptionSpecs([]);

export function descriptionRowSpecs<P extends Path>(path: P) {
  return { ...summarySpecs(path, 'description'), ...descriptionSpecs([path]) };
}
