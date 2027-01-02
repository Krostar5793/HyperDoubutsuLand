import { accuracyBonus, chanceBonus, critBonus, statusDamageRate, hitSpecOf, stepResist, modifiedMpCost, modifiedPower, powerRate, rollCount, type CountSpec, type SkillMod } from "./passives";
import { resolveHit, type Combatant } from "./hit";
import { DEFAULT_RANK_TABLE, getRank, type RankTable } from "./ranks";
import { DEFAULT_RESISTANCE_TABLE, type ResistanceLevelCode, type ResistanceTable } from "./resistance";
import type { Stat, Stats } from "./growth";
import { normalizeLayout } from "./formation";
import { diceFaceSkill, faceBoost, gambleOutcomes, matchedSymbol, pickMiss, rollDice, spinSlot, symbolBoost, type GambleMods, type GambleSpec } from "./gamble";

/**
 * ターン制コマンドバトルの計算（サーバー側で使う純粋な関数）
 *
 *   ・毎ターン、場に出ている味方全員のコマンドを受け取り、敵のコマンドを決め、
 *     交代・防御 → アイテム → それ以外（素早さ順）の順に行動する
 *   ・ダメージ = a² / (a + 防御) × 0.7（a = 攻撃ステータス × 威力/100）× 威力増減 × 被ダメージ増減 × 0.95〜1.05
 *               × 会心 1.5（5%）× 防御中 0.5 × 属性耐性（反射・とばっちりを含む）。最低 1、1 ヒット最大 999
 *   ・ステータスダウン: 1 段階 20%、最大 4 段階。戦闘が終わるまで続く
 *   ・場の味方が倒れたら、スタンバイ（枠の小さい順）が自動で入る。全員倒れたら負け
 */

export const BATTLE = {
  critRate: 0.05,
  critMultiplier: 1.5,
  defendMultiplier: 0.5,
  /**
   * ダメージの式: 攻撃 × 攻撃 ÷ (攻撃 + 防御) × damageScale（攻撃 = 使い手のステータス × 威力 ÷ 100）。
   * 攻撃と防御の取り合いで、防御が上がるほどなめらかに減り、ダメージは攻撃 × damageScale を超えない。
   * 同じくらいの強さどうしで 4〜6 回で倒れるくらい
   */
  damageScale: 0.7,
  /** 1 ヒットあたりのダメージの上限（会心・属性などをすべてかけたあと） */
  maxDamagePerHit: 999,
  /** 行動順を決める素早さの揺れ（0.25 なら ±25%） */
  variance: 0.25,
  /** ダメージ・回復量の揺れ（0.05 なら ±5%）。乱数に頼りすぎないよう小さめ */
  amountVariance: 0.05,
  /** 1 段階で下がる割合（%）。ステータスアップも 1 段階でこの割合だけ上がる */
  downPercentPerStage: 20,
  maxDownStages: 4,
  maxUpStages: 4,
  /** 特技のステータスアップ（%）の上限。同じステータスに重ねると足し算で、ここまで */
  maxBuffPercent: 100,
  /**
   * 経験値: 敵 1 体あたり baseExp × expGrowth^(Lv-1) × ランク係数 × 種族の倍率。
   * 必要経験値（1 レベルごとに 1.1 倍）とほぼ同じ割合で増えるので、
   * 近いレベルの敵と戦えば、Lv1 桁は 1〜2 回、Lv30 で 2〜3 回、Lv50 で 4 回前後でレベルが上がる
   */
  baseExp: 25,
  expGrowth: 1.08,
  /** スタンバイ（場に出ていない生存者）が受け取る割合 */
  standbyExpRate: 0.5,
  fieldSize: 4,
  /** 味方の場に出られるサイズの合計 */
  fieldCapacity: 4,
} as const;

export type DownStat = "atk" | "def" | "int" | "spd";
export const DOWN_STATS: DownStat[] = ["atk", "def", "int", "spd"];

/**
 * 戦闘で使うアイテムの効果（サーバーが DB のアイテムから作る。画面から送られた値は使わない）
 *   target: one（1 体を選ぶ）/ all（場の味方全員）
 */
export type ItemEffect =
  | { kind: "recruit_boost"; multiplier: number }
  | { kind: "heal_hp" | "heal_mp"; amount: number; mode: "fixed" | "percent"; target: "one" | "all" }
  | { kind: "stat_up"; stat: DownStat; stages: number; turns: number; target: "one" | "all" }
  | { kind: "cure"; target: "one" | "all" };

/** そのアイテムで選ぶ対象（enemy: 敵 1 体 / ally: 味方 1 体 / none: 選ばない＝味方全員） */
export function itemTargetSide(e: ItemEffect): "enemy" | "ally" | "none" {
  if (e.kind === "recruit_boost") return "enemy";
  return e.target === "all" ? "none" : "ally";
}

/** 特技が参照するステータス（level はレベル） */
export type SkillStat = Stat | "level";

/** 参照するステータスが from〜to のとき、基礎ダメージ（回復量）が min〜max（間はまっすぐ） */
export type StatCurvePoint = { from: number; to: number; min: number; max: number };
export type StatCurve = StatCurvePoint[];

/**
 * ステータスの値 → 基礎ダメージ（回復量）。区間の中はまっすぐ変わる。
 * 一番下の区間より下なら その min、区間と区間のすき間や一番上より上なら 手前の区間の max（端の値で止める）
 */
export function statCurveValue(curve: StatCurve, value: number): number {
  const segs = curve.filter((c) => Number.isFinite(c.from) && Number.isFinite(c.to)).slice().sort((a, b) => a.from - b.from);
  if (segs.length === 0) return 0;
  if (value <= segs[0].from) return segs[0].min;
  let result = segs[0].min;
  for (const c of segs) {
    if (value < c.from) break;
    if (value >= c.to) {
      result = c.max;
      continue;
    }
    return c.min + ((c.max - c.min) * (value - c.from)) / (c.to - c.from);
  }
  return result;
}

/** 相手の状態異常によるダメージの倍率（statusBonus のうち、相手がかかっているものを掛け算） */
export function statusBonusRate(skill: Pick<SkillDef, "statusBonus">, target: Pick<Fighter, "ailments">): number {
  return (skill.statusBonus ?? []).reduce((r, b) => (target.ailments?.[String(b.statusId)] ? (r * Math.max(0, b.percent)) / 100 : r), 1);
}

/** 状態異常の相手へのダメージの倍率: 特技の倍率 × 使い手のパッシブ特技・装備の倍率 */
function statusRateOf(actor: Fighter, target: Fighter, skill: SkillDef): number {
  return statusBonusRate(skill, target) * statusDamageRate(actor.skillMods, skill, target.ailments);
}

/** 特技の基礎の量: 区間があればそこから、なければ ステータス × 威力 ÷ 100（回復）。攻撃は baseDamage を使う */
const hasCurve = (skill: SkillDef) => (skill.statCurve?.length ?? 0) > 0;

/** everyone: 場にいる敵味方の全員（使った本人も含む） */
export type SkillTarget = "enemy" | "all_enemies" | "ally" | "all_allies" | "self" | "everyone";

export type SkillDef = {
  id: number;
  name: string;
  category: "attack" | "heal" | "support" | "passive";
  attack_stat: SkillStat;
  defense_stat: SkillStat;
  power: number;
  /** ステータスの値に応じた基礎ダメージ（回復量）の区間。あれば威力と防御は使わない（statCurveValue） */
  statCurve?: StatCurve | null;
  /** 相手がこの状態異常にかかっていれば、最終的なダメージに percent %（150 なら 1.5 倍）をかける（複数なら掛け算） */
  statusBonus?: { statusId: number; percent: number }[] | null;
  /** HP・MP を参照するとき: null なら今の値（減ると弱くなる）、数字なら最大値 × その % */
  statRefPercent?: number | null;
  mp_cost: number;
  target: SkillTarget;
  accuracy: number;
  element_id: number | null;
  effects: { status_effect_id: number; chance: number }[];
  /** ステータスアップ・デバフ解除（昔の戦闘のデータにはない） */
  buffs?: SkillBuff[];
  /** ヒット数（最小〜最大・追加の確率）。なければ 1 回 */
  hits?: CountSpec | null;
  /** true なら特技のヒット数だけを使う（パッシブ特技の複数回ヒットはかけない） */
  hitsOnly?: boolean;
  /** 会心率（%）。なければ BATTLE.critRate */
  critRate?: number | null;
  /** 特技のタイプ（Skill_Types.id）。なければタイプなし */
  typeId?: number | null;
  /** 使った本人（自分）への効果。相手への効果がすべて終わったあとに 1 回だけ（条件は self.condition） */
  self?: SelfEffects;
  /** 吸収: 相手に与えたダメージのこの % だけ、自分の HP を回復する（1 回使うごとに合計して 1 回） */
  drainPercent?: number | null;
  /** 攻撃の特技: 身代わりを無視して、狙った相手に当たる */
  ignoreSubstitute?: boolean;
  /** 行動の素早さの補正（%。+50 なら素早さ 1.5 倍で順番を決める）。あればパッシブの補正（Fighter.actionSpeed）は使わない */
  speedMod?: number | null;
  /** ダイス・スロット: 使うと、出目・揃った絵柄で決まる特技が出る（出た特技の MP は払わない。gamble.ts） */
  gamble?: GambleSpec | null;
  /**
   * 蘇生（回復の特技で、対象が味方 1 体・味方全体のとき）: 対象は倒れた味方（場から外れたものも）で、
   * chance % の確率で、最大 HP の hpPercent % で生き返る。回復量（威力）は使わない。
   * 場にいたものはその場で起き上がり、場から外れていたものはスタンバイに戻る
   */
  revive?: { chance: number; hpPercent: number } | null;
};

/**
 * 自分への効果
 *   faint    : 使ったあと倒れる（自爆）
 *   hpPercent: 最大 HP のこの % だけ HP が増える（マイナスで減る。反動など）
 *   effects  : 自分にかける状態異常（耐性・反射はなし。chance の確率）
 *   buffs    : 自分にかけるステータスアップ・デバフ解除
 */
export type SelfEffects = {
  /** 起こる条件: いつも / 1 体にでも当たったとき / 1 体にも当たらなかったとき（なければ いつも） */
  condition?: "always" | "hit" | "miss";
  faint?: boolean;
  hpPercent?: number | null;
  effects?: { status_effect_id: number; chance: number }[];
  buffs?: SkillBuff[];
};

/**
 * ○○ブレイク（パッシブ特技・装備）: 自分の特技・攻撃で相手に判定するとき、相手の耐性を stages 段階低くして判定する。
 * kind ごとに id（属性・状態異常・特技のタイプの id。null ならその種類すべて）。いくつも当てはまれば足し算
 */
export type ResistBreak = { kind: "element" | "status" | "type"; id: number | null; stages: number };

/** actor のブレイクで、f のその耐性を下げる段階（自分自身には効かない） */
export function breakOf(
  actor: Pick<Fighter, "key" | "breaks"> | undefined,
  f: Pick<Fighter, "key">,
  kind: ResistBreak["kind"],
  id: number | string | null | undefined,
): number {
  if (!actor?.breaks?.length || actor.key === f.key || id === null || id === undefined) return 0;
  return actor.breaks.filter((b) => b.kind === kind && (b.id === null || String(b.id) === String(id))).reduce((n, b) => n + b.stages, 0);
}

/**
 * 特技のタイプへの耐性の倍率（ダメージと、ステータスダウンの付与率にかける）。タイプなしなら 1。
 * 段階は 弱点・普通・耐性・適応・無効（倍率は Resistance_Levels）
 */
export function typeFactor(
  s: Pick<BattleState, "resistance" | "statusEffects">,
  target: Pick<Fighter, "typeResist" | "ailments" | "key" | "resistOver">,
  skill: SkillDef,
  /** 使う側（タイプブレイクのぶん下げる） */
  actor?: Pick<Fighter, "key" | "breaks">,
): number {
  if (skill.typeId === null || skill.typeId === undefined) return 1;
  const t = String(skill.typeId);
  const level = shiftResist(target.typeResist?.[t] ?? "normal", resistShiftOf(s, target) - breakOf(actor, target, "type", skill.typeId), target.resistOver?.type?.[t]);
  const r = s.resistance[level];
  return r && r.effect === "damage" ? r.multiplier : 1;
}

/** その特技のタイプへの耐性（耐性低下込み）。タイプなしなら null */
export function typeLevelOf(
  s: Pick<BattleState, "statusEffects">,
  target: Pick<Fighter, "typeResist" | "ailments" | "key" | "resistOver">,
  skill: Pick<SkillDef, "typeId">,
  /** 使う側（タイプブレイクのぶん下げる） */
  actor?: Pick<Fighter, "key" | "breaks">,
): ResistanceLevelCode | null {
  if (skill.typeId === null || skill.typeId === undefined) return null;
  const t = String(skill.typeId);
  return shiftResist(target.typeResist?.[t] ?? "normal", resistShiftOf(s, target) - breakOf(actor, target, "type", skill.typeId), target.resistOver?.type?.[t]);
}

/** 特技のタイプが吸収・反射なら、属性・状態異常の耐性より優先する（等倍で吸収・反射） */
const typeOverrides = (level: ResistanceLevelCode | null): level is "absorb" | "reflect" => level === "absorb" || level === "reflect";

/** かかっている状態異常のうち、その種類のもの（定義と残り） */
export function ailmentsOf(s: Pick<BattleState, "statusEffects">, f: Pick<Fighter, "ailments">, kind: AilmentKind) {
  return Object.entries(f.ailments ?? {}).flatMap(([id, a]) => {
    const def = s.statusEffects[id];
    return def && def.effect_type === kind ? [{ id, def, a }] : [];
  });
}
export const hasAilment = (s: Pick<BattleState, "statusEffects">, f: Pick<Fighter, "ailments">, kind: AilmentKind) =>
  ailmentsOf(s, f, kind).length > 0;

/** 耐性低下の段階（合計。4 段階まで） */
export function resistDownOf(s: Pick<BattleState, "statusEffects">, f: Pick<Fighter, "ailments">): number {
  return Math.min(BATTLE.maxDownStages, ailmentsOf(s, f, "resist_down").reduce((n, x) => n + (x.a.stages ?? 0), 0));
}

/** 耐性アップの段階（合計。4 段階まで） */
export function resistUpOf(s: Pick<BattleState, "statusEffects">, f: Pick<Fighter, "ailments">): number {
  return Math.min(BATTLE.maxDownStages, ailmentsOf(s, f, "resist_up").reduce((n, x) => n + (x.a.stages ?? 0), 0));
}

/** 耐性の上げ下げ（耐性アップ − 耐性低下。正なら上がる） */
export const resistShiftOf = (s: Pick<BattleState, "statusEffects">, f: Pick<Fighter, "ailments">): number => resistUpOf(s, f) - resistDownOf(s, f);

/** タイプ封印で使えない特技か（特技のタイプが封印されている） */
export function typeSealOf(
  s: Pick<BattleState, "statusEffects" | "barrier">,
  f: Pick<Fighter, "ailments">,
  skill: Pick<SkillDef, "typeId">,
): { def: { name: string }; field?: boolean } | undefined {
  if (skill.typeId == null) return undefined;
  // 結界のタイプ封印（場にいる全員）→ その本人にかかっているタイプ封印
  const field = barrierEffects(s, "type_seal").find((e) => e.typeId === skill.typeId);
  if (field) return { def: { name: field.name }, field: true };
  return ailmentsOf(s, f, "type_seal").find((x) => x.def.skillTypeId === skill.typeId);
}

/**
 * 受ける攻撃のダメージの倍率（パッシブ特技・装備の被ダメージ減少 × 属性・タイプを指定した被ダメージ減少（skill が合うとき）× 状態異常の被ダメージ増減）
 */
export function damageTakenOf(
  s: Pick<BattleState, "statusEffects">,
  f: Pick<Fighter, "ailments" | "damageTaken" | "damageTakenBy">,
  skill?: Pick<SkillDef, "element_id" | "typeId">,
): number {
  let rate = f.damageTaken ?? 1;
  for (const d of f.damageTakenBy ?? []) {
    if (matchesAttack(skill, d.elementId, d.typeId)) rate *= d.rate;
  }
  return ailmentsOf(s, f, "damage_taken")
    .filter((x) => matchesAttack(skill, x.def.elementId ?? null, x.def.skillTypeId ?? null))
    .reduce((r, x) => r * Math.max(0, 1 + (x.def.value ?? 0) / 100), rate);
}

/** 受けた攻撃が、属性・特技のタイプの指定に合うか（指定がなければいつも。攻撃がわからなければ、指定のあるものは合わない） */
function matchesAttack(skill: Pick<SkillDef, "element_id" | "typeId"> | undefined, elementId: number | null, typeId: number | null): boolean {
  if (elementId == null && typeId == null) return true;
  if (!skill) return false;
  if (elementId != null && skill.element_id !== elementId) return false;
  if (typeId != null && (skill.typeId ?? null) !== typeId) return false;
  return true;
}

/** 核の守りで受けるダメージの倍率（守られていなければ 1。100 % なら 0） */
export function shieldRateOf(s: Pick<BattleState, "fighters">, f: Pick<Fighter, "pattern">): number {
  const sh = f.pattern?.shield;
  if (!sh || sh.percent <= 0 || coresAlive(s, f).length === 0) return 1;
  return Math.max(0, 1 - sh.percent / 100);
}

/** 守ってくれている核のうち、まだ倒れていないもの */
export function coresAlive(s: Pick<BattleState, "fighters">, f: Pick<Fighter, "pattern">) {
  const keys = f.pattern?.shield?.keys ?? [];
  return s.fighters.filter((x) => keys.includes(x.key) && !x.fainted);
}

/** 耐性を n 段階ずらす（正: 耐性アップで上がる / 負: 耐性低下で下がる） */
const shiftResist = (level: ResistanceLevelCode, n: number, over = 0): ResistanceLevelCode => {
  // 下げるときは、いちばん上を超えたぶん（無効+4 の 4）から先に減らす
  const m = n < 0 ? Math.min(0, n + Math.max(0, over)) : n;
  return m !== 0 ? stepResist(level, m) : level;
};

/** コマンドを自分で選べるか（麻痺・眠り・混乱のときは自動で動く） */
export function canChoose(s: Pick<BattleState, "statusEffects">, f: Pick<Fighter, "ailments">): boolean {
  return !hasAilment(s, f, "paralysis") && !hasAilment(s, f, "sleep") && !hasAilment(s, f, "confusion") && !hasAilment(s, f, "charm");
}

/** その特技の会心率（%。特技の会心率 + パッシブ特技・装備のぶん。0〜100） */
export function critRateOf(actor: Pick<Fighter, "skillMods">, skill: SkillDef, s?: Pick<BattleState, "barrier">): number {
  // 結界の会心率アップは、敵味方どちらにも効く
  const field = s ? barrierEffects(s, "crit").reduce((n, e) => n + (e.value ?? 0), 0) : 0;
  return Math.min(100, Math.max(0, (skill.critRate ?? BATTLE.critRate * 100) + critBonus(actor.skillMods, skill) + field));
}

/** 命中率（%。攻撃は、相手の回避率のぶん下がる。0〜100）。s があれば、結界の命中率アップ（敵味方どちらにも効く）も足す */
export function hitRateOf(
  actor: Pick<Fighter, "side" | "skillMods">,
  target: Pick<Fighter, "side" | "evasion">,
  skill: SkillDef,
  s?: Pick<BattleState, "barrier">,
): number {
  const evade = skill.category === "attack" && actor.side !== target.side ? (target.evasion ?? 0) : 0;
  const field = s ? barrierEffects(s, "accuracy").reduce((n, e) => n + (e.value ?? 0), 0) : 0;
  // パッシブ特技・装備の命中率のぶんを足す
  return Math.min(100, Math.max(0, skill.accuracy + accuracyBonus(actor.skillMods, skill) + field - evade));
}

/**
 * その特技のヒット数の決め方。特技のヒット数と、パッシブ特技の複数回ヒットを、それぞれ回数を決めて掛け算する
 * （特技 2 回 × パッシブ 2 回 = 4 回）。特技の hitsOnly が true ならパッシブはかけない
 */
export function hitSpecsFor(actor: Pick<Fighter, "skillMods">, skill: SkillDef): CountSpec[] {
  const passive = skill.hitsOnly ? null : hitSpecOf(actor.skillMods, skill);
  return [skill.hits, passive].filter((x): x is CountSpec => !!x);
}

/** ヒット数の幅（画面に「×2〜4」と出す用） */
export function hitRange(actor: Pick<Fighter, "skillMods">, skill: SkillDef): { min: number; max: number } {
  return hitSpecsFor(actor, skill).reduce((r, s) => ({ min: r.min * s.min, max: r.max * s.max }), { min: 1, max: 1 });
}

/**
 * 特技のステータスアップ・デバフ解除。chance はかかる確率（%）
 *   stat_up: stat を percent % 上げる（turnsMin〜turnsMax ターン。ランダム）
 *   cure   : stats のダウンをすべて戻す
 */
export type SkillBuff =
  | { kind: "stat_up"; stat: DownStat; percent: number; turnsMin: number; turnsMax: number; chance: number }
  | { kind: "cure"; stats: DownStat[]; statuses?: number[]; chance: number };

/**
 * 状態異常（デバフ）の種類
 *   stat_down  : ステータスダウン（stat を stages 段階。戦闘が終わるまで）
 *   confusion  : 混乱。特技を使えず、味方も含めたランダムな相手を「戦う」で攻撃する。毎ターンの終わりに chance % で治る
 *   poison     : 毒。自分の行動のあとに最大 HP の value % のダメージ（自分の番 turns 回ぶん）
 *   seal       : 封印。特技が使えない（自分の番 turns 回ぶん）
 *   paralysis  : 麻痺。行動できない（自分の番 turns 回ぶん）
 *   resist_down: 耐性低下。状態異常・属性・タイプへの耐性が value 段階下がる（ターンの終わりに数えて turns ターン。重ねると足し算で 4 段階まで）
 *   sleep      : 眠り。行動できない（自分の番 turns 回ぶん）。ダメージを受けると chance % で目が覚める（眠りをかける攻撃のダメージでは覚めない）
 *   destiny_bond: 道連れ。かかっているあいだに相手の攻撃で倒されると、倒した相手も chance % の確率で倒れる
 *                （倒した相手の、この状態異常への耐性で判定。反射は霧散する）。ターンの終わりに数えて turns ターン
 *   instant_death: 即死。かかった時点で HP が 0 になって倒れる（状態としては残らない。生き残る状態・死亡カウントでも耐えられない）
 *   doom       : 死亡カウント。turns にカウント（value）を持ち、自分の番が終わるたびに 1 減り、0 になると倒れる。
 *                カウント中は、死に至るダメージを受けても HP 1 で耐える。もう一度かけられてもカウントは変わらない
 *   endure     : 生き残る状態（ターンの終わりに数えて turns ターン）。死に至るダメージを受けると HP 1 で耐え、
 *                この状態は消えて、triggerStatusIds の状態異常と triggerBuffs が自分にかかる（1 回の戦闘で 1 回まで）
 *   damage_taken: 被ダメージ増減。受ける攻撃のダメージが value % 変わる（+30 で 1.3 倍、−30 で 0.7 倍）。
 *                ターンの終わりに数えて turns ターン。違う状態異常どうし・パッシブ特技・装備の「被ダメージ減少」とは掛け算
 *   resist_up  : 耐性アップ。状態異常・属性・タイプへの耐性が value 段階上がる（耐性低下の逆。ターンの終わりに数えて turns ターン。
 *                重ねると足し算で 4 段階まで。耐性低下とは差し引き。「無効」より上にはならない）
 *   type_seal  : タイプ封印。skillTypeId のタイプの特技が使えない（自分の番 turns 回ぶん。ほかのタイプの特技は使える）
 *   auto_revive: 自動蘇生（リレイズ）。かかっているあいだに倒れると、その場で chance % の確率で最大 HP の value % で生き返る
 *                （自爆でも。生き返ると、この状態を含む状態異常・ステータスの上下は消える。外れたときもこの状態は消える）。
 *                ターンの終わりに数えて turns ターン
 *   turns は turnsMin〜turnsMax からランダム。もう一度かけられたら、残りを長い方にする
 */
export type AilmentKind =
  | "confusion"
  | "poison"
  | "seal"
  | "paralysis"
  | "resist_down"
  | "sleep"
  | "charm"
  | "doom"
  | "endure"
  | "substitute"
  | "damage_taken"
  | "resist_up"
  | "type_seal"
  | "auto_revive"
  | "instant_death"
  | "destiny_bond";

/**
 * 結界の効果の種類（戦場全体にかかる。敵味方どちらにも効く）
 *   type_seal    : そのタイプの特技が使えない（skillTypeId）
 *   damage_cap   : 1 ヒットあたりのダメージの上限を value にする
 *   crit         : 会心率 +value %
 *   reverse_heal : 回復とダメージが反転する（ダメージで HP が回復し、回復で HP が減る。自爆は反転しない）
 *   reverse_speed: 行動の順番が反転する（遅いほうから動く。防御・交代・アイテムが先なのは同じ）
 */
export type BarrierKind = "type_seal" | "damage_cap" | "crit" | "accuracy" | "reverse_heal" | "reverse_speed";
export const BARRIER_KINDS: BarrierKind[] = ["type_seal", "damage_cap", "crit", "accuracy", "reverse_heal", "reverse_speed"];
export type BarrierEffect = { statusId: number; name: string; kind: BarrierKind; value: number | null; typeId: number | null };
/** 張られている結界（1 つだけ。別の結界を張ると上書きされる）。name は張った特技の名前、turns は残り */
export type Barrier = { name: string; turns: number; effects: BarrierEffect[] };

export type StatusEffectDef = {
  id: number;
  name: string;
  /** barrier: 結界（相手・味方ではなく戦場にかかる。barrierKind で種類を決める） */
  effect_type: "stat_down" | AilmentKind | "barrier";
  barrierKind?: BarrierKind | null;
  stat?: DownStat;
  stages?: number;
  turnsMin?: number | null;
  turnsMax?: number | null;
  value?: number | null;
  chance?: number | null;
  /** 生き残る状態: 発動したときに自分にかかる状態異常（死亡カウントなど。耐性はなし） */
  triggerStatusIds?: number[];
  /** 生き残る状態: 発動したときに自分にかかるステータスアップ・デバフ解除 */
  triggerBuffs?: SkillBuff[];
  /** タイプ封印: 使えなくする特技のタイプ / 被ダメージ増減: 受ける攻撃の特技のタイプ（なければすべて） */
  skillTypeId?: number | null;
  /** 被ダメージ増減: 受ける攻撃の属性（なければすべて。両方あれば両方が合うとき） */
  elementId?: number | null;
  /** false: 耐性なし（ガッツのようなバフ寄りのもの）。モンスター・パッシブの耐性も耐性低下も効かず、いつも普通 */
  hasResist?: boolean;
};

/** かかっている状態異常（ステータスダウン以外）。turns は残り（混乱は null） */
/** かかっている状態異常（name はカードに出すため。残りターンは null なら治るまで） */
export type StatusTrigger = { when: "attack" | "counter"; statusId: number; chance: number; typeId: number | null };

/**
 * カウンター（パッシブ特技・装備）: typeId のタイプの攻撃（null ならすべての攻撃。「戦う」も含む）を受けたあと、攻撃してきた相手に
 * 「戦う」で反撃する。威力は fixed: power / mirror: 相手の攻撃の威力 / range: min〜max からランダム
 */
export type CounterDef = { typeId: number | null; mode: "fixed" | "mirror" | "range"; power: number; min: number; max: number; chance?: number };

export type Ailment = { turns: number | null; stages?: number; name?: string };

export type Fighter = {
  key: string;
  side: "ally" | "enemy";
  name: string;
  speciesId: number;
  /** 味方のみ: Player_Monsters.id */
  monsterId: string | null;
  /** 図鑑の画像（カードのアイコン） */
  imagePath?: string | null;
  level: number;
  rank: string | null;
  expMultiplier: number;
  isBoss: boolean;
  /** 味方: パーティの枠（1〜8）/ 敵: 並び順 */
  slot: number;
  /** サイズ（場に出られるのは味方のサイズの合計 BATTLE.fieldCapacity まで）。昔の戦闘のデータにはない（1） */
  size?: number;
  /** 最大値（HP・MP は最大値、その他は能力値） */
  stats: Stats;
  hp: number;
  mp: number;
  onField: boolean;
  /**
   * 場のマスの位置（1〜fieldCapacity。左端のマス）。戦闘中に入れ替えたときに決まる（それまでは枠の順に並べる）。
   * 場にいないモンスターにはない
   */
  pos?: number;
  fainted: boolean;
  defending: boolean;
  downs: Record<DownStat, number>;
  /** ステータスアップ（アイテム）。段階と、残りのターン数。昔の戦闘のデータにはない */
  ups?: Partial<Record<DownStat, { stages: number; turns: number }>>;
  /** 特技のステータスアップ（%）と、残りのターン数。昔の戦闘のデータにはない */
  buffs?: Partial<Record<DownStat, { percent: number; turns: number }>>;
  skillIds: number[];
  /** パッシブ特技（効果はステータス・耐性・下の skillMods / expRate に反映済み。名前を出すためだけに持つ） */
  passiveSkillIds?: number[];
  /** パッシブ特技による特技の強化（消費 MP・威力・付与率） */
  skillMods?: SkillMod[];
  /** パッシブ特技による経験値の倍率（本人） */
  expRate?: number;
  /**
   * パッシブ特技・装備の「仲間になりやすくなる」の倍率（本人のぶん。料理は含まない）。
   * パーティ（バトル・スタンバイ）全員のぶんを掛け合わせて、戦闘のはじめに敵の倍率にする（buildBattle）
   */
  recruitRate?: number;
  /** パッシブ特技による複数回行動（2 回目からは自動で行動する） */
  multiAction?: CountSpec | null;
  /** 自動で行動するときの作戦（なければ「なんかがんばれ」） */
  tactic?: Tactic;
  /** オートスイッチ: 自動で行動するときに使わない特技 */
  autoOff?: number[];
  /** オートスイッチ: 自動で行動するときによく使う特技（見込みを AUTO_FAVOR_RATE 倍にする） */
  autoFavor?: number[];
  /** 攻撃の回避率（ポイント。パッシブ特技・装備）。攻撃の命中率からこのぶん引く */
  evasion?: number;
  /** パッシブ特技・装備の行動の素早さの補正（%。合計）。補正のある特技を使うときは、特技の補正だけを使う */
  actionSpeed?: number;
  /** 受けるダメージの倍率（パッシブ特技・装備の被ダメージ減少。なければ 1）。攻撃のダメージの最後にかける */
  damageTaken?: number;
  /** 属性・特技のタイプを指定した被ダメージ減少（受けた攻撃の属性・タイプが合うときだけ rate 倍。両方あれば両方が合うとき） */
  damageTakenBy?: { elementId: number | null; typeId: number | null; rate: number }[];
  /** パッシブ特技・装備の「生き残る」: 生き残る状態（Status_Effects.id）。持っているだけで発動する */
  endure?: number | null;
  /** この戦闘で、もう生き残る効果が発動したか（1 回の戦闘で 1 回まで） */
  endured?: boolean;
  /**
   * パッシブ特技・装備の「攻撃で状態異常」（attack: 自分の攻撃が当たったとき相手に）と
   * 「反撃で状態異常」（counter: 攻撃を受けたとき、攻撃してきた相手に）。
   * typeId が null ならすべての攻撃（「戦う」も含む）。chance は付与率（%）
   */
  statusTriggers?: StatusTrigger[];
  /** パッシブ特技・装備のカウンター（最初に当てはまる 1 つだけ発動） */
  counters?: CounterDef[];
  /** パッシブ特技・装備の「○○ブレイク」: 自分が効果を与えるとき、相手の耐性を下げて判定する */
  breaks?: ResistBreak[];
  /** 特技のタイプ id → 耐性段階（ないものは普通。昔の戦闘のデータにはない） */
  typeResist?: Record<string, ResistanceLevelCode>;
  /** パッシブ特技のダイス・スロットの効果（出目の出やすさ・絵柄の数・リールの速さ） */
  gambleMods?: GambleMods;
  /** 個体のダイスの表（ダイスの特技 id → 出目 → 出す特技 id。パーティのだれかが持つ特技だけ） */
  diceTables?: Record<string, Record<string, number>>;
  /** かかっている状態異常（状態異常 id → 残り）。ステータスダウンは downs */
  ailments?: Record<string, Ailment>;
  /** ボスの行動の決まり（探索の敵だけ） */
  pattern?: BossPattern | null;
  /** 溜めている特技（次の自分の行動で使う） */
  charging?: { skillId: number; name: string } | null;
  /** もう使った「HP が〜以下」の決まり（rules の番号） */
  patternDone?: number[];
  /** もう起きたフェーズ（pattern.phases の番号） */
  phasesDone?: number[];
  /** ターン制限の時間切れになった（セリフを出した） */
  timeUp?: boolean;
  /** 怒り（pattern.rages の番号 → 数えている攻撃の回数 / 怒った回数） */
  rageHits?: number[];
  rageTimes?: number[];
  /** 攻撃の属性 id → 耐性段階（ないものは普通） */
  elementResist: Record<string, ResistanceLevelCode>;
  /** 状態異常 id → 耐性段階（ないものは普通） */
  statusResist: Record<string, ResistanceLevelCode>;
  /**
   * 耐性のいちばん上（無効・反射・吸収）を超えたぶんの段階（パッシブ特技で「無効+4」など）。
   * ブレイクや耐性低下で下げるときは、まずこのぶんから減らす。昔の戦闘のデータにはない
   */
  resistOver?: { element?: Record<string, number>; status?: Record<string, number>; type?: Record<string, number> };
};

type Side = Fighter["side"];

/**
 * 作戦（自動で行動するときの方針）。モンスターごとに設定する（Player_Monsters.tactic）
 *   balanced  : なんかがんばれ（状況に応じて、使える特技すべてから考える）
 *   aggressive: ガンガンいこうぜ（ダメージを与える攻撃を優先）
 *   careful   : いのちだいじに（味方の HP が少なくなったら回復を優先）
 *   support   : サポートまかせた（味方のステータスを上げる特技を優先）
 *   weaken    : せんりょくけずれ（敵のステータスを下げる特技を優先）
 *   no_skills : とくぎつかうな（特技を使わない）
 *   no_mp     : MPつかうな（MP を使う特技を使わない）
 */
export const TACTICS = {
  balanced: "なんかがんばれ",
  aggressive: "ガンガンいこうぜ",
  careful: "いのちだいじに",
  support: "サポートまかせた",
  weaken: "せんりょくけずれ",
  no_skills: "とくぎつかうな",
  no_mp: "MPつかうな",
} as const;
export type Tactic = keyof typeof TACTICS;

/** 「いのちだいじに」で回復を優先し始める、味方の HP の割合 */
const CAREFUL_HP_RATE = 0.8;
/** オートスイッチ「よく使う」の特技の見込みの倍率 */
export const AUTO_FAVOR_RATE = 2;

/** 全体のダメージの倍率（設定がない・おかしいときは 1 倍） */
export const damageRateOf = (s: Pick<BattleState, "damageRate">): number =>
  s.damageRate !== undefined && s.damageRate > 0 ? s.damageRate : 1;

export type BattleState = {
  turn: number;
  boss: boolean;
  fighters: Fighter[];
  skills: Record<string, SkillDef>;
  statusEffects: Record<string, StatusEffectDef>;
  resistance: ResistanceTable;
  /**
   * 味方の場の広さ（サイズ）。最初のバトルメンバーのサイズの合計（fieldCapacity まで）。
   * 倒れた味方の代わりのスタンバイは、ここまで入れる。昔の戦闘のデータにはない（fieldCapacity）
   */
  allyCapacity?: number;
  /** 対戦（闘技場）: 相手（enemy 側）もプレイヤーが操作し、スタンバイ・場の広さ・交代がある。アイテムは使えない */
  pvp?: boolean;
  /** 対戦: 相手側の場の広さ（allyCapacity と同じ考え方） */
  enemyCapacity?: number;
  /**
   * 自動入れ替えなし（true の側）: バトルメンバーが倒れても、場に誰かいるうちはスタンバイを出さない
   * （全員倒れたら出す。手動の交代はできる）。なければ自動で入れ替える
   */
  manualReplace?: { ally?: boolean; enemy?: boolean };
  /** 仲間になる確率を上げるアイテムの倍率（敵の key → 倍率の一覧）。その戦闘の間有効 */
  itemBoosts: Record<string, number[]>;
  /** won: 勝ち / lost: 全滅 / fled: 逃げた（探索をあきらめる） */
  result: null | "won" | "lost" | "fled";
  /** ターンごとのメッセージ */
  log: string[][];
  /** ターンごとの演出用の記録（誰が何をして、誰にどうなったか）。画面の演出で使う */
  events?: ActionGroup[][];
  /** ボスのセリフ（エリアエディタで設定）。done は出し終わったもの（HP のセリフは 1 回だけ） */
  lines?: BossLine[];
  /**
   * 全体のダメージの倍率（Battle_Settings.damage_rate）。式で出すダメージと回復の特技の回復量にかける
   * （区間の特技・アイテムは除く）。なければ 1 倍（昔の戦闘のデータ）
   */
  damageRate?: number;
  /**
   * ダメージチャレンジ（イベント探索のボス戦）: 敵は HP が減らず倒れない「的」になり、
   * turns ターンたつと終わる（won）。damage は味方が敵に与えたダメージの合計（敵の残り HP で頭打ちにしない）
   */
  challenge?: { turns: number; damage: number };
  /** 探索のモンスターハウス（勝つと特別な宝箱） */
  house?: boolean;
  /** 張られている結界（なければ null / なし） */
  barrier?: Barrier | null;
  /** 戦闘ごとの種（スロットのリールの並び・回し始めの位置）。昔の戦闘のデータにはない（0） */
  seed?: number;
};

/** 結界の効果のうち、その種類のもの */
export const barrierEffects = (s: Pick<BattleState, "barrier">, kind: BarrierKind): BarrierEffect[] =>
  (s.barrier?.effects ?? []).filter((e) => e.kind === kind);
/** 結界の効果の説明（画面に出す） */
export function barrierText(e: Pick<BarrierEffect, "kind" | "value" | "name">): string {
  switch (e.kind) {
    case "type_seal":
      return `${e.name.replace(/の結界$/, "")}（そのタイプの特技が使えない）`;
    case "damage_cap":
      return `ダメージの上限 ${Number(e.value ?? 0).toLocaleString()}`;
    case "crit":
      return `会心率 ${(e.value ?? 0) >= 0 ? "+" : ""}${e.value ?? 0}%`;
    case "accuracy":
      return `命中率 ${(e.value ?? 0) >= 0 ? "+" : ""}${e.value ?? 0}%`;
    case "reverse_heal":
      return "回復とダメージが反転";
    case "reverse_speed":
      return "行動の順番が反転（遅いほうから）";
  }
}

/** 回復とダメージが反転しているか */
export const healReversed = (s: Pick<BattleState, "barrier">) => barrierEffects(s, "reverse_heal").length > 0;

/**
 * 回復とダメージが反転する結界のあいだは、味方に使う回復の特技（味方 1 体・味方全体。蘇生は除く）を相手側にも使える
 * （コマンドの target に相手を選ぶ。味方全体なら、相手を 1 体選ぶと相手の全体になる）
 */
export const healAtFoes = (s: Pick<BattleState, "barrier">, skill: Pick<SkillDef, "category" | "target" | "revive">) =>
  healReversed(s) && skill.category === "heal" && !skill.revive && (skill.target === "ally" || skill.target === "all_allies");
/** 行動の順番が反転しているか */
export const speedReversed = (s: Pick<BattleState, "barrier">) => barrierEffects(s, "reverse_speed").length > 0;
/** 1 ヒットあたりのダメージの上限（結界で変わる） */
export function maxDamageOf(s: Pick<BattleState, "barrier">): number {
  const caps = barrierEffects(s, "damage_cap").map((e) => Math.max(1, Math.floor(e.value ?? BATTLE.maxDamagePerHit)));
  return caps.length ? Math.max(...caps) : BATTLE.maxDamagePerHit;
}

/** ダメージチャレンジの的（HP が減らない敵）か */
export const isChallengeTarget = (s: Pick<BattleState, "challenge">, f: Pick<Fighter, "side">) => !!s.challenge && f.side === "enemy";

/**
 * ボスのセリフ。key は話すモンスター。
 *   start: 戦闘の最初（画面が出したら done にしなくてよい。ターンが進むと出さない）
 *   hp   : そのモンスターの HP が hpPercent % 以下になったとき（倒れたときは出さない）
 *   won / lost: 戦闘の最後（プレイヤーが勝った / 負けた）
 */
/**
 * ボスの行動の決まり（エリアエディタで設定。探索の敵だけ）。rules を上から順に見て、最初に当てはまったものでそのターンの行動を決める。
 * 当てはまらないターンは、smart なら「考えて動く」（autoCommand）、そうでなければランダム
 *   turn: from ターン目から every ターンごと（every が 0 なら from ターン目だけ）
 *   hp  : HP が hpPercent % 以下になった最初のターン（1 回だけ）
 *   charge: 溜め。そのターンは力を溜め（行動はしない）、次の自分の行動で特技を使う（溜めている間は、ほかの決まりより先）
 *   text: そのときのセリフ（溜めなら溜めたとき）
 */
export type BossRule = ({ when: "turn"; from: number; every: number } | { when: "hp"; hpPercent: number }) & {
  skillId: number;
  charge?: boolean;
  text?: string | null;
};
/**
 * ボスのフェーズ移行。HP が hpPercent % 以下になったとき（1 回だけ。倒れたときは起きない）、その場で次のことが起きる
 *   name: 「第二形態」などの見出し（カードに出す） / text: セリフ
 *   skillIds: 使う特技を入れ替える（null なら今のまま） / rules・smart: 行動の決まりを入れ替える（null なら今のまま）
 *   cleanse: ステータスダウンと状態異常をすべて消す / healPercent: 最大 HP の % 回復 / stats: ステータスを % 上げる（戦闘の終わりまで）
 */
export type BossPhase = {
  hpPercent: number;
  name?: string | null;
  text?: string | null;
  skillIds?: number[] | null;
  rules?: BossRule[] | null;
  smart?: boolean | null;
  cleanse?: boolean;
  healPercent?: number;
  stats?: Partial<Record<DownStat, number>>;
};
/**
 * 核の守り: keys の仲間（核）がだれか 1 体でも倒れずに残っている間、受ける攻撃のダメージを percent % 減らす（100 なら効かない）。
 * 核が全員倒れると守りは消える（核が生き返ると、また守られる）
 */
export type BossShield = {
  percent: number;
  keys: string[];
  /** 核が 1 体倒れるたびに、このボスの HP が最大 HP の ◯ % 減る（0 なら減らない） */
  breakPercent?: number;
};
/**
 * ターン制限: turns ターン目が終わってもこのボスが倒れていなければ
 *   lose : 時間切れでプレイヤーの負け
 *   skill: 次のターンから毎ターン skillId の特技を使う（ほかの決まりより先。溜めている特技があればそちらが先）
 * text: 時間切れのときのセリフ
 */
export type BossLimit = { turns: number; mode: "lose" | "skill"; skillId?: number | null; text?: string | null };
/**
 * 怒り: 決まった属性（elementIds）か特技のタイプ（typeIds）の攻撃を受けるたびに数え、count 回たまると怒る（数え直し）。
 * どちらも空なら、どんな攻撃でも数える。攻撃 1 回（全体攻撃・複数回ヒットでも 1 回）で 1 つ。カウンターは数えない。
 * 怒ると: stats のステータスを % 上げ（戦闘の終わりまで。怒るたびに重なる）、skillId があればすぐその特技で反撃する
 * （MP は使わない。単体の特技なら攻撃してきた相手へ。麻痺・眠りのときは反撃しない）。max 回怒ったら、それ以上は怒らない（0 なら何度でも）
 */
export type BossRage = {
  elementIds: number[];
  typeIds: number[];
  count: number;
  skillId?: number | null;
  stats?: Partial<Record<DownStat, number>>;
  max?: number;
  text?: string | null;
};
export type BossPattern = {
  smart?: boolean;
  rules: BossRule[];
  phases?: BossPhase[];
  shield?: BossShield | null;
  limit?: BossLimit | null;
  rages?: BossRage[];
};

export type BossLine = { key: string; trigger: "start" | "hp" | "won" | "lost"; hpPercent: number | null; text: string; done?: boolean };

/** 戦闘の最初のセリフ（まだ 1 ターンも進んでいないときだけ） */
export function startLines(s: Pick<BattleState, "lines" | "turn" | "result">): BossLine[] {
  return s.turn === 1 && !s.result ? (s.lines ?? []).filter((l) => l.trigger === "start") : [];
}

/** セリフを出す（ログにも残す） */
function speak(s: BattleState, l: BossLine, log: Recorder) {
  l.done = true;
  const f = get(s, l.key);
  log.push(`${f?.name ?? "？"}「${l.text}」`);
  log.fx({ kind: "line", target: l.key, text: l.text });
}

/** 演出用: 1 つの効果（ダメージ・回復など）。hp / mp は効果のあとの値 */
export type BattleEffect =
  | {
      kind: "damage";
      target: string;
      amount: number;
      hp: number;
      crit?: boolean;
      /** 属性の耐性（weak なら弱点など） */
      level?: ResistanceLevelCode;
      /** reflected: 跳ね返されたもの / tobacchiri: とばっちり */
      via?: "reflected" | "tobacchiri";
    }
  | { kind: "heal"; target: string; amount: number; hp: number; absorb?: boolean }
  | { kind: "miss"; target: string }
  | { kind: "down"; target: string; stat: DownStat; stages: number; changed: boolean }
  | { kind: "resist"; target: string }
  | { kind: "faint"; target: string }
  /** ボスのフェーズ移行（name: 見出し） */
  | { kind: "phase"; target: string; name: string }
  /** ボスの怒り（times: 怒った回数） */
  | { kind: "rage"; target: string; times: number }
  /** ボスのターン制限で時間切れ */
  | { kind: "time_up"; target: string }
  /** 核に守られて、ダメージが減った */
  | { kind: "shielded"; target: string }
  /** 核が全員倒れて、守りが消えた */
  | { kind: "shield_break"; target: string }
  /** 溜め始めた（name: 溜めている特技）・放った（null） */
  | { kind: "charge"; target: string; name: string | null }
  /** 生き返った（hp: 生き返ったあとの HP） */
  | { kind: "revive"; target: string; hp: number }
  | { kind: "enter"; target: string; replaces?: string[] }
  | { kind: "switch"; out: string; in: string }
  /** 戦闘を止めての入れ替え: 入れ替えたあとの場（左端のマス）と、下がった・入ったモンスター */
  | { kind: "lineup"; field: LineupCell[]; out: string[]; in: string[] }
  | { kind: "defend"; target: string }
  | { kind: "item"; target: string }
  | { kind: "up"; target: string; stat: DownStat; stages: number; turns: number }
  | { kind: "upend"; target: string; stat: DownStat }
  | { kind: "cure"; target: string; stats?: DownStat[]; statuses?: number[] }
  | { kind: "buff"; target: string; stat: DownStat; percent: number; turns: number }
  | { kind: "buffend"; target: string; stat: DownStat }
  /** tick: 死亡カウントが減った */
  | { kind: "ailment"; target: string; statusId: number; name: string; turns: number | null; stages?: number; tick?: boolean }
  /** quiet: 「治った」と出さない（生き残る状態が使われた・死亡カウントが 0 になった） */
  | { kind: "ailment_end"; target: string; statusId: number; quiet?: boolean }
  | { kind: "skip"; target: string; reason: string }
  | { kind: "nomp"; target: string }
  | { kind: "mp"; target: string; mp: number; gain?: number }
  | { kind: "reflect"; target: string }
  | { kind: "tobacchiri"; target: string }
  | { kind: "dissipated"; target: string }
  /** 死に至るダメージを受けたが HP 1 で耐えた（name: 生き残る状態・死亡カウントの名前） */
  | { kind: "endure"; target: string; name: string }
  /** ボスのセリフ（画面ではそのカードだけ明るくしてテキストボックスを出し、閉じるまで止める） */
  | { kind: "line"; target: string; text: string }
  /** 結界が張られた（barrier）・消えた（null） */
  | { kind: "barrier"; barrier: Barrier | null }
  /** ダイスの出目（dice）・スロットの絵柄（symbols: 文字。matched: 揃った） */
  | { kind: "gamble"; target: string; dice?: number; symbols?: string[]; matched?: boolean };

/** 演出用: 1 体の 1 回の行動（行動したモンスター・技の名前・起きたこと） */
export type ActionGroup = { actor: string | null; label: string | null; effects: BattleEffect[] };

/**
 * 1 ターンの記録係。log.push(文) でメッセージを、log.fx(効果) で演出用の記録を残す
 */
class Recorder {
  lines: string[] = [];
  groups: ActionGroup[] = [];
  push(...messages: string[]) {
    return this.lines.push(...messages);
  }
  begin(actor: string | null, label: string | null) {
    this.groups.push({ actor, label, effects: [] });
  }
  fx(effect: BattleEffect) {
    if (this.groups.length === 0) this.begin(null, null);
    this.groups[this.groups.length - 1].effects.push(effect);
  }
}

/**
 * コマンド。tactic は、戦闘中にまとめて切り替えた作戦（複数回行動の 2 回目からの自動の行動に使う。なければモンスターの作戦）
 */
export type Command = (
  | { actor: string; type: "fight"; target?: string }
  /** slotStops: スロットの特技を目押ししたとき、リールを止めた時刻（回し始めてからのミリ秒。リールの順） */
  /**
   * charge: start なら力を溜める（特技は使わない）/ release なら溜めた特技を放つ（ボスの行動の決まり）。say: そのときのセリフ
   */
  | { actor: string; type: "skill"; skillId: number; target?: string; slotStops?: number[]; charge?: "start" | "release"; say?: string | null }
  /** itemName・effect はサーバーが DB から入れる（画面から送るのは itemId と target だけ） */
  | { actor: string; type: "item"; itemId: number; itemName?: string; effect?: ItemEffect; target?: string }
  | { actor: string; type: "defend" }
  | { actor: string; type: "switch"; with: string }
  /**
   * 入れ替え（戦闘を止めて、場とスタンバイを自由に並べ替える）。field は入れ替えたあとの場（左端のマス）。
   * ターンのはじめに行い、下がったモンスターは行動せず、入ったモンスターはそのターンから行動する。actor は使わない（"lineup"）
   */
  | { actor: string; type: "lineup"; field: LineupCell[] }
) & {
  tactic?: Tactic;
  /**
   * オート（作戦どおり）・AI が選んだ行動。実行する直前に、その時点の状況（先に動いた相手の身代わり・耐性の変化など）で選び直す。
   * 手で選んだコマンドには付けない
   */
  auto?: boolean;
};

/** 場のマスに置いたモンスター（pos は左端のマス。1〜BATTLE.fieldCapacity） */
export type LineupCell = { key: string; pos: number };

export type FighterInput = Omit<Fighter, "onField" | "fainted" | "defending" | "downs" | "hp" | "mp"> & {
  hp?: number;
  mp?: number;
};

/** 通常攻撃（戦う） */
export const FIGHT: SkillDef = {
  id: 0,
  name: "戦う",
  category: "attack",
  attack_stat: "atk",
  defense_stat: "def",
  power: 100,
  mp_cost: 0,
  target: "enemy",
  accuracy: 100,
  element_id: null,
  effects: [],
};

const noDowns = (): Record<DownStat, number> => ({ atk: 0, def: 0, int: 0, spd: 0 });

export function createBattle(input: {
  allies: FighterInput[];
  enemies: FighterInput[];
  skills: SkillDef[];
  statusEffects: StatusEffectDef[];
  resistance?: ResistanceTable;
  boss: boolean;
  /** 対戦（闘技場）。相手側もバトルメンバー（枠 1〜4）・スタンバイ（枠 5〜8）に分かれる */
  pvp?: boolean;
  /** 自動入れ替えなしの側（BattleState.manualReplace） */
  manualReplace?: { ally?: boolean; enemy?: boolean };
  /** 全体のダメージの倍率（BattleState.damageRate） */
  damageRate?: number;
  /** ダメージチャレンジのターン数（BattleState.challenge） */
  challengeTurns?: number;
  /** 戦闘の種（BattleState.seed。なければランダム） */
  seed?: number;
}): BattleState {
  const make = (f: FighterInput): Fighter => {
    const hp = Math.min(f.hp ?? f.stats.hp, f.stats.hp);
    return {
      ...f,
      hp,
      mp: Math.min(f.mp ?? f.stats.mp, f.stats.mp),
      fainted: hp <= 0,
      onField: false,
      defending: false,
      downs: noDowns(),
    };
  };
  const state: BattleState = {
    turn: 1,
    boss: input.boss,
    fighters: [...input.allies.map(make), ...input.enemies.map(make)],
    skills: Object.fromEntries(input.skills.map((s) => [s.id, s])),
    statusEffects: Object.fromEntries(input.statusEffects.map((s) => [s.id, s])),
    resistance: input.resistance ?? DEFAULT_RESISTANCE_TABLE,
    itemBoosts: {},
    result: null,
    log: [],
    events: [],
    seed: input.seed ?? Math.floor(Math.random() * 2 ** 31),
    ...(input.pvp ? { pvp: true } : {}),
    ...(input.manualReplace?.ally || input.manualReplace?.enemy ? { manualReplace: input.manualReplace } : {}),
    ...(input.damageRate !== undefined && input.damageRate !== 1 ? { damageRate: input.damageRate } : {}),
    ...(input.challengeTurns && input.challengeTurns > 0 ? { challenge: { turns: Math.floor(input.challengeTurns), damage: 0 } } : {}),
  };
  // バトルメンバー（枠 1〜4）を、サイズの合計が収まるぶんだけ場に出す（探索の敵は全員が場に出る）
  const sides: Side[] = input.pvp ? ["ally", "enemy"] : ["ally"];
  for (const f of state.fighters) if (!sides.includes(f.side)) f.onField = !f.fainted;
  for (const side of sides) {
    let load = 0;
    for (const f of state.fighters.filter((x) => x.side === side).sort((a, b) => a.slot - b.slot)) {
      f.onField = !f.fainted && f.slot <= BATTLE.fieldSize && load + sizeOfFighter(f) <= BATTLE.fieldCapacity;
      if (f.onField) load += sizeOfFighter(f);
    }
    // 場の広さはバトルメンバーのサイズの合計。最初から倒れているバトルメンバーの代わりにスタンバイを出す
    const capacity = Math.min(
      BATTLE.fieldCapacity,
      state.fighters.filter((f) => f.side === side && f.slot <= BATTLE.fieldSize).reduce((sum, f) => sum + sizeOfFighter(f), 0),
    );
    if (side === "ally") state.allyCapacity = capacity;
    else state.enemyCapacity = capacity;
    bringReserve(state, new Recorder(), side);
  }
  state.result = judge(state);
  return state;
}

// ---------------------------------------------------------------- 参照

export const alive = (f: Fighter) => !f.fainted;
export const fieldOf = (s: BattleState, side: Fighter["side"]) =>
  s.fighters.filter((f) => f.side === side && f.onField && !f.fainted);
/** スタンバイ（場に出ていない生存者）。探索の敵側にはいない */
export const reservesOf = (s: BattleState, side: Fighter["side"] = "ally") =>
  side === "enemy" && !s.pvp ? [] : s.fighters.filter((f) => f.side === side && !f.onField && !f.fainted).sort((a, b) => a.slot - b.slot);
const get = (s: BattleState, key: string) => s.fighters.find((f) => f.key === key);

/** ダウンを反映したステータス（HP・MP は現在値） */
export function effectiveStat(f: Fighter, stat: SkillStat): number {
  if (stat === "level") return f.level;
  if (stat === "hp") return f.hp;
  if (stat === "mp") return f.mp;
  const isDownStat = (DOWN_STATS as Stat[]).includes(stat);
  const down = isDownStat ? f.downs[stat as DownStat] : 0;
  const up = isDownStat ? (f.ups?.[stat as DownStat]?.stages ?? 0) : 0;
  const buff = isDownStat ? (f.buffs?.[stat as DownStat]?.percent ?? 0) : 0;
  // 小数の誤差を避けるため、% で計算する（アップとダウンは打ち消し合う。特技のステータスアップは % をそのまま足す）
  const percent = Math.max(0, 100 + BATTLE.downPercentPerStage * (up - down) + buff);
  return Math.floor((f.stats[stat] * percent) / 100);
}

/**
 * 特技が参照する使い手のステータスの値。
 * HP・MP で statRefPercent があれば、最大値 × その %（今の HP・MP に関係しない）。なければ effectiveStat（HP・MP は今の値）
 */
export function skillStatValue(f: Fighter, skill: Pick<SkillDef, "attack_stat" | "statRefPercent">): number {
  const p = skill.statRefPercent;
  if ((skill.attack_stat === "hp" || skill.attack_stat === "mp") && p != null && p > 0) {
    return Math.floor((f.stats[skill.attack_stat] * p) / 100);
  }
  return effectiveStat(f, skill.attack_stat);
}

/** その特技の消費 MP（パッシブ特技で減っていれば減ったあと） */
export function mpCostOf(f: Pick<Fighter, "skillMods">, skill: SkillDef) {
  return modifiedMpCost(f.skillMods, skill);
}

export function skillOf(s: BattleState, id: number): SkillDef | undefined {
  return id === 0 ? FIGHT : s.skills[id];
}

function judge(s: BattleState): BattleState["result"] {
  if (s.fighters.filter((f) => f.side === "enemy").every((f) => f.fainted)) return "won";
  if (s.fighters.filter((f) => f.side === "ally").every((f) => f.fainted)) return "lost";
  return null;
}

export const sizeOfFighter = (f: Pick<Fighter, "size">) => Math.max(1, f.size ?? 1);

/** 場の空き（サイズ）。交代は場の広さ fieldCapacity まで、倒れた味方の補充は allyCapacity / enemyCapacity まで */
export function fieldRoom(s: BattleState, capacity: number = BATTLE.fieldCapacity, side: Fighter["side"] = "ally"): number {
  return capacity - fieldOf(s, side).reduce((sum, f) => sum + sizeOfFighter(f), 0);
}

/** 場での並びの順（入れ替えで決めたマスの位置。なければ枠の順） */
export const fieldOrder = (f: Pick<Fighter, "pos" | "slot">) => f.pos ?? f.slot;

/**
 * 場のモンスター（倒れて残っているものも含む）のマスの位置。入れ替えで決めた位置がなければ、枠の順に左から詰める
 */
export function fieldPositions(s: BattleState, side: Fighter["side"]): Map<string, number> {
  const list = s.fighters.filter((f) => f.side === side && f.onField).sort((a, b) => fieldOrder(a) - fieldOrder(b));
  const out = new Map<string, number>();
  if (list.length > 0 && list.every((f) => f.pos !== undefined)) {
    for (const f of list) out.set(f.key, f.pos!);
    return out;
  }
  let at = 1;
  for (const f of list) {
    out.set(f.key, at);
    at += sizeOfFighter(f);
  }
  return out;
}

/** 場のマスの位置を整える（重なっていたら右へずらし、入りきらなければ左から詰める）。位置を使っていない陣営はそのまま */
function arrangeField(s: BattleState, side: Fighter["side"]) {
  const list = s.fighters.filter((f) => f.side === side && f.onField);
  if (!list.some((f) => f.pos !== undefined)) return;
  const want = fieldPositions(s, side);
  const cells = { start: 1, cells: BATTLE.fieldCapacity };
  const members = list
    .map((f) => ({ id: f.key, size: sizeOfFighter(f), slot: f.pos ?? want.get(f.key) ?? 1 }))
    .sort((a, b) => a.slot - b.slot);
  let placed = normalizeLayout(members, [cells]);
  if (placed.some((m) => m.slot === null)) {
    let at = 1;
    placed = members.map((m) => {
      const r = { ...m, slot: at };
      at += m.size;
      return r;
    });
  }
  for (const m of placed) get(s, m.id)!.pos = m.slot ?? undefined;
}

/**
 * 入れ替えのコマンドを確かめる。返り値: 場に残るモンスター（行動できる）・下がるモンスター・入るモンスター
 *   ・場とスタンバイの生きているモンスターだけ。行動を選べない場のモンスター（麻痺・眠りなど）は、同じマスのまま残す
 *   ・マスは 1〜fieldCapacity の中で、重ならないこと（サイズ k のモンスターは pos〜pos+k-1）。だれか 1 体は場に出す
 */
export function checkLineup(s: BattleState, field: LineupCell[], side: Fighter["side"] = "ally") {
  if (side === "enemy" && !s.pvp) throw new Error("入れ替えできません");
  if (!Array.isArray(field) || field.length === 0) throw new Error("場にだれもいなくなります");
  const used = new Set<number>();
  const keys = new Set<string>();
  for (const c of field) {
    const f = get(s, c.key);
    if (!f || f.side !== side || f.fainted || keys.has(c.key)) throw new Error("入れ替えできないモンスターがいます");
    keys.add(c.key);
    const pos = Number(c.pos);
    if (!Number.isInteger(pos) || pos < 1 || pos + sizeOfFighter(f) - 1 > BATTLE.fieldCapacity) throw new Error(`${f.name} が場からはみ出します`);
    for (let i = 0; i < sizeOfFighter(f); i++) {
      if (used.has(pos + i)) throw new Error("場のモンスターが重なっています");
      used.add(pos + i);
    }
  }
  // 入れ替えはプレイヤーが直接行うもの（モンスターの行動ではない）なので、麻痺・眠り・混乱などで動けないモンスターも動かせる
  const onField = fieldOf(s, side);
  return {
    stay: onField.filter((f) => keys.has(f.key)),
    out: onField.filter((f) => !keys.has(f.key)),
    in: field.map((c) => get(s, c.key)!).filter((f) => !f.onField),
  };
}

/** 場を入れ替えたあとの並びにする（倒れて場に残っていたモンスターも下げる） */
function placeLineup(s: BattleState, want: Map<string, number>, side: Fighter["side"]) {
  for (const f of s.fighters.filter((x) => x.side === side)) {
    if (want.has(f.key)) {
      f.onField = true;
      f.pos = want.get(f.key);
    } else if (f.onField) {
      f.onField = false;
      delete f.pos;
    }
  }
}

/** 入れ替えたあとの状態（画面でコマンドを選ぶため。入れ替えを確かめてから並べる） */
export function previewLineup(s: BattleState, field: LineupCell[], side: Fighter["side"] = "ally"): BattleState {
  checkLineup(s, field, side);
  const t: BattleState = structuredClone(s);
  placeLineup(t, new Map(field.map((c) => [c.key, Number(c.pos)])), side);
  return t;
}

/** 入れ替えを行う（ターンのはじめ）。入ったモンスターも、そのターンに行動する */
function applyLineup(s: BattleState, field: LineupCell[], side: Fighter["side"], log: Recorder) {
  const { out, in: entering } = checkLineup(s, field, side);
  const before = fieldPositions(s, side);
  const want = new Map(field.map((c) => [c.key, Number(c.pos)]));
  const moved = field.some((c) => before.get(c.key) !== Number(c.pos));
  const fallen = s.fighters.filter((f) => f.side === side && f.onField && f.fainted);
  placeLineup(s, want, side);
  if (!moved && out.length === 0 && entering.length === 0 && fallen.length === 0) return;
  log.begin(null, "入れ替え");
  if (out.length > 0) log.push(`${out.map((f) => f.name).join("・")} が下がった。`);
  if (entering.length > 0) log.push(`${entering.map((f) => f.name).join("・")} が戦いに加わった！`);
  if (out.length === 0 && entering.length === 0) log.push("並びを入れ替えた。");
  log.fx({ kind: "lineup", field: field.map((c) => ({ key: c.key, pos: Number(c.pos) })), out: out.map((f) => f.key), in: entering.map((f) => f.key) });
}

/** 倒れたモンスターの代わりに、場の広さに収まるスタンバイを、枠の小さい順に出せるだけ出す */
function bringReserve(s: BattleState, log: Recorder, side: Fighter["side"] = "ally") {
  // 場に誰もいなければ（バトルメンバーが全員倒れたら）、場の広さいっぱい（fieldCapacity）まで出す。
  // サイズの大きいスタンバイが、最初のバトルメンバーのサイズの合計より大きくても出てこられるように
  const empty = fieldOf(s, side).length === 0;
  // 自動入れ替えなし: 場に誰かいるうちは出さない
  if (!empty && s.manualReplace?.[side]) return;
  const capacity = empty ? BATTLE.fieldCapacity : ((side === "ally" ? s.allyCapacity : s.enemyCapacity) ?? BATTLE.fieldCapacity);
  for (;;) {
    const room = fieldRoom(s, Math.min(BATTLE.fieldCapacity, capacity), side);
    const next = reservesOf(s, side).find((f) => sizeOfFighter(f) <= room);
    if (!next) return;
    next.onField = true;
    // 代わりに入ったぶん、倒れたモンスターを場から外す（入ったモンスターのサイズに届くまで、枠の小さい順に）
    const replaces: string[] = [];
    let freed = 0;
    for (const f of s.fighters.filter((x) => x.side === side && x.onField && x.fainted).sort((a, b) => a.slot - b.slot)) {
      if (freed >= sizeOfFighter(next)) break;
      f.onField = false;
      if (next.pos === undefined && f.pos !== undefined) next.pos = f.pos;
      delete f.pos;
      freed += sizeOfFighter(f);
      replaces.push(f.key);
    }
    arrangeField(s, side);
    log.push(`${next.name} が戦いに加わった！`);
    log.fx({ kind: "enter", target: next.key, ...(replaces.length ? { replaces } : {}) });
  }
}

// ---------------------------------------------------------------- 敵の行動

/** 敵のコマンド: 使える特技と「戦う」からランダムに選ぶ */
export function enemyCommands(s: BattleState, random: () => number): Command[] {
  return fieldOf(s, "enemy").map((e) => bossCommand(s, e) ?? randomEnemyCommand(s, e, random));
}

/** ボスのフェーズ移行: HP が決めた割合以下になったフェーズを、並び順にすべて起こす */
function enterPhases(f: Fighter, log: Recorder) {
  const phases = f.pattern?.phases ?? [];
  for (const [i, ph] of phases.entries()) {
    if (f.phasesDone?.includes(i) || f.hp <= 0 || f.hp * 100 > f.stats.hp * ph.hpPercent) continue;
    (f.phasesDone ??= []).push(i);
    const name = ph.name?.trim() || "フェーズ移行";
    log.push(`── ${f.name} の様子が変わった！（${name}）`);
    log.fx({ kind: "phase", target: f.key, name });
    if (ph.text?.trim()) {
      log.push(`${f.name}「${ph.text.trim()}」`);
      log.fx({ kind: "line", target: f.key, text: ph.text.trim() });
    }
    if (ph.skillIds) f.skillIds = [...ph.skillIds];
    if (ph.rules || ph.smart != null) {
      f.pattern = { ...f.pattern!, rules: ph.rules ?? f.pattern!.rules, smart: ph.smart ?? f.pattern!.smart };
      if (ph.rules) f.patternDone = [];
    }
    if (ph.cleanse && (DOWN_STATS.some((k) => f.downs[k] > 0) || Object.keys(f.ailments ?? {}).length > 0)) {
      f.downs = noDowns();
      const statuses = Object.keys(f.ailments ?? {}).map(Number);
      f.ailments = {};
      log.push(`${f.name} の状態異常とステータスダウンが消えた！`);
      log.fx({ kind: "cure", target: f.key, statuses });
    }
    for (const stat of DOWN_STATS) {
      const pct = ph.stats?.[stat] ?? 0;
      if (!pct) continue;
      f.stats[stat] = Math.max(1, Math.round((f.stats[stat] * (100 + pct)) / 100));
      log.push(`${f.name} の${STAT_NAMES[stat]}が${pct > 0 ? "上がった" : "下がった"}！`);
    }
    if (ph.healPercent && ph.healPercent > 0) {
      const amount = Math.min(f.stats.hp - f.hp, Math.round((f.stats.hp * ph.healPercent) / 100));
      if (amount > 0) {
        f.hp += amount;
        log.push(`${f.name} の HP が ${amount} 回復した！`);
        log.fx({ kind: "heal", target: f.key, amount, hp: f.hp });
      }
    }
  }
}

/** ボスの行動の決まりで決まる行動（溜めた特技 → 決まり → 考えて動く の順）。決まらなければ null（ランダム） */
export function bossCommand(s: BattleState, e: Fighter): Command | null {
  const p = e.pattern;
  const aim = (skill: SkillDef) => (p?.smart ? bestTargetOf(s, e, skill) : undefined);
  if (e.charging) {
    const skill = s.skills[e.charging.skillId];
    if (skill) return { actor: e.key, type: "skill", skillId: skill.id, target: aim(skill), charge: "release" };
  }
  if (!p) return null;
  // ターン制限を過ぎた: 毎ターン決めた特技
  const lim = p.limit;
  if (lim?.mode === "skill" && lim.skillId && s.turn > lim.turns) {
    const skill = s.skills[lim.skillId];
    if (skill && skill.category !== "passive") {
      const say = !e.timeUp && lim.text?.trim() ? lim.text.trim() : null;
      e.timeUp = true;
      return { actor: e.key, type: "skill", skillId: skill.id, target: aim(skill), ...(say ? { say } : {}) };
    }
  }
  for (const [i, r] of p.rules.entries()) {
    const skill = s.skills[r.skillId];
    if (!skill || skill.category === "passive") continue;
    const hit =
      r.when === "turn"
        ? s.turn >= r.from && (r.every > 0 ? (s.turn - r.from) % r.every === 0 : s.turn === r.from)
        : !e.patternDone?.includes(i) && e.hp * 100 <= e.stats.hp * r.hpPercent;
    if (!hit) continue;
    if (r.when === "hp") (e.patternDone ??= []).push(i);
    return {
      actor: e.key,
      type: "skill",
      skillId: skill.id,
      target: r.charge ? undefined : aim(skill),
      ...(r.charge ? { charge: "start" as const } : {}),
      ...(r.text?.trim() ? { say: r.text.trim() } : {}),
    };
  }
  return p.smart ? { ...(autoCommand(s, e) ?? { actor: e.key, type: "fight" }), auto: true } : null;
}

/** 探索の敵のふだんの行動: 使える特技と「戦う」から同じ確率で選ぶ */
function randomEnemyCommand(s: BattleState, e: Fighter, random: () => number): Command {
  {
    const usable = hasAilment(s, e, "seal")
      ? []
      : e.skillIds
          .map((id) => s.skills[id])
          .filter((sk) => sk && sk.category !== "passive" && mpCostOf(e, sk) <= e.mp && !typeSealOf(s, e, sk) && (!sk.revive || fallenOf(s, e.side).length > 0));
    const pick = [FIGHT, ...usable][Math.floor(random() * (usable.length + 1))];
    // 反転の結界のあいだの回復は、相手（味方側）に向ける
    const foes = healAtFoes(s, pick) ? fieldOf(s, "ally") : [];
    return pick.id === 0
      ? { actor: e.key, type: "fight" as const }
      : { actor: e.key, type: "skill" as const, skillId: pick.id, ...(foes.length ? { target: foes[Math.floor(random() * foes.length)].key } : {}) };
  }
}

// ---------------------------------------------------------------- 1 ターン

/** プレイヤーのコマンドを検証して、足りない分は「戦う」で補う（side: 対戦の相手側なら enemy） */
export function normalizeCommands(s: BattleState, commands: Command[], side: Fighter["side"] = "ally"): Command[] {
  const result: Command[] = [];
  let itemUsed = false;
  const switching = new Set<string>();
  // 交代で場のサイズが合計を超えないように（同じターンの交代をまとめて数える）
  let room = fieldRoom(s, BATTLE.fieldCapacity, side);
  // 入れ替え: 場に残るモンスターだけがこのターンに行動する（下がった・入ったモンスターは行動しない）
  const lineups = commands.filter((c) => c.type === "lineup");
  if (lineups.length > 1) throw new Error("入れ替えは 1 ターンに 1 回までです");
  const lineup = lineups[0];
  if (lineup) {
    if (commands.some((c) => c.type === "switch")) throw new Error("入れ替えと交代はいっしょに選べません");
    // 入れ替えたあとの場のモンスター（入ったモンスターも含む）のコマンドを確かめる
    const field = lineup.field.map((c) => ({ key: c.key, pos: Number(c.pos) }));
    const after = previewLineup(s, field, side);
    return [{ actor: "lineup", type: "lineup", field }, ...normalizeCommands(after, commands.filter((c) => c.type !== "lineup"), side)];
  }
  for (const ally of fieldOf(s, side)) {
    const c = commands.find((x) => x.actor === ally.key);
    if (!c) {
      result.push({ actor: ally.key, type: "fight" });
      continue;
    }
    if (c.type === "skill") {
      const sk = s.skills[c.skillId];
      if (!sk || !ally.skillIds.includes(c.skillId)) throw new Error("その特技は使えません");
    } else if (c.type === "item") {
      if (s.pvp) throw new Error("対戦ではアイテムを使えません");
      if (itemUsed) throw new Error("アイテムは 1 ターンに 1 回までです");
      if (!c.effect) throw new Error("アイテムの効果がわかりません");
      const side = itemTargetSide(c.effect);
      if (side !== "none") {
        const target = c.target ? get(s, c.target) : undefined;
        if (!target || target.side !== side || target.fainted || !target.onField) throw new Error("アイテムの対象が不正です");
      }
      itemUsed = true;
    } else if (c.type === "switch") {
      const w = get(s, c.with);
      if (!w || w.side !== side || w.onField || w.fainted || switching.has(w.key)) {
        throw new Error("交代できる相手ではありません");
      }
      if (sizeOfFighter(w) > room + sizeOfFighter(ally)) throw new Error(`${w.name} は大きくて場に入りきりません`);
      room += sizeOfFighter(ally) - sizeOfFighter(w);
      switching.add(w.key);
    }
    result.push(c);
  }
  return result;
}

/**
 * 行動の素早さの補正（%）。補正のある特技（speedMod）を使うならその値だけ（パッシブの補正は無視）、
 * それ以外の行動（「戦う」・補正のない特技・アイテムなど）はパッシブ特技・装備の補正（actionSpeed）
 */
export function actionSpeedPercent(s: BattleState, f: Pick<Fighter, "actionSpeed">, c: Command): number {
  const skill = c.type === "skill" ? skillOf(s, c.skillId) : undefined;
  if (skill?.speedMod) return skill.speedMod;
  return f.actionSpeed ?? 0;
}

const priority = (c: Command) => (c.type === "switch" || c.type === "defend" ? 0 : c.type === "item" ? 1 : 2);

export function runTurn(
  prev: BattleState,
  playerCommands: Command[],
  random: () => number = Math.random,
  /** 対戦: 相手側（enemy）のプレイヤーのコマンド。足りない分は「戦う」。省略すると AI（autoCommand）が動かす（登録パーティとの対戦） */
  opponentCommands?: Command[],
): BattleState {
  if (prev.result) throw new Error("この戦闘は終わっています");
  const s: BattleState = structuredClone(prev);
  const log = new Recorder();
  const allyCommands = normalizeCommands(s, playerCommands, "ally");
  const allyCount = allyCommands.length;
  const commands = [
    ...allyCommands,
    ...(!s.pvp
      ? enemyCommands(s, random)
      : opponentCommands
        ? normalizeCommands(s, opponentCommands, "enemy")
        : fieldOf(s, "enemy").map((f): Command => ({ ...(autoCommand(s, f) ?? { actor: f.key, type: "fight" }), auto: true }))),
  ];

  const speedRoll = new Map(
    commands.filter((c) => c.type !== "lineup").map((c) => {
      const f = get(s, c.actor)!;
      const rate = Math.max(0, 1 + actionSpeedPercent(s, f, c) / 100);
      return [c.actor, effectiveStat(f, "spd") * rate * (1 - BATTLE.variance + random() * BATTLE.variance * 2)];
    }),
  );
  // 入れ替えはターンのはじめに（味方 → 相手の順）
  for (const [side, list] of [["ally", commands.slice(0, allyCount)], ["enemy", commands.slice(allyCount)]] as const) {
    const c = list.find((x) => x.type === "lineup");
    if (c?.type === "lineup") applyLineup(s, c.field, side, log);
  }
  const ordered = commands.filter((c) => c.type !== "lineup");
  // 結界で順番が反転しているときは、遅いほうから（防御・交代・アイテムが先なのは同じ）
  const dir = speedReversed(s) ? -1 : 1;
  ordered.sort((a, b) => priority(a) - priority(b) || dir * (speedRoll.get(b.actor)! - speedRoll.get(a.actor)!));

  for (const c of ordered) {
    if (s.result) break;
    const actor = get(s, c.actor);
    if (!actor || actor.fainted || !actor.onField) continue;
    // 麻痺・眠り: 行動できない（自分の番を 1 回数える）
    const blocked = [...ailmentsOf(s, actor, "paralysis"), ...ailmentsOf(s, actor, "sleep")][0];
    if (blocked) {
      log.begin(actor.key, blocked.def.name);
      log.push(`${actor.name} は ${blocked.def.name}で動けない！`);
      log.fx({ kind: "skip", target: actor.key, reason: blocked.def.name });
      tickOwnTurn(s, actor, "paralysis", log);
      tickOwnTurn(s, actor, "sleep", log);
    } else {
      // オート・AI の行動は、実行する直前にいまの状況で選び直す（ターンのはじめに選んだあと、先に動いた相手が身代わりを張った・耐性が変わったなど）
      const tactic = c.tactic && c.tactic in TACTICS ? c.tactic : undefined;
      const fresh = c.auto ? autoCommand(s, tactic ? { ...actor, tactic } : actor) : null;
      const c0: Command = fresh ? { ...fresh, tactic: c.tactic, auto: true } : c;
      const adjusted = adjustForAilments(s, actor, c0, log, random);
      // 溜めた特技を、封印・混乱などで放てなかった: 溜めた力は消える
      if (c.type === "skill" && c.charge && adjusted !== c && actor.charging) {
        actor.charging = null;
        log.push(`${actor.name} の溜めた力が消えた！`);
        log.fx({ kind: "charge", target: actor.key, name: null });
      }
      act(s, actor, adjusted, log, random);
      s.result = judge(s);
      // 複数回行動: 2 回目からは、使える特技から効果的なものを自動で選ぶ。防御した番は防御だけで終わる
      // （戦闘中にまとめて切り替えた作戦があれば、そちらで考える）
      const extra = c0.type === "defend" ? 0 : rollCount(actor.multiAction, random) - 1;
      for (let i = 0; i < extra; i++) {
        if (s.result || actor.fainted || !actor.onField) break;
        const auto = autoCommand(s, tactic ? { ...actor, tactic } : actor);
        if (!auto) break;
        act(s, actor, adjustForAilments(s, actor, auto, log, random), log, random, true);
        s.result = judge(s);
      }
    }
    // 封印は、動けなかった番も 1 回と数える
    tickOwnTurn(s, actor, "seal", log);
    tickOwnTurn(s, actor, "type_seal", log);
    // 魅了も自分の番で数える
    tickOwnTurn(s, actor, "charm", log);
    // 毒: 自分の番のあとに、最大 HP の value % のダメージ
    if (!s.result && !actor.fainted) {
      for (const x of ailmentsOf(s, actor, "poison")) {
        if (actor.fainted) break;
        const amount = Math.max(1, Math.floor((actor.stats.hp * (x.def.value ?? 0)) / 100));
        log.begin(actor.key, x.def.name);
        log.push(`${actor.name} は ${x.def.name}に苦しんでいる！`);
        damage(s, actor, amount, log, {}, random);
      }
      tickOwnTurn(s, actor, "poison", log);
      s.result = judge(s);
    }
    // 死亡カウント: 自分の番が終わるたびに 1 減り、0 で倒れる
    if (!s.result && !actor.fainted && hasAilment(s, actor, "doom")) {
      log.begin(actor.key, null);
      tickDoom(s, actor, log, random);
      s.result = judge(s);
    }
  }

  for (const f of s.fighters) f.defending = false;
  if (!s.result) countDownUps(s, log);
  if (!s.result) countDownAilments(s, log, random);
  if (!s.result) countDownBarrier(s, log);
  // ダメージチャレンジ: 決めたターン数が終わったら終わり
  if (!s.result && s.challenge && s.turn >= s.challenge.turns) {
    s.result = "won";
    log.push(`${s.challenge.turns} ターンが終わった！ 与えたダメージの合計は ${s.challenge.damage.toLocaleString()}！`);
  }
  // ボスのターン制限（負けになるもの）: 決めたターンが終わっても倒れていなければ時間切れ
  let timeUp = false;
  if (!s.result) {
    const boss = s.fighters.find((f) => !f.fainted && f.pattern?.limit?.mode === "lose" && s.turn >= f.pattern.limit.turns);
    if (boss) {
      timeUp = true;
      s.result = "lost";
      log.begin(boss.key, null);
      const text = boss.pattern!.limit!.text?.trim();
      if (text) {
        log.push(`${boss.name}「${text}」`);
        log.fx({ kind: "line", target: boss.key, text });
      }
      log.push("時間切れ！");
      log.fx({ kind: "time_up", target: boss.key });
    }
  }
  // ボスのセリフ: 戦闘の最後（勝った / 負けた）
  if (s.result === "won" || s.result === "lost") {
    const ending = (s.lines ?? []).filter((l) => l.trigger === s.result && !l.done);
    if (ending.length) log.begin(null, null);
    for (const l of ending) speak(s, l, log);
  }
  // 対戦は 2 人が同じログを見るので、どちらから見てもおかしくない言い方にする
  if (s.result && s.pvp) log.push("勝負あり！");
  else if (s.result === "won" && !s.challenge) log.push("戦闘に勝利した！");
  else if (s.result === "lost") log.push(timeUp ? "時間内に倒せなかった…" : "パーティは全滅してしまった…");
  s.log.push(log.lines);
  (s.events ??= []).push(log.groups);
  s.turn += 1;
  return s;
}

/**
 * 混乱・封印のときのコマンドの置き換え
 *   混乱: 味方も含めた場のだれかを「戦う」で攻撃する（自分以外。だれもいなければ自分）
 *   封印: 特技は使えず「戦う」になる
 */
function adjustForAilments(s: BattleState, actor: Fighter, c: Command, log: Recorder, random: () => number): Command {
  // 魅了: 自分か味方（場にいるもの）を「戦う」で攻撃する
  const charm = ailmentsOf(s, actor, "charm")[0];
  if (charm) {
    const own = fieldOf(s, actor.side);
    const target = own.length ? own[Math.floor(random() * own.length)] : actor;
    log.begin(actor.key, charm.def.name);
    log.push(`${actor.name} は ${charm.def.name}されている！`);
    return { actor: actor.key, type: "fight", target: target.key, anyTarget: true } as Command;
  }
  const confusion = ailmentsOf(s, actor, "confusion")[0];
  if (confusion) {
    const others = s.fighters.filter((f) => f.onField && !f.fainted && f.key !== actor.key);
    const target = others.length ? others[Math.floor(random() * others.length)] : actor;
    log.begin(actor.key, confusion.def.name);
    log.push(`${actor.name} は ${confusion.def.name}している！`);
    return { actor: actor.key, type: "fight", target: target.key, anyTarget: true } as Command;
  }
  if (c.type === "skill" && hasAilment(s, actor, "seal")) {
    const seal = ailmentsOf(s, actor, "seal")[0];
    log.begin(actor.key, seal.def.name);
    log.push(`${actor.name} は ${seal.def.name}されていて特技が使えない！`);
    const t = c.target ? get(s, c.target) : undefined;
    return { actor: actor.key, type: "fight", target: t && t.side !== actor.side ? t.key : undefined };
  }
  // タイプ封印: そのタイプの特技は使えず、かわりに「戦う」
  const sk = c.type === "skill" ? s.skills[c.skillId] : undefined;
  const typeSeal = sk ? typeSealOf(s, actor, sk) : undefined;
  if (c.type === "skill" && sk && typeSeal) {
    log.begin(actor.key, typeSeal.def.name);
    log.push(
      typeSeal.field ? `${typeSeal.def.name}で ${actor.name} は ${sk.name} が使えない！` : `${actor.name} は ${typeSeal.def.name}されていて ${sk.name} が使えない！`,
    );
    const t = c.target ? get(s, c.target) : undefined;
    return { actor: actor.key, type: "fight", target: t && t.side !== actor.side ? t.key : undefined };
  }
  return c;
}

/** ターンの終わりに、結界の残りを 1 減らす。0 になったら消える */
function countDownBarrier(s: BattleState, log: Recorder) {
  if (!s.barrier) return;
  s.barrier.turns -= 1;
  if (s.barrier.turns > 0) return;
  log.begin(null, null);
  log.push(`${s.barrier.name}の効果が切れた。`);
  log.fx({ kind: "barrier", barrier: null });
  s.barrier = null;
}

/**
 * 結界を張る（特技の効果のうち結界のもの。相手の数にかかわらず 1 回だけ）。
 * 結界は 1 つだけで、別の結界を張ると前の結界はなくなる（同じ結界を張り直すと、ターンが戻る）
 */
function applyBarrier(s: BattleState, actor: Fighter, skill: SkillDef, log: Recorder, random: () => number) {
  const parts = skill.effects.flatMap((eff) => {
    const def = s.statusEffects[eff.status_effect_id];
    return def?.effect_type === "barrier" && def.barrierKind ? [{ eff, def }] : [];
  });
  if (parts.length === 0) return;
  const chance = Math.min(100, Math.max(...parts.map((p) => p.eff.chance + chanceBonus(actor.skillMods, skill))));
  if (random() * 100 >= chance) {
    log.push(`しかし、${skill.name}は張れなかった。`);
    return;
  }
  const turns = Math.max(
    ...parts.map(({ def }) => {
      const min = Math.max(1, def.turnsMin ?? 1);
      return min + Math.floor(random() * (Math.max(min, def.turnsMax ?? min) - min + 1));
    }),
  );
  const prev = s.barrier;
  s.barrier = {
    name: skill.name,
    turns,
    effects: parts.map(({ def }) => ({ statusId: def.id, name: def.name, kind: def.barrierKind!, value: def.value ?? null, typeId: def.skillTypeId ?? null })),
  };
  if (prev && prev.name !== skill.name) log.push(`${prev.name}が消えた！`);
  log.push(`${skill.name}が張られた！（${turns} ターン）`);
  log.fx({ kind: "barrier", barrier: structuredClone(s.barrier) });
}

/** ターンの終わりに、混乱は chance % で治り、耐性低下・生き残る状態は残りを 1 減らす */
function countDownAilments(s: BattleState, log: Recorder, random: () => number) {
  for (const f of s.fighters) {
    if (f.fainted || !f.ailments) continue;
    for (const x of ailmentsOf(s, f, "confusion")) {
      if (random() * 100 < (x.def.chance ?? 0)) cureAilment(f, x.id, x.def, log, "正気に戻った！");
    }
    for (const x of [...ailmentsOf(s, f, "resist_down"), ...ailmentsOf(s, f, "resist_up"), ...ailmentsOf(s, f, "endure"), ...ailmentsOf(s, f, "substitute"), ...ailmentsOf(s, f, "damage_taken"), ...ailmentsOf(s, f, "auto_revive"), ...ailmentsOf(s, f, "destiny_bond")]) {
      if (x.a.turns === null) continue;
      x.a.turns -= 1;
      if (x.a.turns <= 0) cureAilment(f, x.id, x.def, log);
    }
  }
}

/** ターンの終わりに、ステータスアップの残りターンを 1 減らす。0 になったら切れる */
function countDownUps(s: BattleState, log: Recorder) {
  let begun = false;
  for (const f of s.fighters) {
    for (const stat of DOWN_STATS) {
      const buff = f.buffs?.[stat];
      if (!buff) continue;
      buff.turns -= 1;
      if (buff.turns > 0) continue;
      delete f.buffs![stat];
      if (f.fainted) continue;
      if (!begun) {
        log.begin(null, null);
        begun = true;
      }
      log.push(`${f.name} の${STAT_NAMES[stat]}アップ（特技）が切れた。`);
      log.fx({ kind: "buffend", target: f.key, stat });
    }
    if (!f.ups) continue;
    for (const stat of DOWN_STATS) {
      const up = f.ups[stat];
      if (!up) continue;
      up.turns -= 1;
      if (up.turns > 0) continue;
      delete f.ups[stat];
      if (f.fainted) continue;
      if (!begun) {
        log.begin(null, null);
        begun = true;
      }
      log.push(`${f.name} の${STAT_NAMES[stat]}アップが切れた。`);
      log.fx({ kind: "upend", target: f.key, stat });
    }
  }
}

const STAT_NAMES: Record<DownStat, string> = { atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };

/** アイテムの効果を 1 体に与える */
function applyItemTo(s: BattleState, f: Fighter, e: Exclude<ItemEffect, { kind: "recruit_boost" }>, log: Recorder, random: () => number) {
  switch (e.kind) {
    case "heal_hp": {
      const amount = e.mode === "percent" ? Math.floor((f.stats.hp * e.amount) / 100) : e.amount;
      restoreHp(s, f, Math.max(0, amount), log, {}, random);
      return;
    }
    case "heal_mp": {
      const amount = e.mode === "percent" ? Math.floor((f.stats.mp * e.amount) / 100) : e.amount;
      const gained = Math.max(0, Math.min(amount, f.stats.mp - f.mp));
      f.mp += gained;
      log.push(`${f.name} の MP が ${gained} 回復した。`);
      log.fx({ kind: "mp", target: f.key, mp: f.mp, gain: gained });
      return;
    }
    case "stat_up": {
      const ups = (f.ups ??= {});
      const cur = ups[e.stat];
      const stages = Math.min(BATTLE.maxUpStages, (cur?.stages ?? 0) + e.stages);
      const turns = Math.max(cur?.turns ?? 0, e.turns);
      ups[e.stat] = { stages, turns };
      log.push(`${f.name} の${STAT_NAMES[e.stat]}が上がった！（${stages} 段階・あと ${turns} ターン）`);
      log.fx({ kind: "up", target: f.key, stat: e.stat, stages, turns });
      return;
    }
    case "cure": {
      // ステータスダウンも、ほかの状態異常もすべて治す
      const had = DOWN_STATS.some((k) => f.downs[k] > 0) || Object.keys(f.ailments ?? {}).length > 0;
      f.downs = noDowns();
      const statuses = Object.keys(f.ailments ?? {}).map(Number);
      f.ailments = {};
      log.push(had ? `${f.name} の状態異常が治った！` : `${f.name} には治すものがなかった。`);
      log.fx({ kind: "cure", target: f.key, statuses });
      return;
    }
  }
}

/**
 * 対戦の降参。その場で戦闘が終わり、降参した側の負け（side: 降参した側。ally ならホストの負け = lost）
 */
export function surrenderBattle(state: BattleState, side: Fighter["side"], name: string): BattleState {
  if (state.result) throw new Error("この戦闘はすでに終わっています");
  const s: BattleState = structuredClone(state);
  s.result = side === "ally" ? "lost" : "won";
  s.log.push([`${name} は降参した…`]);
  (s.events ??= []).push([]);
  s.turn += 1;
  return s;
}

/**
 * 対戦の相手側から見た状態（味方と敵を入れ替える）。サーバーはホストを味方として持ち、ゲストにはこれで返す
 */
export function mirrorBattle(state: BattleState): BattleState {
  const s: BattleState = structuredClone(state);
  for (const f of s.fighters) f.side = f.side === "ally" ? "enemy" : "ally";
  s.result = s.result === "won" ? "lost" : s.result === "lost" ? "won" : s.result;
  [s.allyCapacity, s.enemyCapacity] = [s.enemyCapacity, s.allyCapacity];
  if (s.manualReplace) s.manualReplace = { ally: s.manualReplace.enemy, enemy: s.manualReplace.ally };
  return s;
}

/**
 * 戦闘から逃げる（必ず逃げられる）。探索中なら探索をあきらめることになる。
 * ターンは使わず、その場で戦闘を終える。
 */
export function fleeBattle(state: BattleState): BattleState {
  if (state.result) throw new Error("この戦闘はすでに終わっています");
  const s: BattleState = structuredClone(state);
  s.result = "fled";
  s.log.push(["パーティは戦闘から逃げ出した…", "探索をあきらめた。"]);
  (s.events ??= []).push([]);
  s.turn += 1;
  return s;
}

function pickTargets(s: BattleState, actor: Fighter, target: SkillTarget, chosen: string | undefined, random: () => number) {
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  switch (target) {
    case "self":
      return [actor];
    case "all_enemies":
      return foes;
    case "all_allies":
      return friends;
    case "everyone":
      // 敵味方の全員（相手 → 自分の側の順）
      return [...foes, ...friends];
    case "enemy":
    case "ally": {
      const pool = target === "enemy" ? foes : friends;
      const c = chosen ? pool.find((f) => f.key === chosen) : undefined;
      // 狙った相手が倒れていたら、別の相手を狙う
      return c ? [c] : pool.length ? [pool[Math.floor(random() * pool.length)]] : [];
    }
  }
}

function act(s: BattleState, actor: Fighter, c: Command, log: Recorder, random: () => number, extra = false) {
  switch (c.type) {
    case "defend":
      actor.defending = true;
      log.begin(actor.key, "防御");
      log.push(`${actor.name} は身を守っている。`);
      log.fx({ kind: "defend", target: actor.key });
      return;
    case "switch": {
      const w = get(s, c.with);
      if (!w || w.fainted || w.onField || sizeOfFighter(w) > fieldRoom(s, BATTLE.fieldCapacity, actor.side) + sizeOfFighter(actor)) return;
      actor.onField = false;
      w.onField = true;
      if (actor.pos !== undefined) w.pos = actor.pos;
      delete actor.pos;
      arrangeField(s, actor.side);
      log.begin(actor.key, "交代");
      log.push(`${actor.name} と ${w.name} が入れ替わった。`);
      log.fx({ kind: "switch", out: actor.key, in: w.key });
      return;
    }
    case "item": {
      const e = c.effect;
      const name = c.itemName ?? "アイテム";
      if (!e) return;
      log.begin(actor.key, name);
      if (e.kind === "recruit_boost") {
        const t = c.target ? get(s, c.target) : undefined;
        if (!t || t.fainted) {
          log.push(`${actor.name} は ${name} を使おうとしたが、相手がいなかった。`);
          return;
        }
        (s.itemBoosts[t.key] ??= []).push(e.multiplier);
        log.push(`${actor.name} は ${name} を使った！ ${t.name} が仲間になりやすくなった。`);
        log.fx({ kind: "item", target: t.key });
        return;
      }
      // 味方に使う（1 体なら選んだ味方。倒れていたら効かない / 全体なら場の味方全員）
      const targets = e.target === "all" ? fieldOf(s, actor.side) : [c.target ? get(s, c.target) : undefined];
      log.push(`${actor.name} は ${name} を使った！`);
      const alive = targets.filter((t): t is Fighter => !!t && !t.fainted);
      if (alive.length === 0) log.push("しかし、効果がなかった。");
      for (const t of alive) applyItemTo(s, t, e, log, random);
      return;
    }
    case "fight":
    case "skill": {
      const skill = c.type === "fight" ? FIGHT : skillOf(s, c.skillId);
      if (!skill) return;
      // ボスの溜め: そのターンは力を溜めるだけ（MP は放つときに払う）
      if (c.type === "skill" && c.charge === "start") {
        log.begin(actor.key, "溜め");
        if (c.say) {
          log.push(`${actor.name}「${c.say}」`);
          log.fx({ kind: "line", target: actor.key, text: c.say });
        }
        actor.charging = { skillId: skill.id, name: skill.name };
        log.push(`${actor.name} は力を溜めている…！`);
        log.fx({ kind: "charge", target: actor.key, name: skill.name });
        return;
      }
      log.begin(actor.key, skill.id === 0 ? "攻撃" : skill.name);
      if (c.type === "skill" && c.charge === "release" && actor.charging) {
        actor.charging = null;
        log.fx({ kind: "charge", target: actor.key, name: null });
      }
      if (c.type === "skill" && c.say && c.charge !== "release") {
        log.push(`${actor.name}「${c.say}」`);
        log.fx({ kind: "line", target: actor.key, text: c.say });
      }
      const mpCost = mpCostOf(actor, skill);
      if (mpCost > actor.mp) {
        log.push(`${actor.name} は ${skill.name} を使おうとしたが、MP が足りない！`);
        log.fx({ kind: "nomp", target: actor.key });
        return;
      }
      actor.mp -= mpCost;
      if (mpCost > 0) log.fx({ kind: "mp", target: actor.key, mp: actor.mp });
      if (extra) log.push(`${actor.name} の追加行動！`);
      log.push(skill.id === 0 ? `${actor.name} の攻撃！` : `${actor.name} の ${skill.name}！`);
      // ダイス・スロット: 出た特技を使う（MP は払わない。相手は自動で選ぶ）
      if (skill.gamble) {
        const sub = rollGamble(s, actor, skill, c.type === "skill" ? c.slotStops : undefined, log, random);
        if (!sub) {
          log.push("しかし、何も起きなかった。");
          return;
        }
        log.begin(actor.key, sub.name);
        log.push(`${actor.name} の ${sub.name}！`);
        performSkill(s, actor, sub, { actor: actor.key, type: "skill", skillId: sub.id, target: bestTargetOf(s, actor, sub) }, log, random);
        return;
      }
      performSkill(s, actor, skill, c, log, random);
    }
  }
}

/** ダイス・スロットを振って、出た特技（威力・付与率を変えたもの）を返す。何も出なければ null */
function rollGamble(s: BattleState, actor: Fighter, skill: SkillDef, stops: number[] | undefined, log: Recorder, random: () => number): SkillDef | null {
  const g = skill.gamble!;
  const pick = (id: number | null | undefined) => {
    const sub = id ? s.skills[id] : undefined;
    // ダイス・スロット・パッシブの特技は出せない
    return sub && !sub.gamble && sub.category !== "passive" ? sub : null;
  };
  if (g.kind === "dice") {
    const face = rollDice(skill.id, g.faces, actor.gambleMods, random);
    log.push(`出目は ${face}！`);
    log.fx({ kind: "gamble", target: actor.key, dice: face });
    const f = g.faces.find((x) => x.face === face);
    const sub = pick(diceFaceSkill(f, actor.diceTables?.[String(skill.id)]));
    const b = faceBoost(f);
    return sub ? boostSkill(sub, b.power, b.chance) : null;
  }
  const result = spinSlot(g, skill.id, { seed: s.seed ?? 0, turn: s.turn, actor: actor.key, mods: actor.gambleMods }, stops, random);
  const labels = result.map((id) => g.symbols.find((x) => x.id === id)?.label ?? "？");
  const hit = matchedSymbol(result);
  log.push(`【${labels.join("｜")}】`);
  log.fx({ kind: "gamble", target: actor.key, symbols: labels, matched: hit !== null });
  if (hit === null) {
    log.push("揃わなかった…");
    return pick(pickMiss(g.miss, random));
  }
  const sym = g.symbols.find((x) => x.id === hit)!;
  log.push(`${sym.name}が揃った！`);
  const sub = pick(sym.skillId);
  const b = symbolBoost(g, sym);
  return sub ? boostSkill(sub, b.power, b.chance) : null;
}

/** ダイスの出目・スロットで揃ったとき: 威力・付与率を rate % にした特技 */
function boostSkill(skill: SkillDef, power: number, chance: number): SkillDef {
  if (power === 100 && chance === 100) return skill;
  const p = power / 100;
  const c = (x: number) => Math.min(100, (x * chance) / 100);
  return {
    ...skill,
    power: skill.power * p,
    statCurve: skill.statCurve?.map((pt) => ({ ...pt, min: pt.min * p, max: pt.max * p })) ?? skill.statCurve,
    effects: skill.effects.map((e) => ({ ...e, chance: c(e.chance) })),
    buffs: skill.buffs?.map((b) => ({ ...b, chance: c(b.chance ?? 100) })),
  };
}

/** ダイス・スロットで出た特技を使う相手（1 体を狙う特技は、いちばん効果のありそうな相手） */
function bestTargetOf(s: BattleState, actor: Fighter, skill: SkillDef): string | undefined {
  if (skill.revive) return fallenOf(s, actor.side)[0]?.key;
  if (skill.target !== "enemy" && skill.target !== "ally") return undefined;
  const pool = fieldOf(s, skill.target === "enemy" ? (actor.side === "ally" ? "enemy" : "ally") : actor.side);
  if (pool.length === 0) return undefined;
  return pool.reduce((a, b) => (sumParts(skillValueParts(s, actor, b, skill)) > sumParts(skillValueParts(s, actor, a, skill)) ? b : a)).key;
}

/** 特技（「戦う」も）を使う（MP は払ったあと。名前のメッセージも出したあと） */
function performSkill(s: BattleState, actor: Fighter, skill: SkillDef, c: Extract<Command, { type: "fight" | "skill" }>, log: Recorder, random: () => number) {
  // 複数回ヒット: 回数は使うたびに 1 回決める。同じ相手に、命中・ダメージ・追加効果をヒットごとに判定（倒れたら止まる）
  const hits = hitSpecsFor(actor, skill).reduce((n, spec) => n * rollCount(spec, random), 1);
  if (hits > 1) log.push(`${hits} 回連続！`);
  // 混乱の攻撃は、味方も含めた相手（adjustForAilments が決める）
  const forced = (c as { anyTarget?: boolean }).anyTarget && c.target ? get(s, c.target) : undefined;
  // 1 体にでも当たったか（自分への効果の条件）と、与えたダメージの合計（吸収）
  const outcome = { hit: false, dealt: 0, struck: [] as Fighter[] };
  // 蘇生: 倒れた味方を確率で生き返らせる（ヒット数・身代わりは関係なし）
  if (skill.revive) {
    const targets = reviveTargets(s, actor, skill, c.target, random);
    if (targets.length === 0) log.push("しかし、倒れた仲間はいない。");
    for (const t of targets) reviveFighter(s, t, skill.revive, log, random, outcome);
  }
  // 反転の結界のあいだは、回復の特技で相手を選べる（結界が先に消えていたら、ふつうに味方へ）
  const chosen = c.target ? get(s, c.target) : undefined;
  const aim: SkillTarget =
    chosen && chosen.side !== actor.side && healAtFoes(s, skill) ? (skill.target === "ally" ? "enemy" : "all_enemies") : skill.target;
  for (const aimed of skill.revive ? [] : forced && !forced.fainted ? [forced] : pickTargets(s, actor, aim, c.target, random)) {
    // 使い手が倒れたら（道連れ・反射など）、残りの相手には当たらない
    if (actor.fainted) break;
    // 身代わり: 味方の受ける攻撃を、身代わりの状態の味方がすべて受ける（全体攻撃なら当たる数だけ受ける）
    const t = substituteFor(s, actor, aimed, skill, log);
    for (let i = 0; i < hits; i++) {
      if (t.fainted || actor.fainted) break;
      applySkillTo(s, actor, t, skill, log, random, outcome);
    }
  }
  // 結界（相手の数にかかわらず 1 回）
  applyBarrier(s, actor, skill, log, random);
  // 吸収: 与えたダメージの drainPercent % だけ自分の HP を回復する
  if (skill.drainPercent && outcome.dealt > 0 && !actor.fainted) {
    const amount = Math.floor((outcome.dealt * skill.drainPercent) / 100);
    if (amount > 0) restoreHp(s, actor, amount, log, { message: (n) => `${actor.name} は HP を ${n} 吸収した！` }, random);
  }
  const cond = skill.self?.condition ?? "always";
  if (skill.self && (cond === "always" || (cond === "hit") === outcome.hit)) applySelfEffects(s, actor, skill.self, log, random);
  // カウンター: 攻撃を受けた相手が、攻撃のあとで反撃する
  runCounters(s, actor, skill, outcome.struck, log, random);
  // 怒り: 決まった攻撃を受けたボスが、たまると怒る
  runRages(s, actor, skill, outcome.struck, log, random);
}

/** 怒り（BossRage）: 攻撃を受けたボスが数え、たまったら怒る */
function runRages(s: BattleState, actor: Fighter, skill: SkillDef, struck: Fighter[], log: Recorder, random: () => number) {
  if (skill.category !== "attack") return;
  for (const t of [...new Set(struck)]) {
    const rages = t.pattern?.rages ?? [];
    if (!rages.length || t.fainted || !t.onField || t.side === actor.side) continue;
    for (const [i, r] of rages.entries()) {
      const any = r.elementIds.length === 0 && r.typeIds.length === 0;
      const match =
        any || (skill.element_id != null && r.elementIds.includes(skill.element_id)) || (skill.typeId != null && r.typeIds.includes(skill.typeId));
      if (!match || t.fainted) continue;
      const times = t.rageTimes?.[i] ?? 0;
      if (r.max && times >= r.max) continue;
      const hits = (t.rageHits ??= [])[i] = (t.rageHits[i] ?? 0) + 1;
      if (hits < Math.max(1, r.count)) continue;
      t.rageHits[i] = 0;
      ((t.rageTimes ??= [])[i] = times + 1);
      log.begin(t.key, "怒り");
      log.push(`${t.name} は怒った！`);
      log.fx({ kind: "rage", target: t.key, times: times + 1 });
      if (r.text?.trim()) {
        log.push(`${t.name}「${r.text.trim()}」`);
        log.fx({ kind: "line", target: t.key, text: r.text.trim() });
      }
      for (const stat of DOWN_STATS) {
        const pct = r.stats?.[stat] ?? 0;
        if (!pct) continue;
        t.stats[stat] = Math.max(1, Math.round((t.stats[stat] * (100 + pct)) / 100));
        log.push(`${t.name} の${STAT_NAMES[stat]}が${pct > 0 ? "上がった" : "下がった"}！`);
      }
      const counter = r.skillId ? s.skills[r.skillId] : undefined;
      if (!counter || hasAilment(s, t, "paralysis") || hasAilment(s, t, "sleep")) continue;
      log.push(`${t.name} の ${counter.name}！`);
      const single = counter.target === "enemy" && !actor.fainted && actor.onField;
      performSkill(s, t, counter, { actor: t.key, type: "skill", skillId: counter.id, target: single ? actor.key : undefined }, log, random);
    }
  }
}

/**
 * 身代わり: aimed と同じ側の場に「身代わり」の状態（substitute）の仲間がいれば、攻撃はその仲間が受ける。
 * 攻撃の特技（「戦う」も）と、相手の側に使う補助の特技（状態異常・ステータスダウンなど）。
 * 回復・味方に使う特技・ignoreSubstitute の特技・身代わり本人を狙ったもの・本人が使うものは、そのまま
 */
function substituteFor(s: BattleState, actor: Fighter, aimed: Fighter, skill: SkillDef, log: Recorder): Fighter {
  const cover = coverOf(s, actor, aimed, skill);
  if (cover === aimed) return aimed;
  log.push(`${cover.name} が ${aimed.name} の身代わりになった！`);
  return cover;
}

/** 特技が実際に当たる相手（身代わりがいればその仲間。ログは出さない。自動の行動の見積もりにも使う） */
function coverOf(s: BattleState, actor: Fighter, aimed: Fighter, skill: SkillDef): Fighter {
  if (skill.ignoreSubstitute) return aimed;
  if (skill.category !== "attack" && !(skill.category === "support" && aimed.side !== actor.side)) return aimed;
  if (hasAilment(s, aimed, "substitute")) return aimed;
  return fieldOf(s, aimed.side).find((f) => f !== aimed && f !== actor && hasAilment(s, f, "substitute")) ?? aimed;
}

/** 状態異常を自分にかける（耐性・反射はなし） */
function applyStatusToSelf(s: BattleState, f: Fighter, def: StatusEffectDef, log: Recorder, random: () => number) {
  if (def.effect_type !== "stat_down" || !def.stat) {
    applyAilment(s, f, def, log, random);
    return;
  }
  const before = f.downs[def.stat];
  f.downs[def.stat] = Math.min(BATTLE.maxDownStages, before + (def.stages ?? 1));
  log.fx({ kind: "down", target: f.key, stat: def.stat, stages: f.downs[def.stat], changed: f.downs[def.stat] !== before });
  log.push(f.downs[def.stat] === before ? `${f.name} の ${def.name} はこれ以上効かない。` : `${f.name} に ${def.name}！（${f.downs[def.stat]} 段階）`);
}

/** 特技を使った本人への効果（状態異常 → ステータスアップ・デバフ解除 → HP → 自爆 の順）。耐性・反射はなし */
function applySelfEffects(s: BattleState, actor: Fighter, self: SelfEffects, log: Recorder, random: () => number) {
  if (actor.fainted) return;
  for (const eff of self.effects ?? []) {
    const def = s.statusEffects[eff.status_effect_id];
    if (!def || actor.fainted || random() * 100 >= eff.chance) continue;
    applyStatusToSelf(s, actor, def, log, random);
  }
  if (self.buffs?.length) applyBuffList(s, actor, self.buffs, log, random);
  const pct = self.hpPercent ?? 0;
  if (pct > 0 && !actor.fainted) restoreHp(s, actor, Math.max(1, Math.floor((actor.stats.hp * pct) / 100)), log, {}, random);
  // ダメージチャレンジの的は、反動・自爆で HP が減らない（与えたダメージにも数えない）
  if (isChallengeTarget(s, actor)) return;
  if (pct < 0 && !actor.fainted) {
    log.push(`${actor.name} は反動を受けた！`);
    damage(s, actor, Math.min(actor.hp, Math.max(1, Math.floor((actor.stats.hp * -pct) / 100))), log, {}, random);
  }
  if (self.faint && !actor.fainted) {
    log.push(`${actor.name} は力を使い果たした！`);
    // 自爆は、生き残る効果・死亡カウントでも耐えられない
    damage(s, actor, actor.hp, log, { unavoidable: true }, random);
  }
}

function applySkillTo(
  s: BattleState,
  actor: Fighter,
  target: Fighter,
  skill: SkillDef,
  log: Recorder,
  random: () => number,
  /** 当たったか・与えたダメージの合計（自分以外が受けたぶん）・攻撃を受けた相手（カウンター用）を書き込む */
  outcome: { hit: boolean; dealt: number; struck?: Fighter[] } = { hit: false, dealt: 0 },
) {
  if (random() * 100 >= hitRateOf(actor, target, skill, s)) {
    log.push(`${target.name} には当たらなかった。`);
    log.fx({ kind: "miss", target: target.key });
    return;
  }
  outcome.hit = true;

  if (skill.category === "heal") {
    const amount = Math.max(1, Math.floor(healAmount(s, actor, skill) * (1 - BATTLE.amountVariance + random() * BATTLE.amountVariance * 2)));
    restoreHp(s, target, amount, log, {}, random);
  }

  if (skill.category === "attack") {
    // 核の守り: 核が残っている間はダメージが減る（100 % なら効かない）
    const shield = shieldRateOf(s, target);
    if (shield === 0) {
      log.push(`${target.name} は核に守られていて、ダメージを受けない！`);
      log.fx({ kind: "resist", target: target.key });
      return;
    }
    if (shield < 1) {
      log.push(`${target.name} は核に守られている！`);
      log.fx({ kind: "shielded", target: target.key });
    }
    // 威力の変化（パッシブ・装備）・被ダメージ減少は、攻撃と防御から出したダメージの最後にかける
    let base = attackAmount(s, actor, target, skill) * damageTakenOf(s, target, skill) * shield * statusRateOf(actor, target, skill);
    base *= 1 - BATTLE.amountVariance + random() * BATTLE.amountVariance * 2;
    const crit = random() * 100 < critRateOf(actor, skill, s);
    if (crit) {
      base *= BATTLE.critMultiplier;
      log.push("会心の一撃！");
    }
    if (target.defending) base *= BATTLE.defendMultiplier;
    // 特技のタイプへの耐性（無効なら効かない）
    const tf = typeFactor(s, target, skill, actor);
    if (tf === 0) {
      log.push(`${target.name} には効かない！`);
      log.fx({ kind: "resist", target: target.key });
      return;
    }
    base = Math.max(1, Math.floor(base * tf));

    const el = skill.element_id === null ? null : String(skill.element_id);
    // 特技のタイプが吸収・反射なら、そちらを優先する（属性の倍率はかけず、等倍で吸収・反射する）。
    // 跳ね返った先（自分・とばっちり）は、ほかの反射と同じく、それぞれの耐性で判定する
    const level = (f: Fighter): ResistanceLevelCode => {
      const t = typeLevelOf(s, f, skill, actor);
      if (typeOverrides(t)) return t;
      return shiftResist(el === null ? "normal" : (f.elementResist[el] ?? "normal"), resistShiftOf(s, f) - breakOf(actor, f, "element", el), el === null ? 0 : f.resistOver?.element?.[el]);
    };
    let landed = false;
    const noWake = inducesSleep(s, actor, skill);
    applyHit(s, actor, target, "damage", base, level, log, random, (f, r, info) => {
      // 1 ヒットあたりの上限（属性の弱点・反射などをかけたあと）
      r = { ...r, amount: Math.min(r.amount, maxDamageOf(s)) };
      if (f.key === target.key && r.type === "hit" && !info.via) landed = true;
      if (r.type === "absorb") {
        restoreHp(s, f, r.amount, log, { absorb: true, message: (n) => `${f.name} は攻撃を吸収して HP が ${n} 回復した！` }, random);
      } else {
        // 吸収のために、自分以外が実際に減った HP を数える
        if (f.key !== actor.key) outcome.dealt += Math.min(r.amount, f.hp);
        // 道連れ: 相手の攻撃で倒されたら、倒した相手も（確率・耐性で）倒れる
        const bond = f.side !== actor.side ? ailmentsOf(s, f, "destiny_bond")[0] : undefined;
        damage(s, f, r.amount, log, { crit, level: info.level, via: info.via, noWake }, random);
        if (bond && f.fainted) dragDown(s, f, actor, bond.def, log, random);
      }
    });
    // 攻撃が相手に当たったら: 自分の「攻撃で状態異常」→ 相手に、相手の「反撃で状態異常」→ 自分に
    if (landed) runStatusTriggers(s, actor, target, skill, log, random);
    if (landed && outcome.struck && !outcome.struck.includes(target)) outcome.struck.push(target);
  }

  // 付与する効果（ステータスダウンなど）
  for (const eff of skill.effects) {
    const def = s.statusEffects[eff.status_effect_id];
    // 結界は相手ごとではなく、特技 1 回につき 1 回（applyBarrier）
    if (!def || target.fainted || def.effect_type === "barrier") continue;
    // 自分・味方にかける効果（身代わり・食いしばりなど）は、状態異常への耐性・特技のタイプへの耐性で防がない（付与率だけ）
    if (target.side === actor.side && skill.category !== "attack") {
      const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill)));
      if (random() * 100 >= chance) {
        log.push(`${target.name} には ${def.name} の効果がなかった。`);
        log.fx({ kind: "resist", target: target.key });
        continue;
      }
      applyStatusToSelf(s, target, def, log, random);
      continue;
    }
    // パッシブ特技で付与率が上がる（100% まで）。特技のタイプへの耐性のぶん下がる
    const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill))) * typeFactor(s, target, skill, actor);
    // 特技のタイプが反射なら反射、吸収なら無効（状態異常は吸収できない）。そうでなければ状態異常への耐性
    const statusLevel = (f: Fighter): ResistanceLevelCode => {
      const t = typeLevelOf(s, f, skill, actor);
      if (t === "reflect") return "reflect";
      if (t === "absorb") return "immune";
      return statusResistOf(s, f, def, actor);
    };
    applyHit(s, actor, target, "status", chance / 100, statusLevel, log, random, (f, r) => {
      if (random() >= r.amount) {
        log.push(`${f.name} には ${def.name} の効果がなかった。`);
        log.fx({ kind: "resist", target: f.key });
        return;
      }
      if (def.effect_type !== "stat_down" || !def.stat) {
        applyAilment(s, f, def, log, random);
        return;
      }
      const before = f.downs[def.stat];
      f.downs[def.stat] = Math.min(BATTLE.maxDownStages, before + (def.stages ?? 1));
      log.fx({ kind: "down", target: f.key, stat: def.stat, stages: f.downs[def.stat], changed: f.downs[def.stat] !== before });
      log.push(
        f.downs[def.stat] === before
          ? `${f.name} の ${def.name} はこれ以上効かない。`
          : `${f.name} に ${def.name}！（${f.downs[def.stat]} 段階）`,
      );
    });
  }

  // ステータスアップ・デバフ解除
  applyBuffs(s, target, skill, log, random);
}

/** f のその状態異常への耐性（耐性低下・かける側の状態異常ブレイクのぶん下がる）。耐性なしの状態異常は、いつも普通 */
function statusResistOf(s: BattleState, f: Fighter, def: StatusEffectDef, giver?: Fighter): ResistanceLevelCode {
  if (def.hasResist === false) return "normal";
  return shiftResist(f.statusResist[String(def.id)] ?? "normal", resistShiftOf(s, f) - breakOf(giver, f, "status", def.id), f.resistOver?.status?.[String(def.id)]);
}

/** そのきっかけ（攻撃 / 反撃）の効果が、この特技に当てはまるか（タイプなしの効果はすべての攻撃。「戦う」はタイプなし） */
const triggerMatches = (t: StatusTrigger, skill: SkillDef) => t.typeId === null || t.typeId === (skill.typeId ?? null);

/** パッシブ特技・装備の「攻撃で状態異常」「反撃で状態異常」 */
/** 眠りをかける攻撃か（特技の追加効果か、自分の「攻撃で状態異常」に眠りがある）。そのダメージでは眠りから覚めない */
function inducesSleep(s: BattleState, actor: Fighter, skill: SkillDef): boolean {
  const sleeps = (id: number) => s.statusEffects[id]?.effect_type === "sleep";
  return (
    skill.effects.some((e) => sleeps(e.status_effect_id)) ||
    (actor.statusTriggers ?? []).some((t) => t.when === "attack" && triggerMatches(t, skill) && sleeps(t.statusId))
  );
}

function runStatusTriggers(s: BattleState, actor: Fighter, target: Fighter, skill: SkillDef, log: Recorder, random: () => number) {
  for (const t of actor.statusTriggers ?? []) {
    if (t.when === "attack" && triggerMatches(t, skill) && !target.fainted && !actor.fainted) inflictStatus(s, actor, target, t, log, random);
  }
  for (const t of target.statusTriggers ?? []) {
    if (t.when === "counter" && triggerMatches(t, skill) && !actor.fainted) inflictStatus(s, target, actor, t, log, random);
  }
}

/**
 * カウンター: 攻撃（攻撃の特技・「戦う」）を受けた相手が、攻撃し終わった actor に「戦う」で反撃する（攻撃 1 回につき 1 回）。
 * 倒れた・場にいない・麻痺や眠りで動けない・同じ側（混乱など）のときは反撃しない。カウンターへのカウンターはない。
 * 反撃するのは実際に攻撃を受けた本人だけ（身代わりが受けたなら、身代わり自身がカウンターを持っているときだけ）。
 * 発動率（chance %）で判定し、外れたら反撃しない
 */
function runCounters(s: BattleState, actor: Fighter, skill: SkillDef, struck: Fighter[], log: Recorder, random: () => number) {
  if (skill.category !== "attack") return;
  for (const t of struck) {
    if (actor.fainted || t.fainted || !t.onField || t.side === actor.side) continue;
    if (hasAilment(s, t, "paralysis") || hasAilment(s, t, "sleep")) continue;
    const c = (t.counters ?? []).find((x) => x.typeId === null || x.typeId === (skill.typeId ?? null));
    if (!c) continue;
    if ((c.chance ?? 100) < 100 && random() * 100 >= (c.chance ?? 100)) continue;
    const power = counterPower(c, skill, random);
    log.begin(t.key, "カウンター");
    log.push(`${t.name} のカウンター！`);
    applySkillTo(s, t, actor, { ...FIGHT, name: "カウンター", power }, log, random);
  }
}

/** カウンターの威力（指定 / 相手の攻撃の威力 / 範囲からランダム） */
export function counterPower(c: CounterDef, skill: Pick<SkillDef, "power">, random: () => number): number {
  if (c.mode === "mirror") return Math.max(0, skill.power);
  if (c.mode === "range") {
    const min = Math.min(c.min, c.max);
    return min + Math.floor(random() * (Math.max(c.min, c.max) - min + 1));
  }
  return c.power;
}

/** giver が recipient に状態異常をかける（付与率 chance %。recipient の状態異常への耐性で判定。反射なら跳ね返る） */
function inflictStatus(s: BattleState, giver: Fighter, recipient: Fighter, t: StatusTrigger, log: Recorder, random: () => number) {
  const def = s.statusEffects[t.statusId];
  if (!def) return;
  const statusLevel = (f: Fighter): ResistanceLevelCode => statusResistOf(s, f, def, giver);
  applyHit(s, giver, recipient, "status", Math.min(100, Math.max(0, t.chance)) / 100, statusLevel, log, random, (f, r) => {
    if (f.fainted) return;
    if (random() >= r.amount) return; // 付与率で外れたときは、何も出さない（毎回の攻撃で出ると多すぎる）
    log.push(`${giver.name} の${t.when === "counter" ? "反撃" : "追い打ち"}！`);
    if (def.effect_type !== "stat_down" || !def.stat) {
      applyAilment(s, f, def, log, random);
      return;
    }
    const before = f.downs[def.stat];
    f.downs[def.stat] = Math.min(BATTLE.maxDownStages, before + (def.stages ?? 1));
    log.fx({ kind: "down", target: f.key, stat: def.stat, stages: f.downs[def.stat], changed: f.downs[def.stat] !== before });
    log.push(f.downs[def.stat] === before ? `${f.name} の ${def.name} はこれ以上効かない。` : `${f.name} に ${def.name}！（${f.downs[def.stat]} 段階）`);
  });
}

/** 特技のステータスアップ・デバフ解除を 1 体に（耐性・反射はなし。chance の確率でかかる） */
function applyBuffs(s: BattleState, target: Fighter, skill: SkillDef, log: Recorder, random: () => number) {
  applyBuffList(s, target, skill.buffs ?? [], log, random);
}

function applyBuffList(s: BattleState, target: Fighter, list: SkillBuff[], log: Recorder, random: () => number) {
  for (const b of list) {
    if (target.fainted) return;
    if (random() * 100 >= b.chance) {
      log.push(`${target.name} には効果がなかった。`);
      log.fx({ kind: "resist", target: target.key });
      continue;
    }
    if (b.kind === "stat_up") {
      const buffs = (target.buffs ??= {});
      const cur = buffs[b.stat];
      const turns = b.turnsMin + Math.floor(random() * (Math.max(b.turnsMin, b.turnsMax) - b.turnsMin + 1));
      const percent = Math.min(BATTLE.maxBuffPercent, (cur?.percent ?? 0) + b.percent);
      buffs[b.stat] = { percent, turns: Math.max(cur?.turns ?? 0, turns) };
      log.push(
        cur && cur.percent >= BATTLE.maxBuffPercent
          ? `${target.name} の${STAT_NAMES[b.stat]}はこれ以上上がらない。`
          : `${target.name} の${STAT_NAMES[b.stat]}が上がった！（+${percent}%・あと ${buffs[b.stat]!.turns} ターン）`,
      );
      log.fx({ kind: "buff", target: target.key, stat: b.stat, percent, turns: buffs[b.stat]!.turns });
    } else {
      const stats = b.stats ?? [];
      const cured = stats.filter((k) => target.downs[k] > 0);
      for (const k of stats) target.downs[k] = 0;
      // ステータスダウン以外の状態異常
      const statuses = (b.statuses ?? []).filter((id) => target.ailments?.[String(id)]);
      for (const id of statuses) delete target.ailments![String(id)];
      const names = [...cured.map((k) => `${STAT_NAMES[k]}ダウン`), ...statuses.map((id) => s.statusEffects[String(id)]?.name ?? "状態異常")];
      log.push(names.length ? `${target.name} の${names.join("・")}が治った！` : `${target.name} には治すものがなかった。`);
      log.fx({ kind: "cure", target: target.key, stats, statuses: b.statuses ?? [] });
    }
  }
}

/** 耐性（反射・とばっちりを含む）を判定して、最終的に効果を受けたモンスターに apply を呼ぶ */
function applyHit(
  s: BattleState,
  actor: Fighter,
  target: Fighter,
  kind: "damage" | "status",
  baseAmount: number,
  levelOf: (f: Fighter) => ResistanceLevelCode,
  log: Recorder,
  random: () => number,
  apply: (
    f: Fighter,
    r: { type: "hit" | "absorb"; amount: number },
    info: { level: ResistanceLevelCode; via?: "reflected" | "tobacchiri" },
  ) => void,
) {
  const toCombatant = (f: Fighter): Combatant => ({ id: f.key, level: levelOf(f) });
  const result = resolveHit({
    kind,
    baseAmount,
    target: toCombatant(target),
    attacker: toCombatant(actor),
    attackerAllies: fieldOf(s, actor.side).filter((f) => f.key !== actor.key).map(toCombatant),
    table: s.resistance,
    random,
  });
  for (const step of result.steps.slice(1)) {
    const f = get(s, step.monsterId)!;
    if (step.stage === "reflected") {
      log.push(`${target.name} は跳ね返した！`);
      log.fx({ kind: "reflect", target: target.key });
    }
    if (step.stage === "tobacchiri") {
      log.push(`${actor.name} も跳ね返した！ とばっちりが ${f.name} に！`);
      log.fx({ kind: "tobacchiri", target: f.key });
    }
  }
  const o = result.outcome;
  if (o.type === "dissipated") {
    log.push("跳ね返された効果は霧散した。");
    log.fx({ kind: "dissipated", target: actor.key });
    return;
  }
  const last = result.steps[result.steps.length - 1];
  apply(get(s, o.monsterId)!, { type: o.type, amount: o.amount }, {
    level: last.level,
    via: last.stage === "direct" ? undefined : last.stage,
  });
}

/** 状態異常（ステータスダウン以外）をかける。もうかかっていたら残りを長い方にする（耐性低下は段階を足す） */
/** 道連れ: 倒れた holder が、倒した killer を（道連れの付与率・killer の耐性で）倒す。反射は霧散する（holder はもう倒れている） */
function dragDown(s: BattleState, holder: Fighter, killer: Fighter, def: StatusEffectDef, log: Recorder, random: () => number) {
  if (killer.fainted || isChallengeTarget(s, killer)) return;
  const chance = Math.min(100, Math.max(0, def.chance ?? 100)) / 100;
  applyHit(s, holder, killer, "status", chance, (x) => statusResistOf(s, x, def, holder), log, random, (x, r) => {
    if (x.fainted || x.key === holder.key || isChallengeTarget(s, x)) return;
    if (random() >= r.amount) {
      log.push(`${x.name} は ${def.name}を逃れた！`);
      log.fx({ kind: "resist", target: x.key });
      return;
    }
    log.push(`${holder.name} は ${x.name} を${def.name}にした！`);
    x.hp = 0;
    log.fx({ kind: "damage", target: x.key, amount: 0, hp: 0 });
    faint(s, x, log, random);
  });
}

function applyAilment(s: BattleState, f: Fighter, def: StatusEffectDef, log: Recorder, random: () => number) {
  // 即死: その場で HP が 0 になって倒れる（状態としては残らないので、生き返っても引き継がない）。
  // 生き残る状態・死亡カウントでも耐えられない。ダメージチャレンジの的は倒れない
  if (def.effect_type === "instant_death") {
    if (f.fainted || isChallengeTarget(s, f)) return;
    log.push(`${f.name} は ${def.name}で命を落とした！`);
    f.hp = 0;
    log.fx({ kind: "damage", target: f.key, amount: 0, hp: 0 });
    faint(s, f, log, random);
    return;
  }
  const ailments = (f.ailments ??= {});
  const id = String(def.id);
  const cur = ailments[id];
  // 死亡カウント: もうかかっていればカウントは変わらない
  if (def.effect_type === "doom" && cur) {
    log.push(`${f.name} の ${def.name} は変わらない。`);
    return;
  }
  const min = def.turnsMin ?? 1;
  const turns =
    def.effect_type === "confusion"
      ? null
      : def.effect_type === "doom"
        ? Math.max(1, Math.trunc(def.value ?? 1))
        : min + Math.floor(random() * (Math.max(min, def.turnsMax ?? min) - min + 1));
  const next: Ailment = {
    name: def.name,
    turns: turns === null ? null : Math.max(cur?.turns ?? 0, turns),
    ...(def.effect_type === "resist_down" || def.effect_type === "resist_up" ? { stages: Math.min(BATTLE.maxDownStages, (cur?.stages ?? 0) + (def.value ?? 1)) } : {}),
  };
  ailments[id] = next;
  log.push(
    cur
      ? `${f.name} の ${def.name} が長引いた！`
      : def.effect_type === "doom"
        ? `${f.name} に ${def.name}！（あと ${next.turns}）`
        : `${f.name} は ${def.name} になった！`,
  );
  log.fx({ kind: "ailment", target: f.key, statusId: def.id, name: def.name, turns: next.turns, stages: next.stages });
}

/** 状態異常（ステータスダウン以外）を治す */
function cureAilment(f: Fighter, id: string, def: StatusEffectDef | undefined, log: Recorder, text?: string) {
  if (!f.ailments?.[id]) return;
  delete f.ailments[id];
  log.push(`${f.name} は${text ?? `${def?.name ?? "状態異常"}が治った。`}`);
  log.fx({ kind: "ailment_end", target: f.key, statusId: Number(id) });
}

/** 自分の番を数える状態異常（麻痺・眠り・毒・封印）の残りを 1 減らし、0 になったら治す */
function tickOwnTurn(s: BattleState, f: Fighter, kind: AilmentKind, log: Recorder) {
  for (const x of ailmentsOf(s, f, kind)) {
    if (x.a.turns === null) continue;
    x.a.turns -= 1;
    if (x.a.turns <= 0) cureAilment(f, x.id, x.def, log, kind === "sleep" ? "目を覚ました。" : kind === "charm" ? "我に返った。" : undefined);
  }
}

function damage(
  s: BattleState,
  f: Fighter,
  amount: number,
  log: Recorder,
  {
    unavoidable,
    noWake,
    raw,
    ...extra
  }: {
    crit?: boolean;
    level?: ResistanceLevelCode;
    via?: "reflected" | "tobacchiri";
    unavoidable?: boolean;
    noWake?: boolean;
    /** 結界の反転を受けない（反転した回復のダメージ） */
    raw?: boolean;
  } = {},
  random: () => number = Math.random,
) {
  // 結界で回復とダメージが反転: ダメージのぶん HP が回復する（自爆は反転しない。ダメージチャレンジの的も反転する:
  // 攻撃は的の回復になって数えず、回復の特技が的へのダメージになって数える）
  if (healReversed(s) && !unavoidable && !raw) {
    log.push("結界で反転した！");
    restoreHp(s, f, amount, log, { raw: true }, random);
    return;
  }
  // ダメージチャレンジの的: HP は減らず倒れない。与えたダメージを数えるだけ
  if (isChallengeTarget(s, f)) {
    s.challenge!.damage += amount;
    log.push(`${f.name} に ${amount} のダメージ！`);
    log.fx({ kind: "damage", target: f.key, amount, hp: f.hp, ...extra });
    if (!noWake) {
      for (const x of ailmentsOf(s, f, "sleep")) {
        if (random() * 100 < (x.def.chance ?? 0)) cureAilment(f, x.id, x.def, log, "目を覚ました！");
      }
    }
    return;
  }
  // 死に至るダメージ: 死亡カウント中か、生き残る効果（戦闘ごとに 1 回）があれば HP 1 で耐える
  const doom = amount >= f.hp && !unavoidable ? ailmentsOf(s, f, "doom")[0] : undefined;
  const endure = amount >= f.hp && !unavoidable && !doom && !f.endured ? endureOf(s, f) : null;
  f.hp = doom || endure ? 1 : Math.max(0, f.hp - amount);
  log.push(`${f.name} に ${amount} のダメージ！`);
  log.fx({ kind: "damage", target: f.key, amount, hp: f.hp, ...extra });
  if (doom) {
    log.push(`${f.name} は ${doom.def.name}で倒れない！`);
    log.fx({ kind: "endure", target: f.key, name: doom.def.name });
  }
  if (endure) triggerEndure(s, f, endure, log, random);
  // ボスのセリフ: HP が決めた割合以下になったとき（1 回だけ。倒れたときは出さない）
  if (f.hp > 0) {
    for (const l of s.lines ?? []) {
      if (l.key === f.key && l.trigger === "hp" && !l.done && f.hp * 100 <= f.stats.hp * (l.hpPercent ?? 0)) speak(s, l, log);
    }
    enterPhases(f, log);
  }
  // 眠り: ダメージを受けると chance % で目が覚める（眠りをかける攻撃のダメージでは覚めない）
  if (f.hp > 0 && !noWake) {
    for (const x of ailmentsOf(s, f, "sleep")) {
      if (random() * 100 < (x.def.chance ?? 0)) cureAilment(f, x.id, x.def, log, "目を覚ました！");
    }
  }
  if (f.hp === 0) faint(s, f, log, random);
}

/**
 * HP を回復する（回復の特技・アイテム・吸収・自分への回復）。結界で反転しているときは、そのぶんのダメージになる
 */
function restoreHp(
  s: BattleState,
  f: Fighter,
  amount: number,
  log: Recorder,
  opts: { absorb?: boolean; raw?: boolean; message?: (healed: number) => string } = {},
  random: () => number = Math.random,
) {
  if (f.fainted) return;
  if (healReversed(s) && !opts.raw) {
    log.push("結界で反転した！");
    damage(s, f, Math.max(0, Math.floor(amount)), log, { raw: true }, random);
    return;
  }
  const healed = Math.max(0, Math.min(Math.floor(amount), f.stats.hp - f.hp));
  f.hp += healed;
  log.push(opts.message ? opts.message(healed) : `${f.name} の HP が ${healed} 回復した。`);
  log.fx({ kind: "heal", target: f.key, amount: healed, hp: f.hp, ...(opts.absorb ? { absorb: true } : {}) });
}

/** 倒れる。倒れても場には残す（画面では暗くして見せる）。スタンバイが代わりに入ったときに場から外す（bringReserve） */
function faint(s: BattleState, f: Fighter, log: Recorder, random: () => number = Math.random) {
  // この核が倒れると守りが消える仲間（自動蘇生で起き上がったら、守りは消えない）
  const guarded = s.fighters.filter((x) => !x.fainted && x.pattern?.shield?.keys.includes(f.key) && coresAlive(s, x).length === 1);
  f.fainted = true;
  log.push(`${f.name} は倒れた！`);
  log.fx({ kind: "faint", target: f.key });
  const announceBreak = () => {
    // 核が倒れると、守っていたボスの HP が減る
    for (const x of s.fighters) {
      const pct = x.pattern?.shield?.breakPercent ?? 0;
      if (x.fainted || pct <= 0 || !x.pattern!.shield!.keys.includes(f.key)) continue;
      const amount = Math.max(1, Math.round((x.stats.hp * pct) / 100));
      x.hp = Math.max(0, x.hp - amount);
      log.push(`核が砕けた！ ${x.name} に ${amount} のダメージ！`);
      log.fx({ kind: "damage", target: x.key, amount, hp: x.hp });
      if (x.hp <= 0) faint(s, x, log, random);
      else enterPhases(x, log);
    }
    for (const x of guarded) {
      if (x.fainted || coresAlive(s, x).length > 0) continue;
      log.push(`${x.name} を守っていた力が消えた！`);
      log.fx({ kind: "shield_break", target: x.key });
    }
  };
  // 自動蘇生: その場で確率で生き返る（スタンバイと入れ替わる前に）
  const auto = ailmentsOf(s, f, "auto_revive")[0];
  if (auto) {
    const ok = random() * 100 < (auto.def.chance ?? 100);
    delete f.ailments![auto.id];
    log.fx({ kind: "ailment_end", target: f.key, statusId: auto.def.id, quiet: true });
    if (ok) {
      log.push(`${auto.def.name}の力で──`);
      reviveFighter(s, f, { chance: 100, hpPercent: auto.def.value ?? 50 }, log, () => 0, { hit: false });
      return;
    }
    log.push(`${auto.def.name}の力は届かなかった…`);
  }
  announceBreak();
  bringReserve(s, log, f.side);
}

/** 倒れた仲間（場から外れたものも。枠の小さい順） */
export function fallenOf(s: Pick<BattleState, "fighters">, side: Fighter["side"]): Fighter[] {
  return s.fighters.filter((f) => f.side === side && f.fainted).sort((a, b) => a.slot - b.slot);
}

/** 蘇生の特技の対象: 味方 1 体なら選んだ倒れた仲間（いなければ倒れた仲間のだれか）、味方全体なら倒れた仲間の全員 */
function reviveTargets(s: BattleState, actor: Fighter, skill: SkillDef, chosen: string | undefined, random: () => number): Fighter[] {
  const fallen = fallenOf(s, actor.side);
  if (skill.target === "all_allies" || skill.target === "everyone") return fallen;
  const c = chosen ? fallen.find((f) => f.key === chosen) : undefined;
  return c ? [c] : fallen.length ? [fallen[Math.floor(random() * fallen.length)]] : [];
}

/** 生き返らせる（確率）。状態異常・ステータスの上下は消えた状態で起き上がる */
function reviveFighter(
  s: BattleState,
  f: Fighter,
  r: NonNullable<SkillDef["revive"]>,
  log: Recorder,
  random: () => number,
  outcome: { hit: boolean },
) {
  if (!f.fainted) return;
  if (random() * 100 >= r.chance) {
    log.push(`しかし、${f.name} は生き返らなかった…`);
    log.fx({ kind: "miss", target: f.key });
    return;
  }
  outcome.hit = true;
  f.fainted = false;
  f.hp = Math.max(1, Math.min(f.stats.hp, Math.floor((f.stats.hp * r.hpPercent) / 100)));
  f.defending = false;
  f.charging = null;
  f.downs = noDowns();
  delete f.ups;
  delete f.buffs;
  delete f.ailments;
  log.push(`${f.name} は生き返った！`);
  log.fx({ kind: "revive", target: f.key, hp: f.hp });
}

/** 生き残る効果（状態の「生き残る」→ パッシブ特技・装備の順）。なければ null */
function endureOf(s: BattleState, f: Fighter): { def: StatusEffectDef; ailmentId: string | null } | null {
  const state = ailmentsOf(s, f, "endure")[0];
  if (state) return { def: state.def, ailmentId: state.id };
  const def = f.endure != null ? s.statusEffects[String(f.endure)] : undefined;
  return def && def.effect_type === "endure" ? { def, ailmentId: null } : null;
}

/** 生き残る効果が発動した: 生き残る状態を消し、発動したときの状態異常・ステータスアップを自分にかける */
function triggerEndure(s: BattleState, f: Fighter, e: { def: StatusEffectDef; ailmentId: string | null }, log: Recorder, random: () => number) {
  f.endured = true;
  if (e.ailmentId) delete f.ailments![e.ailmentId];
  log.push(`${f.name} は ${e.def.name}で踏みとどまった！`);
  log.fx({ kind: "endure", target: f.key, name: e.def.name });
  if (e.ailmentId) log.fx({ kind: "ailment_end", target: f.key, statusId: Number(e.ailmentId), quiet: true });
  for (const id of e.def.triggerStatusIds ?? []) {
    const def = s.statusEffects[String(id)];
    if (def && def.effect_type !== "endure") applyStatusToSelf(s, f, def, log, random);
  }
  if (e.def.triggerBuffs?.length) applyBuffList(s, f, e.def.triggerBuffs, log, random);
}

/** 死亡カウント: 自分の番が終わるたびに 1 減らし、0 になったら倒れる */
function tickDoom(s: BattleState, f: Fighter, log: Recorder, random: () => number) {
  if (f.fainted) return;
  for (const x of ailmentsOf(s, f, "doom")) {
    if (x.a.turns === null) continue;
    x.a.turns -= 1;
    if (x.a.turns > 0) {
      log.push(`${f.name} の ${x.def.name}：あと ${x.a.turns}`);
      log.fx({ kind: "ailment", target: f.key, statusId: x.def.id, name: x.def.name, turns: x.a.turns, tick: true });
      continue;
    }
    delete f.ailments![x.id];
    log.fx({ kind: "ailment_end", target: f.key, statusId: x.def.id, quiet: true });
    log.push(`${f.name} の ${x.def.name}が 0 になった…`);
    // ダメージチャレンジの的は倒れない
    if (isChallengeTarget(s, f)) return;
    f.hp = 0;
    log.fx({ kind: "damage", target: f.key, amount: 0, hp: 0 });
    faint(s, f, log, random);
    return;
  }
}

// ---------------------------------------------------------------- 自動の行動（複数回行動の 2 回目から）

/** 回数の期待値（最小回数 + 追加が続く確率の合計） */
function expectedCount(spec: CountSpec | null): number {
  if (!spec) return 1;
  let e = spec.min;
  let p = 1;
  for (let n = spec.min; n < spec.max; n++) {
    p *= spec.chance / 100;
    e += p;
  }
  return e;
}

/** 耐性による倍率の目安（吸収・反射はマイナス＝やめておく） */
function resistFactor(s: BattleState, level: ResistanceLevelCode): number {
  const r = s.resistance[level];
  if (!r) return 1;
  if (r.effect === "absorb") return -r.multiplier;
  if (r.effect === "reflect") return -0.5;
  return r.multiplier;
}

/** 攻撃と防御から出すダメージ（揺れ・会心・耐性・威力の変化をかける前）。攻撃 = ステータス × 威力 ÷ 100 */
export function baseDamage(attackStat: number, defenseStat: number, power: number): number {
  const a = Math.max(0, (attackStat * power) / 100);
  const d = Math.max(0, defenseStat);
  if (a + d <= 0) return 0;
  return ((a * a) / (a + d)) * BATTLE.damageScale;
}

/**
 * 攻撃の特技の、防御を引いたあとのダメージ（揺れ・会心・耐性の前。威力の変化込み）。
 * 区間（statCurve）があれば、その値をそのまま使う（相手の防御は引かない）。
 * そうでなければ、全体のダメージの倍率（damageRate）をかける
 */
function attackAmount(s: BattleState, actor: Fighter, target: Fighter, skill: SkillDef): number {
  // 区間の特技は、エディタで決めた値をそのまま使う（全体の倍率はかけない）
  const raw = hasCurve(skill)
    ? statCurveValue(skill.statCurve!, skillStatValue(actor, skill))
    : baseDamage(skillStatValue(actor, skill), effectiveStat(target, skill.defense_stat), skill.power) *
      damageRateOf(s);
  return Math.max(0, raw) * powerRate(actor.skillMods, skill);
}

/**
 * 回復の特技の回復量（揺れの前）。区間があればその値 × 威力の変化、
 * なければ ステータス × 威力 ÷ 100 × 全体の倍率（ダメージと同じ damageRate）
 */
function healAmount(s: BattleState, actor: Fighter, skill: SkillDef): number {
  if (hasCurve(skill)) return Math.max(0, statCurveValue(skill.statCurve!, skillStatValue(actor, skill))) * powerRate(actor.skillMods, skill);
  return skillStatValue(actor, skill) * (modifiedPower(actor.skillMods, skill) / 100) * damageRateOf(s);
}

/** ダメージの目安（揺れ・会心なし） */
function estimateDamage(s: BattleState, actor: Fighter, target: Fighter, skill: SkillDef): number {
  const shield = shieldRateOf(s, target);
  if (shield === 0) return 0;
  let base = attackAmount(s, actor, target, skill) * damageTakenOf(s, target, skill) * shield * statusRateOf(actor, target, skill);
  base = Math.min(maxDamageOf(s), Math.max(1, base));
  if (target.defending) base *= BATTLE.defendMultiplier;
  // 特技のタイプが吸収・反射なら、そちらで見る（属性の倍率はかけない）
  const t = typeLevelOf(s, target, skill, actor);
  if (typeOverrides(t)) return base * resistFactor(s, t);
  const el = skill.element_id === null ? null : String(skill.element_id);
  const level = el === null ? "normal" : shiftResist(target.elementResist[el] ?? "normal", resistShiftOf(s, target) - breakOf(actor, target, "element", el), target.resistOver?.element?.[el]);
  return base * resistFactor(s, level) * typeFactor(s, target, skill, actor);
}

/** 特技を 1 体に使ったときの価値の内訳（与えるダメージ・回復量・ステータスアップ・ステータスダウンの見込み。命中率込み） */
type ValueParts = { damage: number; heal: number; buff: number; debuff: number };

function skillValueParts(s: BattleState, actor: Fighter, aimed: Fighter, skill: SkillDef): ValueParts {
  // 身代わりがいれば、攻撃・相手への補助（ダメージ・追加効果）はその仲間が受けるので、その仲間で見積もる（吸収・反射される相手を避ける）
  const target = coverOf(s, actor, aimed, skill);
  const foe = target.side !== actor.side;
  const hits = hitSpecsFor(actor, skill).reduce((n, spec) => n * expectedCount(spec), 1);
  const v: ValueParts = { damage: 0, heal: 0, buff: 0, debuff: 0 };
  // 結界で回復とダメージが反転: 攻撃は相手の回復（悪い）、回復は相手へのダメージ・味方へのダメージになる
  if (healReversed(s) && (skill.category === "attack" || skill.category === "heal")) {
    const amount = (skill.category === "attack" ? estimateDamage(s, actor, target, skill) : healAmount(s, actor, skill)) * hits;
    if (foe) {
      if (skill.category === "attack") v.damage -= Math.min(amount, target.stats.hp - target.hp);
      // ダメージチャレンジの的は倒れないので、回復の特技で与えるダメージをそのまま数える
      else if (isChallengeTarget(s, target)) v.damage += amount;
      else v.damage += Math.min(amount, target.hp) + (amount >= target.hp ? target.stats.hp * 0.5 : 0);
    } else {
      if (skill.category === "attack") v.heal += Math.min(amount, target.stats.hp - target.hp);
      else v.heal -= Math.min(amount, target.hp) * 1.5;
    }
  } else if (skill.category === "attack" && foe) {
    // 倒しきれるぶんまで（やりすぎのぶんは数えない）。倒せそうなら、そのぶん高く見る
    const dmg = estimateDamage(s, actor, target, skill) * hits;
    // ダメージチャレンジの的は倒れないので、与えたぶんだけそのまま数える
    if (isChallengeTarget(s, target)) v.damage += dmg;
    else v.damage += Math.min(dmg, target.hp) + (dmg >= target.hp ? target.stats.hp * 0.5 : 0);
    // 吸収: 与えるダメージのぶん、自分の HP が回復する見込み
    if (skill.drainPercent) v.heal += Math.min((Math.min(dmg, target.hp) * skill.drainPercent) / 100, actor.stats.hp - actor.hp);
  }
  if (skill.category === "heal" && !foe && !healReversed(s)) {
    const amount = healAmount(s, actor, skill) * hits;
    v.heal += Math.min(amount, target.stats.hp - target.hp);
  }
  // 敵味方全体の特技は、味方へのダメージ・相手への回復とステータスアップをマイナスに数える（反転中は上で数えた）
  if (skill.target === "everyone" && !healReversed(s)) {
    if (skill.category === "attack" && !foe) v.damage -= Math.min(estimateDamage(s, actor, target, skill) * hits, target.hp) * 1.5;
    if (skill.category === "heal" && foe) v.heal -= Math.min(healAmount(s, actor, skill) * hits, target.stats.hp - target.hp);
    if (foe) v.buff -= buffValue(s, target, skill) * hits;
  }
  // ステータスダウンの価値は、相手があと何回もちそうかで決める（1 段階は通常攻撃 2 割ぶん × 残りの回数。最大 5 回ぶん）。
  // 通常攻撃 1 回で倒せそうな相手にかける価値はない
  const fight = Math.max(1, estimateDamage(s, actor, target, FIGHT));
  const turnsLeft = Math.min(5, Math.max(0, target.hp / fight - 1));
  if (foe && turnsLeft > 0) {
    for (const eff of skill.effects) {
      const def = s.statusEffects[eff.status_effect_id];
      if (!def) continue;
      const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill))) / 100;
      const typeLevel = typeLevelOf(s, target, skill, actor);
      const factor =
        typeLevel === "reflect"
          ? resistFactor(s, "reflect")
          : typeLevel === "absorb"
            ? 0
            : resistFactor(s, statusResistOf(s, target, def, actor)) * typeFactor(s, target, skill, actor);
      if (def.effect_type === "stat_down" && def.stat) {
        if (target.downs[def.stat] >= BATTLE.maxDownStages) continue;
        const stages = Math.min(BATTLE.maxDownStages - target.downs[def.stat], (def.stages ?? 1) * Math.min(hits, BATTLE.maxDownStages));
        v.debuff += chance * factor * stages * (BATTLE.downPercentPerStage / 100) * fight * turnsLeft;
        continue;
      }
      // ステータスダウン以外: もうかかっていれば価値なし（耐性低下は 4 段階まで）。目安は「通常攻撃 何回ぶんか」
      const cur = target.ailments?.[String(def.id)];
      if (cur && !stackable(s, target, def)) continue;
      const turns = Math.min(turnsLeft, ((def.turnsMin ?? 1) + (def.turnsMax ?? def.turnsMin ?? 1)) / 2);
      v.debuff += chance * factor * Math.max(0, ailmentWorth(s, target, def, fight, turns));
    }
  }
  if (!foe) {
    v.buff += buffValue(s, target, skill) * hits;
    // 自分・味方にかかる状態異常: 耐性アップなどはプラス、封印などの悪いものはマイナス（敵味方全体の特技など）。3 ターンまで見る
    for (const eff of skill.effects) {
      const def = s.statusEffects[eff.status_effect_id];
      if (!def || def.effect_type === "stat_down" || (target.ailments?.[String(def.id)] && !stackable(s, target, def))) continue;
      const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill))) / 100;
      const turns = Math.min(3, ((def.turnsMin ?? 1) + (def.turnsMax ?? def.turnsMin ?? 1)) / 2);
      v.buff -= chance * resistFactor(s, statusResistOf(s, target, def)) * ailmentWorth(s, target, def, fight, turns);
    }
    // 自分・味方にかける身代わり（「自分」が対象の特技の効果など）
    for (const eff of skill.effects) {
      if (s.statusEffects[eff.status_effect_id]?.effect_type === "substitute") v.buff += substituteValue(s, actor, target, eff.chance);
    }
  }
  const acc = hitRateOf(actor, target, skill, s) / 100;
  return { damage: v.damage * acc, heal: v.heal * acc, buff: v.buff * acc, debuff: v.debuff * acc };
}

/** もうかかっていても重ねがけに意味があるか（耐性低下・耐性アップは 4 段階まで） */
function stackable(s: BattleState, target: Fighter, def: StatusEffectDef): boolean {
  if (def.effect_type === "resist_down") return resistDownOf(s, target) < BATTLE.maxDownStages;
  if (def.effect_type === "resist_up") return resistUpOf(s, target) < BATTLE.maxDownStages;
  return false;
}

/**
 * 状態異常（ステータスダウン以外）が、かかった側にとってどれだけ悪いか（自動の行動用。目安は「通常攻撃 何回ぶんか」）。
 * 正: かかった側に悪い（相手にかけたい）/ 負: かかった側に良い（味方にかけたい）
 */
function ailmentWorth(s: BattleState, target: Fighter, def: StatusEffectDef, fight: number, turns: number): number {
  // 封印・タイプ封印: 封じられる特技で、かかった側が 1 ターンに失う見込み × ターン数（sealLossPerTurn）
  if (def.effect_type === "seal" || def.effect_type === "type_seal") {
    return sealLossPerTurn(s, target, def.effect_type === "seal" ? null : (def.skillTypeId ?? null)) * turns;
  }
  const worth: Record<AilmentKind, number> = {
        paralysis: fight * turns,
        sleep: fight * turns * 0.7,
        confusion: fight * 1.5,
        // 魅了: 動けないうえに、相手の味方を攻撃してくれる
        charm: fight * turns * 1.5,
        // 封印・タイプ封印は上の sealLossPerTurn
        seal: 0,
        poison: Math.min(target.hp, ((target.stats.hp * (def.value ?? 0)) / 100) * turns),
        resist_down: fight * turns * 0.2,
        // 相手を倒れにくくもするので、相手にはかけない
        doom: 0,
        endure: 0,
        // 身代わりは相手にかけても意味がない
        substitute: 0,
        // 被ダメージが増えるぶん（減らすものはマイナス＝味方にかけたい）
        damage_taken: (fight * turns * (def.value ?? 0)) / 100,
        // 耐性アップは、かかった側に良い
        resist_up: -fight * turns * 0.2,
        type_seal: 0,
        // 道連れ: かかった側に良い（もうかかっていれば足さない）
        destiny_bond: target.ailments?.[String(def.id)] ? 0 : -bondWorth(s, target, def),
        // 即死: 残りの HP をまるごと削り、さらに倒すぶん（ダメージチャレンジの的は倒れない）
        instant_death: isChallengeTarget(s, target) ? 0 : target.hp + target.stats.hp * 0.5,
        // 自動蘇生は、かかった側に良い（もうかかっていれば足さない）。倒れたときに生き返るぶんの見込み
        auto_revive: target.ailments?.[String(def.id)]
          ? 0
          : -((target.stats.hp * (def.value ?? 50)) / 100) * ((def.chance ?? 100) / 100) * Math.min(1, turns / 3),
      };
  return worth[def.effect_type as AilmentKind] ?? 0;
}

/**
 * 道連れの見込み（自動の行動用。かかった側に良いぶん）: 相手を 1 体倒す見込み（相手の残りの HP ＋ 最大 HP の半分の平均）×
 * 道連れの確率 × 倒されそうな度合い（HP が減っているほど大きい。満タンなら 0）
 */
function bondWorth(s: BattleState, holder: Fighter, def: StatusEffectDef): number {
  const foes = fieldOf(s, holder.side === "ally" ? "enemy" : "ally").filter((f) => !isChallengeTarget(s, f));
  if (foes.length === 0) return 0;
  const foeWorth = foes.reduce((n, f) => n + f.hp + f.stats.hp * 0.5, 0) / foes.length;
  const danger = Math.max(0, 1 - holder.hp / Math.max(1, holder.stats.hp));
  return foeWorth * (Math.min(100, Math.max(0, def.chance ?? 100)) / 100) * danger;
}

/** 封印の見込みを数えている途中か（封じられる特技の見込みの中で、また封印を数えないように） */
let valuingSeal = false;

/**
 * 封印（typeId が null）・タイプ封印で、かかった側が 1 ターンに失う見込み（自動の行動用。単位は skillValueParts と同じ）。
 * 封じられるのは、いま使える特技（パッシブ・MP が足りないもの・もう封じられているものは数えない）のうち、そのタイプのもの。
 *   ・探索の敵（使える特技と「戦う」からランダムに選ぶ）: 選んだときの見込みの平均が、封じたあとにどれだけ下がるか
 *   ・自動で選ぶ側（味方・対戦の相手）: いちばん良い行動の見込みが、封じたあとにどれだけ下がるか
 * 封じられる特技を持っていない・使えないなら 0。
 */
function sealLossPerTurn(s: BattleState, target: Fighter, typeId: number | null): number {
  if (valuingSeal) return 0;
  if (hasAilment(s, target, "seal")) return 0;
  const skills = target.skillIds
    .map((id) => s.skills[id])
    .filter((sk) => sk && sk.category !== "passive" && mpCostOf(target, sk) <= target.mp && !typeSealOf(s, target, sk));
  const sealed = skills.filter((sk) => typeId === null || sk.typeId === typeId);
  if (sealed.length === 0) return 0;
  valuingSeal = true;
  try {
    const value = (sk: SkillDef) => Math.max(0, bestUseValue(s, target, sk));
    const kept = [FIGHT, ...skills.filter((sk) => !sealed.includes(sk))].map(value);
    const all = [...kept, ...sealed.map(value)];
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const loss =
      target.side === "enemy" && !s.pvp
        ? sum(all) / all.length - sum(kept) / kept.length
        : Math.max(...all) - Math.max(...kept);
    return Math.max(0, loss);
  } finally {
    valuingSeal = false;
  }
}

/**
 * 結界を張る見込み（自動の行動用。単位は skillValueParts と同じ）。張ったときの良さ − いまの結界がなくなるぶんの良さ。
 * タイプ封印: 相手が失う見込み − 味方が失う見込み（sealLossPerTurn。3 ターンまで）。
 * 会心率アップ・命中率アップ: 場の通常攻撃の見込みの差。反転・ダメージ上限・順番の反転は 0（オートでは「よく使う」にしても選ばない）
 */
function barrierValue(s: BattleState, actor: Fighter, skill: SkillDef): number {
  const defs = skill.effects.flatMap((e) => {
    const def = s.statusEffects[e.status_effect_id];
    return def?.effect_type === "barrier" && def.barrierKind ? [def] : [];
  });
  if (defs.length === 0) return 0;
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  const turns = Math.min(3, Math.max(...defs.map((d) => ((d.turnsMin ?? 1) + (d.turnsMax ?? d.turnsMin ?? 1)) / 2)));
  const worth = (effects: Pick<BarrierEffect, "kind" | "typeId" | "value">[], n: number) => {
    let v = 0;
    for (const e of effects) {
      if (e.kind === "type_seal" && e.typeId != null) {
        v += foes.reduce((a, f) => a + sealLossPerTurn(s, f, e.typeId), 0) * n;
        v -= friends.reduce((a, f) => a + sealLossPerTurn(s, f, e.typeId), 0) * n;
      }
      if (e.kind === "crit") {
        const gain = (list: Fighter[]) => list.reduce((a, f) => a + fightValueOf(s, f) * ((e.value ?? 0) / 100) * (BATTLE.critMultiplier - 1), 0);
        v += (gain(friends) - gain(foes)) * n;
      }
      if (e.kind === "accuracy") {
        // 通常攻撃の見込み（命中率込み）を、命中率の変わる割合だけ増やす
        const gain = (list: Fighter[]) =>
          list.reduce((a, f) => {
            const targets = fieldOf(s, f.side === "ally" ? "enemy" : "ally");
            if (!targets.length) return a;
            const before = targets.reduce((x, t) => x + hitRateOf(f, t, FIGHT, s), 0) / targets.length;
            const after = targets.reduce((x, t) => x + Math.min(100, Math.max(0, hitRateOf(f, t, FIGHT, s) + (e.value ?? 0))), 0) / targets.length;
            return a + (before > 0 ? fightValueOf(s, f) * (after / before - 1) : 0);
          }, 0);
        v += (gain(friends) - gain(foes)) * n;
      }
    }
    return v;
  };
  // いまの結界のぶんは、結界がないものとして数える（封じられている特技も数えるため）
  const current = s.barrier;
  s.barrier = null;
  try {
    const next = worth(defs.map((d) => ({ kind: d.barrierKind!, typeId: d.skillTypeId ?? null, value: d.value ?? null })), turns);
    const prev = current ? worth(current.effects, Math.min(3, current.turns)) : 0;
    return next - prev;
  } finally {
    s.barrier = current;
  }
}

/** 通常攻撃 1 回の見込み（いちばん効く相手に。自動の行動用） */
function fightValueOf(s: BattleState, f: Fighter): number {
  const foes = fieldOf(s, f.side === "ally" ? "enemy" : "ally");
  return foes.length ? Math.max(...foes.map((t) => estimateDamage(s, f, t, FIGHT))) : 0;
}

/** 特技を使ったときの見込み（1 体を狙う特技は、いちばん良い相手に使ったとき。全体の特技は合計） */
function bestUseValue(s: BattleState, actor: Fighter, skill: SkillDef): number {
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  const pool =
    skill.target === "self"
      ? [actor]
      : skill.target === "everyone"
        ? [...foes, ...friends]
        : skill.target === "enemy" || skill.target === "all_enemies"
          ? foes
          : friends;
  if (pool.length === 0) return 0;
  const values = pool.map((t) => sumParts(skillValueParts(s, actor, t, skill)));
  return skill.target === "enemy" || skill.target === "ally" ? Math.max(...values) : values.reduce((a, b) => a + b, 0);
}

const sumParts = (v: ValueParts) => v.damage + v.heal + v.buff + v.debuff;
const addParts = (a: ValueParts, b: ValueParts): ValueParts => ({
  damage: a.damage + b.damage,
  heal: a.heal + b.heal,
  buff: a.buff + b.buff,
  debuff: a.debuff + b.debuff,
});

/**
 * 味方にかけるステータスアップ・デバフ解除の価値（自動の行動用）。
 * 目安は「その味方の通常攻撃 1 回ぶんのダメージ」× 上がる割合 × 続くターン（3 ターンまで）
 */
function buffValue(s: BattleState, target: Fighter, skill: SkillDef): number {
  const foe = fieldOf(s, target.side === "ally" ? "enemy" : "ally")[0];
  if (!foe || !skill.buffs?.length) return 0;
  const ref = Math.max(1, estimateDamage(s, target, foe, FIGHT));
  // 攻撃・賢さは与えるダメージ、防御は受けるダメージ、素早さは少しだけ
  const weight: Record<DownStat, number> = {
    atk: 1,
    int: 0.8,
    def: Math.max(1, estimateDamage(s, foe, target, FIGHT)) / ref,
    spd: 0.3,
  };
  let v = 0;
  for (const b of skill.buffs) {
    if (b.kind === "stat_up") {
      const room = Math.max(0, BATTLE.maxBuffPercent - (target.buffs?.[b.stat]?.percent ?? 0));
      const turns = Math.min(3, (b.turnsMin + b.turnsMax) / 2);
      v += (Math.min(b.percent, room) / 100) * ref * weight[b.stat] * turns * (b.chance / 100);
    } else {
      const stages = b.stats.reduce((sum, k) => sum + target.downs[k] * weight[k], 0);
      v += stages * (BATTLE.downPercentPerStage / 100) * ref * 3 * (b.chance / 100);
    }
  }
  return v;
}

/**
 * 身代わりの価値（自動の行動用）。かける相手の HP が半分以上あり、まだ身代わりでなければ、
 * 場のほかの仲間 1 体ごとに、使い手の通常攻撃 1 回ぶん（HP が半分を下回った仲間）/ その 3 割（それ以外）
 */
function substituteValue(s: BattleState, caster: Fighter, target: Fighter, chance: number): number {
  if (hasAilment(s, target, "substitute") || target.hp < target.stats.hp * 0.5) return 0;
  const foe = fieldOf(s, target.side === "ally" ? "enemy" : "ally")[0];
  if (!foe) return 0;
  const fight = Math.max(1, estimateDamage(s, caster, foe, FIGHT));
  const cover = fieldOf(s, target.side)
    .filter((f) => f !== target)
    .reduce((n, f) => n + (f.hp < f.stats.hp * 0.5 ? 1 : 0.3), 0);
  return fight * cover * (Math.min(100, Math.max(0, chance)) / 100);
}

/**
 * 自分への効果の見込み（自動の行動用）。gain: ステータスアップなどの価値 / cost: 自爆・反動・自分にかかる状態異常で失うもの。
 * 自爆は「今の HP の 1.5 倍」を失うとみる（HP が減っているほど使いやすい）
 */
function selfValue(s: BattleState, actor: Fighter, skill: SkillDef, foe: Fighter | undefined): { gain: number; cost: number } {
  const self = skill.self;
  // 外れたときだけの効果は、見込みに入れない
  if (!self || self.condition === "miss") return { gain: 0, cost: 0 };
  const gain = self.buffs?.length ? buffValue(s, actor, { ...skill, buffs: self.buffs }) : 0;
  const pct = self.hpPercent ?? 0;
  let cost = self.faint ? actor.hp * 1.5 : 0;
  if (pct < 0) cost += Math.min(actor.hp, (actor.stats.hp * -pct) / 100);
  const healGain = pct > 0 ? Math.min((actor.stats.hp * pct) / 100, actor.stats.hp - actor.hp) : 0;
  // 動けなくなる・特技が使えなくなるなどは、自分の通常攻撃 何回ぶんかを失うとみる
  const fight = foe ? Math.max(1, estimateDamage(s, actor, foe, FIGHT)) : 0;
  let coverGain = 0;
  for (const eff of self.effects ?? []) {
    const def = s.statusEffects[eff.status_effect_id];
    if (!def) continue;
    const turns = ((def.turnsMin ?? 1) + (def.turnsMax ?? def.turnsMin ?? 1)) / 2;
    if (def.effect_type === "substitute") {
      coverGain += substituteValue(s, actor, actor, eff.chance);
      continue;
    }
    const loss =
      def.effect_type === "stat_down"
        ? fight * (BATTLE.downPercentPerStage / 100) * (def.stages ?? 1) * 3
        : def.effect_type === "paralysis" || def.effect_type === "sleep"
          ? fight * turns
          : def.effect_type === "poison"
            ? ((actor.stats.hp * (def.value ?? 0)) / 100) * turns
            : def.effect_type === "destiny_bond"
              ? actor.ailments?.[String(def.id)]
                ? 0
                : -bondWorth(s, actor, def)
              : def.effect_type === "doom" || def.effect_type === "endure"
              ? 0
              : def.effect_type === "damage_taken"
                ? (foe ? Math.max(1, estimateDamage(s, foe, actor, FIGHT)) : 0) * turns * ((def.value ?? 0) / 100)
                : fight * turns * 0.3;
    cost += loss * (eff.chance / 100);
  }
  return { gain: gain + healGain + coverGain, cost };
}

/**
 * 自動の行動: 使える特技（MP が足りるもの）と「戦う」から、いちばん効果的なものと相手を選ぶ。同じくらいなら MP を使わない方。
 * 作戦（actor.tactic）で方針を変え、オートスイッチで「使わない」（actor.autoOff）にした特技は使わない。
 * 「よく使う」（actor.autoFavor）にした特技は、見込みを AUTO_FAVOR_RATE 倍にして選びやすくする
 *   ・とくぎつかうな: 「戦う」だけ / MPつかうな: MP を使わない特技と「戦う」だけ
 *   ・ガンガンいこうぜ / サポートまかせた / せんりょくけずれ: それぞれダメージ / ステータスアップ / ステータスダウンが見込めるものを優先
 *   ・いのちだいじに: 味方の HP が CAREFUL_HP_RATE を下回っていたら、回復を優先
 *   優先するものがなければ、なんかがんばれ（すべての見込みの合計）で選ぶ
 */
/** ダイス・スロットの特技の見込み（出る特技ごとに、いちばん良い使い方の見込み × 出る確率） */
function gambleValueParts(s: BattleState, actor: Fighter, skill: SkillDef): ValueParts {
  const total: ValueParts = { damage: 0, heal: 0, buff: 0, debuff: 0 };
  if (!skill.gamble) return total;
  for (const o of gambleOutcomes(skill.id, skill.gamble, actor.gambleMods, actor.diceTables?.[String(skill.id)])) {
    const base = o.skillId ? s.skills[o.skillId] : undefined;
    if (!base || base.gamble || base.category === "passive" || o.p <= 0) continue;
    const sub = o.boost ? boostSkill(base, o.boost.power, o.boost.chance) : base;
    const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
    const friends = fieldOf(s, actor.side);
    const pool =
      sub.target === "self" ? [actor] : sub.target === "everyone" ? [...foes, ...friends] : sub.target === "enemy" || sub.target === "all_enemies" ? foes : friends;
    if (pool.length === 0) continue;
    const each = pool.map((t) => skillValueParts(s, actor, t, sub));
    const parts =
      sub.target === "enemy" || sub.target === "ally"
        ? each.reduce((a, b) => (sumParts(b) > sumParts(a) ? b : a))
        : each.reduce((a, b) => addParts(a, b), { damage: 0, heal: 0, buff: 0, debuff: 0 });
    total.damage += parts.damage * o.p;
    total.heal += parts.heal * o.p;
    total.buff += parts.buff * o.p;
    total.debuff += parts.debuff * o.p;
  }
  return total;
}

/** 自動の行動で「防御」を候補に入れるための目印（特技ではない） */
const DEFEND_PSEUDO: SkillDef = { ...FIGHT, id: -1, name: "防御" };

export function autoCommand(s: BattleState, actor: Fighter): Command | null {
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  if (foes.length === 0) return null;
  const tactic: Tactic = actor.tactic ?? "balanced";
  const off = new Set(actor.autoOff ?? []);
  const usable = [
    FIGHT,
    ...(tactic === "no_skills" || hasAilment(s, actor, "seal") ? [] : actor.skillIds)
      .map((id) => s.skills[id])
      .filter((sk) => sk && sk.category !== "passive" && !off.has(sk.id) && mpCostOf(actor, sk) <= actor.mp && !typeSealOf(s, actor, sk))
      .filter((sk) => tactic !== "no_mp" || mpCostOf(actor, sk) === 0),
  ];

  // 候補（特技と相手）ごとに、見込みの内訳を出す。自分への効果は、ステータスアップなどを足し、自爆・反動などのぶんを引く
  const candidates: { skill: SkillDef; target?: string; parts: ValueParts; mp: number; cost: number }[] = [];
  for (const skill of usable) {
    const pool =
      skill.target === "self"
        ? [actor]
        : skill.target === "everyone"
          ? [...foes, ...friends]
          : skill.target === "enemy" || skill.target === "all_enemies"
            ? foes
            : friends;
    if (pool.length === 0) continue;
    const mp = mpCostOf(actor, skill);
    // 蘇生: 倒れた仲間がいるときだけ。生き返る見込み（確率 × (生き返ったときの HP + 最大 HP)）を回復の見込みにする
    if (skill.revive) {
      const fallen = fallenOf(s, actor.side);
      if (fallen.length === 0) continue;
      const worth = (f: Fighter) => (skill.revive!.chance / 100) * f.stats.hp * (1 + skill.revive!.hpPercent / 100);
      const parts = (list: Fighter[]): ValueParts => ({ damage: 0, heal: list.reduce((a, f) => a + worth(f), 0), buff: 0, debuff: 0 });
      if (skill.target === "ally") for (const f of fallen) candidates.push({ skill, target: f.key, parts: parts([f]), mp, cost: 0 });
      else candidates.push({ skill, parts: parts(fallen), mp, cost: 0 });
      continue;
    }
    // ダイス・スロット: 出る特技の見込みを、出る確率で重みをつけて足す
    if (skill.gamble) {
      candidates.push({ skill, parts: gambleValueParts(s, actor, skill), mp, cost: 0 });
      continue;
    }
    const self = selfValue(s, actor, skill, foes[0]);
    // 結界: 張ったときの見込み（前の結界を消すぶんも）。相手に悪いものは debuff、味方に良い・悪いものは buff に入れる
    const field = barrierValue(s, actor, skill);
    const withSelf = (p: ValueParts): ValueParts => ({
      ...p,
      buff: p.buff + self.gain + Math.min(0, field),
      debuff: p.debuff + Math.max(0, field),
    });
    // 反転の結界のあいだの回復: 相手にも使える（相手へのダメージとして見積もる）
    if (healAtFoes(s, skill) && foes.length) {
      if (skill.target === "ally") {
        for (const t of foes) candidates.push({ skill, target: t.key, parts: withSelf(skillValueParts(s, actor, t, skill)), mp, cost: self.cost });
      } else {
        const parts = foes.reduce((sum, t) => addParts(sum, skillValueParts(s, actor, t, skill)), { damage: 0, heal: 0, buff: 0, debuff: 0 });
        candidates.push({ skill, target: foes[0].key, parts: withSelf(parts), mp, cost: self.cost });
      }
    }
    if (skill.target === "enemy" || skill.target === "ally") {
      for (const t of pool) candidates.push({ skill, target: t.key, parts: withSelf(skillValueParts(s, actor, t, skill)), mp, cost: self.cost });
    } else {
      const parts = pool.reduce((sum, t) => addParts(sum, skillValueParts(s, actor, t, skill)), { damage: 0, heal: 0, buff: 0, debuff: 0 });
      candidates.push({ skill, parts: withSelf(parts), mp, cost: self.cost });
    }
  }
  if (candidates.length === 0) return null;
  // どの行動も役に立たない・相手を助けてしまう（反転の結界で、攻撃が相手の回復になるときなど）なら防御する。
  // 防御の見込みは 0。同じ 0 なら先に並べた防御を選ぶ（満タンの相手への攻撃＝回復 0 よりも防御）
  candidates.unshift({ skill: DEFEND_PSEUDO, parts: { damage: 0, heal: 0, buff: 0, debuff: 0 }, mp: 0, cost: 0 });

  const focus: keyof ValueParts | null =
    tactic === "aggressive"
      ? "damage"
      : tactic === "support"
        ? "buff"
        : tactic === "weaken"
          ? "debuff"
          : tactic === "careful" && (friends.some((f) => f.hp < f.stats.hp * CAREFUL_HP_RATE) || fallenOf(s, actor.side).length > 0)
            ? "heal"
            : null;
  // 優先するものが見込める候補があれば、その中から（優先するものの大きさ → 合計 の順で）選ぶ
  const focused = focus ? candidates.filter((c) => c.parts[focus] > 0) : [];
  const pool = focused.length ? focused : candidates;
  const favor = new Set(actor.autoFavor ?? []);
  const score = (c: (typeof candidates)[number]) => {
    const gain = focused.length && focus ? c.parts[focus] * 10 + sumParts(c.parts) : sumParts(c.parts);
    // よく使う特技: 見込み（効果のぶん）を倍にする（見込みがなければそのまま）
    return (favor.has(c.skill.id) && gain > 0 ? gain * AUTO_FAVOR_RATE : gain) - c.cost - c.mp * 0.01;
  };
  let best = pool.reduce((a, b) => (score(b) > score(a) ? b : a));
  // 自爆の特技は「戦う」より優先する: 「戦う」を選ぶところで、見込みのある（自爆のぶんを引く前がプラスの）自爆の特技があれば、そちらを使う
  if (best.skill.id === 0) {
    const gainOf = (c: (typeof candidates)[number]) => score(c) + c.cost;
    const blast = pool.filter((c) => c.skill.self?.faint && c.skill.self.condition !== "miss" && gainOf(c) > 0);
    if (blast.length) best = blast.reduce((a, b) => (gainOf(b) > gainOf(a) ? b : a));
  }
  if (best.skill === DEFEND_PSEUDO) return { actor: actor.key, type: "defend" };
  return best.skill.id === 0
    ? { actor: actor.key, type: "fight", target: best.target }
    : { actor: actor.key, type: "skill", skillId: best.skill.id, target: best.target };
}

// ---------------------------------------------------------------- 戦闘後

/** 敵 1 体が落とす経験値 */
export function enemyExp(e: Pick<Fighter, "level" | "rank" | "expMultiplier">, ranks: RankTable = DEFAULT_RANK_TABLE): number {
  return BATTLE.baseExp * Math.pow(BATTLE.expGrowth, e.level - 1) * getRank(e.rank, ranks).exp_rate * e.expMultiplier;
}

/**
 * 経験値の配分: 場に残った味方は、全員が敵の合計をそのまま受け取る（人数で割らない）。
 * スタンバイの生存者は半分
 */
export function battleExp(s: BattleState, ranks: RankTable = DEFAULT_RANK_TABLE): { monster_id: string; amount: number }[] {
  const total = s.fighters.filter((f) => f.side === "enemy").reduce((sum, e) => sum + enemyExp(e, ranks), 0);
  const field = s.fighters.filter((f) => f.side === "ally" && f.onField && !f.fainted && f.monsterId);
  const reserves = s.fighters.filter((f) => f.side === "ally" && !f.onField && !f.fainted && f.monsterId);
  if (field.length === 0) return [];
  const share = Math.floor(total);
  return [
    // パッシブ特技の経験値の倍率は、持っているモンスター本人だけにかかる
    ...field.map((f) => ({ monster_id: f.monsterId!, amount: Math.floor(share * (f.expRate ?? 1)) })),
    ...reserves.map((f) => ({ monster_id: f.monsterId!, amount: Math.floor(share * BATTLE.standbyExpRate * (f.expRate ?? 1)) })),
  ];
}

/** 探索中に持ち越す HP・MP */
export function partyState(s: BattleState): Record<string, { hp: number; mp: number }> {
  return Object.fromEntries(
    s.fighters.filter((f) => f.side === "ally" && f.monsterId).map((f) => [f.monsterId!, { hp: f.hp, mp: f.mp }]),
  );
}
