/**
 * ギャンブル系の特技（ダイス・スロット）の抽選。画面（スロットの目押し）とサーバー（戦闘）で同じ計算をする
 *
 * ダイス: 出目ごとの出やすさ（weight × パッシブの %）で 1 つ。出る特技は、個体の表 → 特技エディタの「設定しないとき」の順
 * スロット: リールは絵柄を count 個ずつ並べたもの（並びは戦闘ごとの種で決まる）。1 秒に speed 個ずつ進み、
 *           止めた時刻の絵柄が出る。全部のリールで同じ絵柄なら、その絵柄の特技（威力・付与率は powerRate・chanceRate %）。
 *           揃わなければ外れの候補から weight の比率で 1 つ
 */

import { seededRandom } from "./fishing";

/**
 * ダイスの出目。powerRate・chanceRate: 出た特技の威力・付与率（%。なければ 100）。
 * locked: 特技エディタの特技に固定（個体のダイスの表で変えられない）
 */
export type DiceFace = { face: number; weight: number; skillId: number | null; powerRate?: number; chanceRate?: number; locked?: boolean };
/**
 * imagePath: 絵柄の画像（Images バケットのパス。なければ label の文字を出す）。
 * powerRate・chanceRate: この絵柄が揃ったときの威力・付与率（%。スロットの「揃ったとき」の % にさらに掛ける。なければ 100）
 */
export type SlotSymbol = {
  id: number;
  name: string;
  label: string;
  color: string | null;
  imagePath?: string | null;
  count: number;
  skillId: number | null;
  powerRate?: number;
  chanceRate?: number;
};

/** ダイスの出目で出る特技（固定の出目は特技エディタの特技、そうでなければ 個体の表 → 特技エディタ） */
export function diceFaceSkill(face: DiceFace | undefined, diceTable?: Record<string, number>): number | null {
  if (!face) return null;
  if (face.locked) return face.skillId;
  return diceTable?.[String(face.face)] ?? face.skillId;
}

/** 出目の威力・付与率（%） */
export const faceBoost = (f: DiceFace | undefined) => ({ power: f?.powerRate ?? 100, chance: f?.chanceRate ?? 100 });
/** 絵柄が揃ったときの威力・付与率（%）: スロットの「揃ったとき」× 絵柄の % */
export const symbolBoost = (spec: { powerRate: number; chanceRate: number }, sym: SlotSymbol | undefined) => ({
  power: (spec.powerRate * (sym?.powerRate ?? 100)) / 100,
  chance: (spec.chanceRate * (sym?.chanceRate ?? 100)) / 100,
});

export type GambleSpec =
  | { kind: "dice"; faces: DiceFace[] }
  | {
      kind: "slot";
      reels: number;
      /** 1 秒に進む絵柄の数 */
      speed: number;
      /** 揃ったときの威力・付与率（%） */
      powerRate: number;
      chanceRate: number;
      symbols: SlotSymbol[];
      miss: { skillId: number; weight: number }[];
    };

/** パッシブ特技の効果（skillId が null なら、すべてのダイス / スロットの特技） */
export type GambleMods = {
  dice?: { skillId: number | null; face: number; percent: number }[];
  symbols?: { skillId: number | null; symbolId: number; count: number }[];
  speed?: { skillId: number | null; percent: number }[];
};

const forSkill = <T extends { skillId: number | null }>(list: T[] | undefined, skillId: number) =>
  (list ?? []).filter((m) => m.skillId === null || m.skillId === skillId);

// ---------------------------------------------------------------- ダイス

/** 出目ごとの出やすさ（パッシブの % を足して掛ける。0 より下がらない） */
export function diceWeights(skillId: number, faces: DiceFace[], mods?: GambleMods): { face: number; weight: number }[] {
  const ms = forSkill(mods?.dice, skillId);
  return faces.map((f) => {
    const pct = ms.filter((m) => m.face === f.face).reduce((s, m) => s + m.percent, 0);
    return { face: f.face, weight: Math.max(0, f.weight * (1 + pct / 100)) };
  });
}

/** ダイスを振る（出やすさがすべて 0 なら、どれも同じ） */
export function rollDice(skillId: number, faces: DiceFace[], mods: GambleMods | undefined, random: () => number): number {
  const ws = diceWeights(skillId, faces, mods);
  const total = ws.reduce((s, w) => s + w.weight, 0);
  if (ws.length === 0) return 1;
  if (total <= 0) return ws[Math.floor(random() * ws.length)].face;
  let r = random() * total;
  for (const w of ws) {
    r -= w.weight;
    if (r < 0) return w.face;
  }
  return ws[ws.length - 1].face;
}

// ---------------------------------------------------------------- スロット

/** 1 本のリールに並ぶ絵柄の数（パッシブで増える。0 より少なくはならない） */
export function symbolCounts(skillId: number, symbols: SlotSymbol[], mods?: GambleMods): { id: number; count: number }[] {
  const ms = forSkill(mods?.symbols, skillId);
  return symbols.map((s) => ({ id: s.id, count: Math.max(0, s.count + ms.filter((m) => m.symbolId === s.id).reduce((n, m) => n + m.count, 0)) }));
}

/** リールの速さ（1 秒に進む絵柄の数。パッシブの % を足して掛ける。最低 0.5） */
export function slotSpeed(skillId: number, speed: number, mods?: GambleMods): number {
  const pct = forSkill(mods?.speed, skillId).reduce((s, m) => s + m.percent, 0);
  return Math.max(0.5, speed * (1 + pct / 100));
}

/** 文字列・数字から 32 ビットの種を作る */
function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261 >>> 0;
  for (const ch of parts.join("|")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** リール reel（0 から）の並び（絵柄の id の並び。戦闘の種・特技ごとに決まる） */
export function reelStrip(seed: number, skillId: number, reel: number, counts: { id: number; count: number }[]): number[] {
  const strip = counts.flatMap((c) => Array.from({ length: c.count }, () => c.id));
  const random = seededRandom(hashSeed(seed, skillId, reel));
  for (let i = strip.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [strip[i], strip[j]] = [strip[j], strip[i]];
  }
  return strip;
}

/** 回し始めたときの位置（ターン・使うモンスターごとに決まる） */
export function reelOffset(seed: number, turn: number, actor: string, reel: number, length: number): number {
  if (length <= 0) return 0;
  return seededRandom(hashSeed(seed, turn, actor, reel, "offset"))() * length;
}

/** 回し始めてから t ミリ秒の位置（小数。整数部分が真ん中に見えている絵柄） */
export function reelPosition(offset: number, speed: number, t: number, length: number): number {
  if (length <= 0) return 0;
  const p = (offset + (Math.max(0, t) * speed) / 1000) % length;
  return p < 0 ? p + length : p;
}

/** 止めた時刻の記録が使えるか（リールの数だけ・順番に・1 分以内） */
export function validStops(stops: unknown, reels: number): stops is number[] {
  if (!Array.isArray(stops) || stops.length !== reels) return false;
  let prev = 0;
  for (const t of stops) {
    if (typeof t !== "number" || !Number.isFinite(t) || t < prev || t > 60000) return false;
    prev = t;
  }
  return true;
}

/**
 * スロットを回して止める。stops（回し始めてからのミリ秒）が使えなければ、ランダムに止める（オート・AI）。
 * 出た絵柄の id（リールの順）を返す
 */
export function spinSlot(
  spec: Extract<GambleSpec, { kind: "slot" }>,
  skillId: number,
  ctx: { seed: number; turn: number; actor: string; mods?: GambleMods },
  stops: number[] | null | undefined,
  random: () => number,
): number[] {
  const counts = symbolCounts(skillId, spec.symbols, ctx.mods);
  const speed = slotSpeed(skillId, spec.speed, ctx.mods);
  const useStops = validStops(stops, spec.reels);
  return Array.from({ length: spec.reels }, (_, reel) => {
    const strip = reelStrip(ctx.seed, skillId, reel, counts);
    if (strip.length === 0) return -1;
    const i = useStops
      ? Math.floor(reelPosition(reelOffset(ctx.seed, ctx.turn, ctx.actor, reel, strip.length), speed, stops![reel], strip.length))
      : Math.floor(random() * strip.length);
    return strip[Math.min(strip.length - 1, i)];
  });
}

/** 全部のリールで同じ絵柄なら、その絵柄 */
export function matchedSymbol(result: number[]): number | null {
  return result.length > 0 && result[0] >= 0 && result.every((x) => x === result[0]) ? result[0] : null;
}

/** 外れの特技を選ぶ */
export function pickMiss(miss: { skillId: number; weight: number }[], random: () => number): number | null {
  const total = miss.reduce((s, m) => s + Math.max(0, m.weight), 0);
  if (miss.length === 0) return null;
  if (total <= 0) return miss[Math.floor(random() * miss.length)].skillId;
  let r = random() * total;
  for (const m of miss) {
    r -= Math.max(0, m.weight);
    if (r < 0) return m.skillId;
  }
  return miss[miss.length - 1].skillId;
}

/**
 * 出る特技とその確率（ランダムに止めたとき・自動の行動の見込みに使う）。
 * boost: 威力・付与率（%。ダイスは出目の %、スロットで揃ったときは「揃ったとき」× 絵柄の %）
 */
export function gambleOutcomes(
  skillId: number,
  spec: GambleSpec,
  mods: GambleMods | undefined,
  diceTable?: Record<string, number>,
): { skillId: number | null; p: number; boost?: { power: number; chance: number } }[] {
  if (spec.kind === "dice") {
    const ws = diceWeights(skillId, spec.faces, mods);
    const total = ws.reduce((s, w) => s + w.weight, 0);
    return spec.faces.map((f, i) => ({
      skillId: diceFaceSkill(f, diceTable),
      p: total > 0 ? ws[i].weight / total : 1 / spec.faces.length,
      boost: faceBoost(f),
    }));
  }
  const counts = symbolCounts(skillId, spec.symbols, mods);
  const len = counts.reduce((s, c) => s + c.count, 0);
  if (len === 0) return [];
  const hits = spec.symbols.map((s, i) => ({
    skillId: s.skillId,
    p: Math.pow(counts[i].count / len, spec.reels),
    boost: symbolBoost(spec, s),
  }));
  const missP = Math.max(0, 1 - hits.reduce((s, h) => s + h.p, 0));
  const total = spec.miss.reduce((s, m) => s + Math.max(0, m.weight), 0);
  const misses = spec.miss.map((m) => ({
    skillId: m.skillId,
    p: missP * (total > 0 ? Math.max(0, m.weight) / total : 1 / spec.miss.length),
  }));
  return [...hits, ...misses];
}
