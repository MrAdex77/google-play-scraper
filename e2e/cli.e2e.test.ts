import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { appItemSchema, category, type AppItem } from '../src/index.ts';
import {
  firstServed,
  GOOGLE_DEV_ID,
  INSTAGRAM,
  MISSING_APP,
  OWNED_APP,
  TRANSLATE,
} from './anchors.ts';
import { expectAppItemsContract, expectServed } from './contracts.ts';
import { liveDescribe } from './helpers.ts';
import { REVIEW_FILTER_ANCHORS } from './reviewAnchors.ts';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

const CLI_PROCESS_TIMEOUT_MS = 30000;
const MANUAL_PAGE_SIZE = 3;

interface CliRun {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function runCliProcess(args: readonly string[]): Promise<CliRun> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['src/cli/main.ts', ...args],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: CLI_PROCESS_TIMEOUT_MS },
      (error, stdout, stderr) => {
        const exitCode = error === null ? 0 : typeof error.code === 'number' ? error.code : 1;
        resolve({ exitCode, stdout, stderr });
      },
    );
  });
}

async function runCliJson(args: readonly string[]): Promise<unknown> {
  const { exitCode, stdout } = await runCliProcess(args);
  expect(exitCode).toBe(0);
  return JSON.parse(stdout) as unknown;
}

function parseItems(output: unknown): AppItem[] {
  return z.array(appItemSchema).parse(output);
}

liveDescribe('cli', () => {
  it('app prints the app detail as JSON and exits 0', async () => {
    const { exitCode, stdout } = await runCliProcess(['app', TRANSLATE]);
    expect(exitCode).toBe(0);
    const parsed: unknown = JSON.parse(stdout);
    expect(parsed).toMatchObject({ appId: TRANSLATE });
    expect(parsed).toHaveProperty('title', expect.any(String));
    const detail = parsed as { title: string };
    expect(detail.title.length).toBeGreaterThan(0);
  });

  it('app exits 1 for a missing app and mentions not found on stderr', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['app', MISSING_APP]);
    expect(exitCode).toBe(1);
    expect(stdout).toBe('');
    expect(stderr.toLowerCase()).toContain('not found');
  });

  it('suggest prints a JSON array and exits 0', async () => {
    const { exitCode, stdout } = await runCliProcess(['suggest', 'panda', '--country', 'us']);
    expect(exitCode).toBe(0);
    const parsed: unknown = JSON.parse(stdout);
    expect(Array.isArray(parsed)).toBe(true);
    const suggestions = parsed as string[];
    expectServed(suggestions, 'cli suggest');
    for (const suggestion of suggestions) {
      expect(typeof suggestion).toBe('string');
    }
  });

  it('search accepts --num and every result carries an appId', async () => {
    const { exitCode, stdout } = await runCliProcess(['search', 'panda', '--num', '3']);
    expect(exitCode).toBe(0);
    const parsed: unknown = JSON.parse(stdout);
    expect(Array.isArray(parsed)).toBe(true);
    const results = parsed as { appId?: string }[];
    expectServed(results, 'cli search');
    for (const result of results) {
      expect(typeof result.appId).toBe('string');
    }
  });
});

liveDescribe('cli commands against live google play', () => {
  it('apps fetches a batch in order with fulfilled entries', async () => {
    const parsed = await runCliJson(['apps', `${TRANSLATE},${INSTAGRAM}`, '--concurrency', '2']);
    const entries = parsed as { appId: string; status: string; app?: { appId: string } }[];
    expect(entries.map((entry) => entry.appId)).toEqual([TRANSLATE, INSTAGRAM]);
    for (const entry of entries) {
      expect(entry.status).toBe('fulfilled');
      expect(entry.app?.appId).toBe(entry.appId);
    }
  });

  it('apps reports a missing id as rejected without failing the batch', async () => {
    const parsed = await runCliJson(['apps', `${TRANSLATE},${MISSING_APP}`]);
    const entries = parsed as { appId: string; status: string }[];
    expect(entries[0]?.status).toBe('fulfilled');
    expect(entries[1]?.status).toBe('rejected');
    expect(entries[1]?.appId).toBe(MISSING_APP);
  });

  it('list prints the top free games', async () => {
    const parsed = await runCliJson([
      'list',
      '--collection',
      'TOP_FREE',
      '--category',
      'GAME',
      '--num',
      '5',
    ]);
    const items = parseItems(parsed);
    expectServed(items, 'cli list');
    expectAppItemsContract(items, 'cli list');
    expect(items.map((item) => item.free)).toContain(true);
  });

  it('developer lists google apps for the numeric dev id', async () => {
    const parsed = await runCliJson(['developer', GOOGLE_DEV_ID, '--num', '10']);
    const items = parseItems(parsed);
    expectServed(items, 'cli developer');
    expectAppItemsContract(items, 'cli developer');
  });

  it('similar prints a JSON array', async () => {
    const parsed = await runCliJson(['similar', OWNED_APP]);
    expectAppItemsContract(parseItems(parsed), 'cli similar');
  });

  it('similar exits 1 for a missing app because it is an html surface', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['similar', MISSING_APP]);
    expect(exitCode).toBe(1);
    expect(stdout).toBe('');
    expect(stderr.toLowerCase()).toContain('not found');
  });

  it('reviews accepts --num and --sort with valid scores', async () => {
    const parsed = await runCliJson(['reviews', TRANSLATE, '--num', '5', '--sort', 'rating']);
    const result = parsed as { data: { id: string; score: number }[] };
    expectServed(result.data, 'cli reviews');
    for (const review of result.data) {
      expect(review.id.length).toBeGreaterThan(0);
      expect(review.score).toBeGreaterThanOrEqual(0);
      expect(review.score).toBeLessThanOrEqual(5);
    }
  });

  it('reviews resumes from a --token onto a different page', async () => {
    const first = (await runCliJson(['reviews', TRANSLATE, '--paginate'])) as {
      data: { id: string }[];
      nextPaginationToken: string | null;
    };
    expectServed(first.data, 'cli first page');
    expect(first.nextPaginationToken).not.toBeNull();
    const second = (await runCliJson([
      'reviews',
      TRANSLATE,
      '--paginate',
      '--token',
      first.nextPaginationToken ?? '',
    ])) as { data: { id: string }[] };
    expectServed(second.data, 'cli resumed page');
    expect(second.data[0]?.id).not.toBe(first.data[0]?.id);
  });

  it('reviews --score returns only reviews with that score', async () => {
    const scores = await firstServed(
      REVIEW_FILTER_ANCHORS,
      async (appId) => {
        const parsed = await runCliJson(['reviews', appId, '--score', '5', '--num', '5']);
        const { data } = parsed as { data: { score: number }[] };
        return data.length === 0 ? undefined : data.map((review) => review.score);
      },
      'no review filter anchor serves a five star review through the cli',
    );
    expect(new Set(scores)).toEqual(new Set([5]));
  });

  it('reviews --device and --page-size shape a manual page', async () => {
    const parsed = await runCliJson([
      'reviews',
      TRANSLATE,
      '--device',
      'tablet',
      '--page-size',
      MANUAL_PAGE_SIZE.toString(),
      '--paginate',
    ]);
    const result = parsed as { data: { id: string }[]; nextPaginationToken: string | null };
    expect(Array.isArray(result.data)).toBe(true);
    const token = result.nextPaginationToken;
    expect(token === null || typeof token === 'string').toBe(true);
  });

  it('reviews rejects an out of range --score with usage code 2', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess([
      'reviews',
      TRANSLATE,
      '--score',
      '9',
    ]);
    expect(exitCode).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('score must be one of 1, 2, 3, 4, 5');
  });

  it('permissions --short prints plain permission strings', async () => {
    const parsed = await runCliJson(['permissions', TRANSLATE, '--short']);
    const names = parsed as string[];
    expectServed(names, 'cli short permissions');
    for (const name of names) {
      expect(typeof name).toBe('string');
      expect(name.length).toBeGreaterThan(0);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it('permissions prints the group of every entry', async () => {
    const parsed = await runCliJson(['permissions', TRANSLATE]);
    const entries = parsed as { permission: string; group: string }[];
    expectServed(entries, 'cli permissions');
    for (const entry of entries) {
      expect(entry.group.length).toBeGreaterThan(0);
    }
  });

  it('permissions prints an empty array for a missing app and exits 0', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['permissions', MISSING_APP]);
    expect(exitCode).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(stdout)).toEqual([]);
  });

  it('data-safety reports collected data and a privacy policy url', async () => {
    const parsed = await runCliJson(['data-safety', TRANSLATE]);
    const report = parsed as {
      collectedData: { data: string }[];
      securityPractices: { practice: string }[];
      privacyPolicyUrl?: string;
    };
    expectServed(report.collectedData, 'cli collected data');
    expectServed(report.securityPractices, 'cli security practices');
    expect(report.privacyPolicyUrl?.startsWith('http')).toBe(true);
  });

  it('data-safety prints an empty report for a missing app and exits 0', async () => {
    const parsed = await runCliJson(['data-safety', MISSING_APP]);
    const report = parsed as Record<string, unknown>;
    expect(report.sharedData).toEqual([]);
    expect(report.collectedData).toEqual([]);
    expect(report.securityPractices).toEqual([]);
    expect(report).not.toHaveProperty('privacyPolicyUrl');
  });

  it('data-safety prints an empty report for a missing app in a non english language', async () => {
    const parsed = await runCliJson(['data-safety', MISSING_APP, '--lang', 'pt']);
    const report = parsed as Record<string, unknown>;
    expect(report.sharedData).toEqual([]);
    expect(report.collectedData).toEqual([]);
    expect(report.securityPractices).toEqual([]);
    expect(report).not.toHaveProperty('privacyPolicyUrl');
  });

  it('categories prints exactly the category taxonomy constant', async () => {
    const parsed = await runCliJson(['categories']);

    expect(parsed).toEqual(Object.values(category));
  });

  it('availability reports the canonical app available in us and pl', async () => {
    const parsed = await runCliJson([
      'availability',
      OWNED_APP,
      '--countries',
      'us,PL',
      '--concurrency',
      '2',
    ]);
    const result = parsed as {
      appId: string;
      countries: Record<string, { status: string } | undefined>;
    };
    expect(result.appId).toBe(OWNED_APP);
    expect(result.countries.us?.status).toBe('available');
    expect(result.countries.pl?.status).toBe('available');
  });

  it('app honors --lang and --country', async () => {
    const parsed = await runCliJson(['app', TRANSLATE, '--lang', 'de', '--country', 'de']);
    const detail = parsed as { appId: string; title: string };
    expect(detail.appId).toBe(TRANSLATE);
    expect(detail.title.length).toBeGreaterThan(0);
  });

  it('search --full-detail returns results carrying full app fields', async () => {
    const parsed = await runCliJson(['search', 'panda', '--num', '1', '--full-detail']);
    const results = parsed as { appId: string; description?: string }[];
    expectServed(results, 'cli full detail search');
    expect(results[0]?.appId.length).toBeGreaterThan(0);
    expect(results[0]?.description?.length).toBeGreaterThan(0);
  });
});

describe('cli process contract', () => {
  it('--help exits 0 and lists the commands', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['--help']);
    expect(exitCode).toBe(0);
    expect(stderr).toBe('');
    for (const name of ['app', 'search', 'reviews', 'availability', 'data-safety']) {
      expect(stdout).toContain(name);
    }
  });

  it('--version exits 0 and prints the package version', async () => {
    const raw = await readFile(new URL('../package.json', import.meta.url), 'utf8');
    const { version } = JSON.parse(raw) as { version: string };
    const { exitCode, stdout } = await runCliProcess(['--version']);
    expect(exitCode).toBe(0);
    expect(stdout).toBe(`${version}\n`);
  });

  it('an unknown command exits 2 and prints usage on stderr', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['frobnicate']);
    expect(exitCode).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('unknown command "frobnicate"');
    expect(stderr).toContain('Usage: google-play-scraper <command>');
  });

  it('an unknown flag exits 2 and prints the command usage', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['app', 'com.example', '--nope']);
    expect(exitCode).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('Usage: google-play-scraper app <appId>');
  });

  it('a missing required positional exits 2 without touching the network', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['app']);
    expect(exitCode).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('missing required argument');
  });

  it('a garbage --num exits 2 with the validation message', async () => {
    const { exitCode, stdout, stderr } = await runCliProcess(['search', 'panda', '--num', 'abc']);
    expect(exitCode).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('num');
  });

  it('a missing --countries exits 2 with the usage line', async () => {
    const { exitCode, stderr } = await runCliProcess(['availability', 'com.example']);
    expect(exitCode).toBe(2);
    expect(stderr).toContain('--countries is required');
    expect(stderr).toContain('Usage: google-play-scraper availability <appId>');
  });
});
