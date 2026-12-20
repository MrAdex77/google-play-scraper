import { describe, expect, it } from 'vitest';
import { appItemSchema } from './appItem.ts';
import { SpecError } from './errors.ts';
import {
  descriptionRowSpecs,
  descriptionSpecs,
  MARKUP_READERS,
  NO_DESCRIPTION,
  summarySpecs,
} from './itemText.ts';
import { extract } from './spec.ts';

const CONTEXT = 'item-text-test';
const MARKUP = 'Hunt &amp; <b>Explore</b><br>now';
const TEXT = 'Hunt & Explore\nnow';
const CELL = [0, 1];

const itemWithCell = (value: unknown): unknown[] => [[null, value]];

const validItem = {
  title: 'App',
  appId: 'com.example.app',
  url: 'https://play.google.com/store/apps/details?id=com.example.app',
  icon: 'https://icon.example/app.png',
  developer: 'Dev',
  price: 0,
  free: true,
};

describe('summarySpecs', () => {
  it.each(['description', 'shortDescription'] as const)(
    'reads the cell as plain text, markup and the %s source',
    (source) => {
      const result = extract(itemWithCell(MARKUP), summarySpecs(CELL, source), CONTEXT);

      expect(result).toEqual({ summary: TEXT, summaryHTML: MARKUP, summarySource: source });
    },
  );

  it('leaves every field undefined when the cell is missing', () => {
    const result = extract([], summarySpecs(CELL, 'shortDescription'), CONTEXT);

    expect(result).toEqual({
      summary: undefined,
      summaryHTML: undefined,
      summarySource: undefined,
    });
  });

  it('keeps an empty summary and still names its source', () => {
    const result = extract(itemWithCell(''), summarySpecs(CELL, 'description'), CONTEXT);

    expect(result).toEqual({ summary: '', summaryHTML: '', summarySource: 'description' });
  });

  it('rejects a cell that is not a string', () => {
    const extractNumber = (): unknown =>
      extract(itemWithCell(42), summarySpecs(CELL, 'description'), CONTEXT);

    expect(extractNumber).toThrow(SpecError);
    expect(extractNumber).toThrow(/summary/);
  });
});

describe('descriptionSpecs', () => {
  it('reads plain text and markup with the default readers', () => {
    const result = extract(itemWithCell(MARKUP), descriptionSpecs([CELL]), CONTEXT);

    expect(result).toEqual({ description: TEXT, descriptionHTML: MARKUP });
  });

  it('hands the cell to the given readers', () => {
    const readers = {
      text: (value: unknown) => `text:${String(value)}`,
      html: (value: unknown) => `html:${String(value)}`,
    };

    const result = extract(itemWithCell('cell'), descriptionSpecs([CELL], readers), CONTEXT);

    expect(result).toEqual({ description: 'text:cell', descriptionHTML: 'html:cell' });
  });

  it('defaults to the markup readers', () => {
    expect(MARKUP_READERS.text(MARKUP)).toBe(TEXT);
    expect(MARKUP_READERS.html(MARKUP)).toBe(MARKUP);
  });

  it('rejects a description reader output that is not a string', () => {
    const readers = { text: () => 7, html: () => 'markup' };

    expect(() => extract(itemWithCell('cell'), descriptionSpecs([CELL], readers), CONTEXT)).toThrow(
      /description/,
    );
  });
});

describe('NO_DESCRIPTION', () => {
  it('never finds a description, whatever the item holds', () => {
    const result = extract(itemWithCell(MARKUP), NO_DESCRIPTION, CONTEXT);

    expect(result).toEqual({ description: undefined, descriptionHTML: undefined });
  });
});

describe('descriptionRowSpecs', () => {
  it('reads one cell as both the summary and the description of a row', () => {
    const result = extract(itemWithCell(MARKUP), descriptionRowSpecs(CELL), CONTEXT);

    expect(result).toEqual({
      summary: TEXT,
      summaryHTML: MARKUP,
      summarySource: 'description',
      description: TEXT,
      descriptionHTML: MARKUP,
    });
  });

  it('leaves the summary and description undefined together when the cell is missing', () => {
    const result = extract([], descriptionRowSpecs(CELL), CONTEXT);

    expect(Object.values(result).every((value) => value === undefined)).toBe(true);
  });
});

describe('appItemSchema text fields', () => {
  it('accepts both summary sources', () => {
    expect(appItemSchema.safeParse({ ...validItem, summarySource: 'description' }).success).toBe(
      true,
    );
    expect(
      appItemSchema.safeParse({ ...validItem, summarySource: 'shortDescription' }).success,
    ).toBe(true);
  });

  it('rejects an unknown summary source', () => {
    expect(appItemSchema.safeParse({ ...validItem, summarySource: 'other' }).success).toBe(false);
  });

  it('rejects a description that is not a string', () => {
    expect(appItemSchema.safeParse({ ...validItem, description: 1 }).success).toBe(false);
    expect(appItemSchema.safeParse({ ...validItem, descriptionHTML: 1 }).success).toBe(false);
  });
});
