import { NotFoundError } from '../src/core/errors.ts';

export const OWNED_APP = 'com.adex77.WhereAmI';
export const TRANSLATE = 'com.google.android.apps.translate';
export const WHATSAPP = 'com.whatsapp';
export const INSTAGRAM = 'com.instagram.android';
export const MISSING_APP = 'com.adex77.definitely.not.a.real.app';
export const GOOGLE_DEV_ID = '5700313618786177705';

export const PAID_APPS = [
  'com.mojang.minecraftpe',
  'com.chucklefish.stardewvalley',
  'com.and.games505.TerrariaPaid',
  'com.robtopx.geometryjump',
  'com.humble.SlayTheSpire',
] as const;

export async function unlessDelisted<Served>(
  load: () => Promise<Served>,
): Promise<Served | undefined> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof NotFoundError) {
      return undefined;
    }
    throw error;
  }
}

export async function listedAmong<Served>(
  appIds: readonly string[],
  load: (appId: string) => Promise<Served>,
): Promise<Served[]> {
  const loaded = await Promise.all(appIds.map((appId) => unlessDelisted(() => load(appId))));
  const listed = loaded.filter((served) => served !== undefined);
  if (listed.length === 0) {
    throw new Error(`every listing of the pool answers 404: ${appIds.join(', ')}`);
  }
  return listed;
}

export async function findServed<Anchor, Served>(
  anchors: readonly Anchor[],
  probe: (anchor: Anchor) => Promise<Served | undefined>,
): Promise<Served | undefined> {
  for (const anchor of anchors) {
    const served = await unlessDelisted(() => probe(anchor));
    if (served !== undefined) {
      return served;
    }
  }
  return undefined;
}

export async function firstServed<Anchor, Served>(
  anchors: readonly Anchor[],
  probe: (anchor: Anchor) => Promise<Served | undefined>,
  exhausted: string,
): Promise<Served> {
  const served = await findServed(anchors, probe);
  if (served !== undefined) {
    return served;
  }
  const tried = anchors.map((anchor) =>
    typeof anchor === 'string' ? anchor : JSON.stringify(anchor),
  );
  throw new Error(`${exhausted} (tried ${tried.join(', ')})`);
}
