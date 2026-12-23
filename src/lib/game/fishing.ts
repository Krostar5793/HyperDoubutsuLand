/**
 * 釣りのミニゲーム（画面とサーバーで同じ計算をする）
 *
 *   1. 待ち: ウキが沈むまで waitMs（2〜6 秒。サーバーが決める）
 *   2. アタリ合わせ: 沈んでから hookMs 以内に「合わせる」。早すぎ・遅すぎは逃げられる
 *   3. ファイト（難しさ 3 以上）: 押している間はリールを巻く（テンションが上がり、魚の体力が減る）。
 *      離すとテンションが下がり、魚の体力が少し戻る。魚がときどき暴れてテンションが跳ねる（押していると大きく跳ねる）。
 *      テンションが 100 に届くと糸が切れ、制限時間までに体力を 0 にできなければ逃げられる。
 *      暴れる時刻は乱数の種（seed）から決まるので、押した・離した時刻の記録からサーバーが同じ結果を計算し直せる
 */

export type FishDifficulty = 1 | 2 | 3 | 4 | 5;

export type FightSpec = {
  /** 制限時間（ミリ秒） */
  durationMs: number;
  /** 魚の体力（巻き続けた秒数で減る） */
  stamina: number;
  /** 暴れる間隔（ミリ秒） */
  thrashMinMs: number;
  thrashMaxMs: number;
  /** 暴れたときにテンションが跳ねる量（押していると 1.5 倍） */
  thrashPower: number;
};

export type FishLevel = {
  /** アタリの受付（ミリ秒） */
  hookMs: number;
  fight: FightSpec | null;
  /** 探索スキップで釣れる確率（%） */
  skipRate: number;
};

export const FISH_LEVELS: Record<FishDifficulty, FishLevel> = {
  1: { hookMs: 1000, fight: null, skipRate: 95 },
  2: { hookMs: 800, fight: null, skipRate: 85 },
  3: { hookMs: 650, fight: { durationMs: 8000, stamina: 3, thrashMinMs: 1600, thrashMaxMs: 2600, thrashPower: 22 }, skipRate: 65 },
  4: { hookMs: 550, fight: { durationMs: 10000, stamina: 4, thrashMinMs: 1300, thrashMaxMs: 2200, thrashPower: 26 }, skipRate: 45 },
  5: { hookMs: 450, fight: { durationMs: 12000, stamina: 4.3, thrashMinMs: 1100, thrashMaxMs: 1900, thrashPower: 30 }, skipRate: 25 },
};

export const FISH_DIFFICULTY_NAMES: Record<FishDifficulty, string> = {
  1: "1（かんたん）",
  2: "2",
  3: "3（ファイトあり）",
  4: "4",
  5: "5（ヌシ級）",
};

export const toDifficulty = (n: unknown): FishDifficulty => {
  const v = Math.round(Number(n));
  return (v >= 1 && v <= 5 ? v : 1) as FishDifficulty;
};

/** ウキが沈むまでの時間の範囲（ミリ秒） */
export const FISH_WAIT_MIN = 2000;
export const FISH_WAIT_MAX = 6000;

/** 1 コマの長さ（ミリ秒）。ファイトはこの刻みで計算する */
export const FIGHT_TICK = 50;
/** テンション: はじめ・切れる値・巻くと上がる速さ / 離すと下がる速さ（1 秒あたり） */
const TENSION_START = 30;
export const TENSION_MAX = 100;
const TENSION_UP = 32;
const TENSION_DOWN = 55;
/** 離している間に魚の体力が戻る速さ（1 秒あたり） */
const STAMINA_REGEN = 0.15;
/** 暴れる前に、画面に「！」を出す時間（ミリ秒） */
export const THRASH_WARN_MS = 450;

/** 乱数の種から、決まった並びの乱数を作る（mulberry32） */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 魚が暴れる時刻（ファイトの始まりからのミリ秒） */
export function thrashTimes(spec: FightSpec, seed: number): number[] {
  const random = seededRandom(seed);
  const times: number[] = [];
  let t = 0;
  for (;;) {
    t += spec.thrashMinMs + Math.floor(random() * (spec.thrashMaxMs - spec.thrashMinMs));
    if (t >= spec.durationMs) return times;
    // コマの刻みにそろえる（画面とサーバーで同じコマに起きるように）
    times.push(Math.round(t / FIGHT_TICK) * FIGHT_TICK);
  }
}

/** 押した・離した記録（t: ファイトの始まりからのミリ秒） */
export type FightInput = { t: number; down: boolean };

export type FightState = {
  /** 経過したコマ数 */
  tick: number;
  tension: number;
  /** 魚の体力（0〜spec.stamina） */
  stamina: number;
  /** 直前のコマで暴れた */
  thrashed: boolean;
  result: "ongoing" | "caught" | "snapped" | "escaped";
};

export function startFight(spec: FightSpec): FightState {
  return { tick: 0, tension: TENSION_START, stamina: spec.stamina, thrashed: false, result: "ongoing" };
}

/** 1 コマ進める（holding: このコマの間、押しているか） */
export function stepFight(spec: FightSpec, thrashes: number[], s: FightState, holding: boolean): FightState {
  if (s.result !== "ongoing") return s;
  const dt = FIGHT_TICK / 1000;
  const tick = s.tick + 1;
  const now = tick * FIGHT_TICK;
  let tension = s.tension + (holding ? TENSION_UP : -TENSION_DOWN) * dt;
  let stamina = holding ? s.stamina - dt : Math.min(spec.stamina, s.stamina + STAMINA_REGEN * dt);
  const thrashed = thrashes.includes(now);
  if (thrashed) tension += spec.thrashPower * (holding ? 1.5 : 1);
  tension = Math.max(0, tension);
  // 小数の誤差で画面とサーバーがずれないように、細かい桁は丸める
  tension = Math.round(tension * 1000) / 1000;
  stamina = Math.round(stamina * 1000) / 1000;
  let result: FightState["result"] = "ongoing";
  if (tension >= TENSION_MAX) result = "snapped";
  else if (stamina <= 0) result = "caught";
  else if (now >= spec.durationMs) result = "escaped";
  return { tick, tension: Math.min(TENSION_MAX, tension), stamina: Math.max(0, stamina), thrashed, result };
}

/** そのコマの間に押しているか（記録のうち、コマの始まりまでの最後の操作） */
export function holdingAt(inputs: FightInput[], tick: number): boolean {
  const start = tick * FIGHT_TICK;
  let down = false;
  for (const i of inputs) {
    if (i.t > start) break;
    down = i.down;
  }
  return down;
}

/** 記録から、ファイトを最後まで計算する（サーバーの確認用） */
export function simulateFight(spec: FightSpec, seed: number, inputs: FightInput[]): FightState {
  const sorted = [...inputs].filter((i) => Number.isFinite(i.t) && i.t >= 0).sort((a, b) => a.t - b.t);
  const thrashes = thrashTimes(spec, seed);
  let s = startFight(spec);
  while (s.result === "ongoing") s = stepFight(spec, thrashes, s, holdingAt(sorted, s.tick));
  return s;
}
