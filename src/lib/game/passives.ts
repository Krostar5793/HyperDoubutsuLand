import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Stat, Stats } from "./growth";
import type { ResistanceLevelCode } from "./resistance";
import type { GambleMods } from "./gamble";

/**
 * パッシブ特技（持っているだけで効く特技。Skills.category = passive）の効果の計算。
 * 画面（モンスター詳細）とサーバー（戦闘・探索）の両方で使う
 */

export type PassiveRow = {
  skill_id: number;
  effect_type: string;
  stat: string | null;
  mode: string;
  value: number | string | null;
  element_id: number | null;
  status_effect_id: number | null;
  level: string | null;
  target_skill_id: number | null;
  target_element_id: number | null;
  target_category: string | null;
  /** 複数回行動・複数回ヒット: 最小・最大回数（value は追加の確率 %） */
  min_count?: number | null;
  max_count?: number | null;
  /** type_resist: 特技のタイプ */
  skill_type_id?: number | null;
  /** カウンター: 発動率（%。null なら 100%） */
  chance?: number | null;
  /** dice_weight: 出目 */
  dice_face?: number | null;
  /** slot_symbol: スロットの絵柄（Slot_Symbols.id） */
  slot_symbol_id?: number | null;
};

/** 特技の強化（消費 MP・威力・付与率）。対象がどれもなければすべての特技 */
export type SkillMod = {
  kind: "mp" | "power" | "chance" | "hits" | "crit" | "accuracy" | "status";
  mode: "percent" | "fixed";
  value: number;
  skillId?: number;
  elementId?: number;
  category?: string;
  /** 特技のタイプ（Skill_Types.id） */
  typeId?: number;
  /** status のみ: 相手がこの状態異常にかかっていればダメージ +value % */
  statusId?: number;
  /** hits のみ: 最小・最大回数（value は追加の確率 %） */
  min?: number;
  max?: number;
};

/** 回数の決め方: 最小回数のあと、chance（%）の確率で 1 回ずつ追加（失敗したらそこで終わり。最大回数まで） */
export type CountSpec = { min: number; max: number; chance: number };

export function rollCount(spec: CountSpec | null | undefined, random: () => number): number {
  if (!spec) return 1;
  let n = Math.max(1, spec.min);
  while (n < spec.max && random() * 100 < spec.chance) n++;
  return n;
}

/** 複数の指定があるときは、それぞれ大きい方（最小回数・最大回数・確率）を使う */
export function mergeSpecs(specs: CountSpec[]): CountSpec | null {
  if (specs.length === 0) return null;
  const min = Math.max(...specs.map((x) => x.min));
  return { min, max: Math.max(min, ...specs.map((x) => x.max)), chance: Math.max(...specs.map((x) => x.chance)) };
}

const specOf = (p: PassiveRow): CountSpec => {
  const min = Math.max(1, Number(p.min_count ?? 1));
  return { min, max: Math.max(min, Number(p.max_count ?? min)), chance: num(p.value) };
};

/** 複数回行動（multi_action）の回数の決め方。なければ null（1 回） */
export function multiActionOf(passives: PassiveRow[]): CountSpec | null {
  return mergeSpecs(passives.filter((p) => p.effect_type === "multi_action").map(specOf));
}

/** その特技のヒット数の決め方（multi_hit）。「戦う」は対象が すべて・攻撃 のときに含む。なければ null（1 回） */
/** 「戦う」も対象にする効果（複数回ヒット・会心率）の対象の判定: 「戦う」は対象が すべて・攻撃・「戦う」のとき */
function matchesWithFight(m: SkillMod, skill: SkillRef) {
  return skill.id === 0
    ? m.skillId === undefined && m.elementId === undefined && m.typeId === undefined && (m.category === undefined || m.category === "attack" || m.category === "fight")
    : modMatches(m, skill);
}

/** 会心率に足すポイント（パッシブ特技・装備。「戦う」も すべて・攻撃 のときに含む） */
export function critBonus(mods: SkillMod[] | undefined, skill: SkillRef) {
  return (mods ?? []).filter((m) => m.kind === "crit" && matchesWithFight(m, skill)).reduce((s, m) => s + m.value, 0);
}

/**
 * 状態異常の相手へのダメージの倍率（パッシブ特技・装備の status_damage）。
 * 相手がかかっている状態異常の % を足し合わせる（+50 と +30 なら 1.8 倍。0 より下がらない）。
 * 対象は会心率と同じ（「戦う」も すべて・攻撃 のときに含む）
 */
export function statusDamageRate(mods: SkillMod[] | undefined, skill: SkillRef, ailments: Record<string, unknown> | undefined) {
  const pct = (mods ?? [])
    .filter((m) => m.kind === "status" && m.statusId !== undefined && ailments?.[String(m.statusId)] && matchesWithFight(m, skill))
    .reduce((s, m) => s + m.value, 0);
  return Math.max(0, (100 + pct) / 100);
}

/** 命中率に足すポイント（パッシブ特技・装備。対象は会心率と同じ。「戦う」も すべて・攻撃 のときに含む） */
export function accuracyBonus(mods: SkillMod[] | undefined, skill: SkillRef) {
  return (mods ?? []).filter((m) => m.kind === "accuracy" && matchesWithFight(m, skill)).reduce((s, m) => s + m.value, 0);
}

/**
 * 受けるダメージの倍率（パッシブ特技・装備の damage_taken。値は減らす %）。
 * 回避率と同じく掛け算で重ねる: 30% と 30% なら 0.7 × 0.7 = 0.49 倍（51% 減）。マイナスは受けるダメージが増える。
 * 攻撃のダメージの最後（威力の変化と同じところ）にかける
 */
/**
 * 攻撃で状態異常（attack_status）・反撃で状態異常（counter_status）。
 * status_effect_id を value % の確率で（attack: 自分の攻撃が当たった相手に / counter: 自分を攻撃してきた相手に）。
 * skill_type_id があればそのタイプの特技だけ、なければすべての攻撃（「戦う」も含む）
 */
export function statusTriggersOf(passives: PassiveRow[]): { when: "attack" | "counter"; statusId: number; chance: number; typeId: number | null }[] {
  return passives
    .filter((p) => (p.effect_type === "attack_status" || p.effect_type === "counter_status") && p.status_effect_id !== null)
    .map((p) => ({
      when: p.effect_type === "attack_status" ? ("attack" as const) : ("counter" as const),
      statusId: p.status_effect_id!,
      chance: Math.min(100, Math.max(0, num(p.value))),
      typeId: p.skill_type_id ?? null,
    }));
}

/**
 * カウンター（counter）: skill_type_id のタイプ（null ならすべての攻撃）を受けたら「戦う」で反撃する。
 * 威力は mode で: fixed（value）/ mirror（相手の攻撃の威力）/ range（min_count〜max_count からランダム）。chance（%）の確率で発動
 */
export function countersOf(passives: PassiveRow[]): { typeId: number | null; mode: "fixed" | "mirror" | "range"; power: number; min: number; max: number; chance: number }[] {
  return passives
    .filter((p) => p.effect_type === "counter")
    .map((p) => ({
      typeId: p.skill_type_id ?? null,
      mode: p.mode === "mirror" || p.mode === "range" ? p.mode : "fixed",
      power: num(p.value),
      min: p.min_count ?? 100,
      max: p.max_count ?? p.min_count ?? 100,
      chance: p.chance == null ? 100 : Math.min(100, Math.max(0, num(p.chance))),
    }));
}

/**
 * ○○ブレイク（element_break / status_break / type_break）: 自分の特技・攻撃で相手に判定するとき、相手の耐性を value 段階低くする。
 * 対象の id（属性・状態異常・タイプ）が空ならその種類すべて
 */
type Break = { kind: "element" | "status" | "type"; id: number | null; stages: number };
export function breaksOf(passives: PassiveRow[]): Break[] {
  return passives.flatMap((p): Break[] => {
    const stages = Math.max(0, Math.trunc(num(p.value)));
    if (!stages) return [];
    if (p.effect_type === "element_break") return [{ kind: "element", id: p.element_id, stages }];
    if (p.effect_type === "status_break") return [{ kind: "status", id: p.status_effect_id, stages }];
    if (p.effect_type === "type_break") return [{ kind: "type", id: p.skill_type_id ?? null, stages }];
    return [];
  });
}

/** 生き残る（endure）: 最初の 1 つの「生き残る状態」の id（なければ null）。発動は 1 回の戦闘で 1 回まで */
export function endureStatusOf(passives: PassiveRow[]): number | null {
  return passives.find((p) => p.effect_type === "endure" && p.status_effect_id !== null)?.status_effect_id ?? null;
}

export function damageTakenRateOf(passives: PassiveRow[]) {
  // 属性・特技のタイプを指定したものは damageTakenByOf（受けた攻撃で決まる）
  const values = passives.filter((p) => p.effect_type === "damage_taken" && p.element_id == null && p.skill_type_id == null).map((p) => Math.min(100, num(p.value)));
  if (values.length === 0) return 1;
  return Math.round(values.reduce((r, v) => r * (1 - v / 100), 1) * 10000) / 10000;
}

/**
 * 属性・特技のタイプを指定した被ダメージ減少（damage_taken で element_id・skill_type_id のどちらか・両方があるもの）。
 * 受けた攻撃の属性・タイプが合うときだけ rate 倍（両方あれば両方が合うとき）。いくつも合えば掛け算
 */
export function damageTakenByOf(passives: PassiveRow[]): { elementId: number | null; typeId: number | null; rate: number }[] {
  return passives
    .filter((p) => p.effect_type === "damage_taken" && (p.element_id != null || p.skill_type_id != null))
    .map((p) => ({ elementId: p.element_id ?? null, typeId: p.skill_type_id ?? null, rate: Math.max(0, 1 - Math.min(100, num(p.value)) / 100) }))
    .filter((x) => x.rate !== 1);
}

/** 被ダメージ減少の対象（「〜の」。属性・タイプの指定がなければ空） */
export function damageTakenTargetText(
  elementId: number | null | undefined,
  typeId: number | null | undefined,
  names: { elements?: Record<string, string>; skillTypes?: Record<string, string> },
): string {
  const parts = [
    elementId != null ? `${names.elements?.[elementId] ?? "？"}属性` : "",
    typeId != null ? `${names.skillTypes?.[typeId] ?? "？"}タイプ` : "",
  ].filter(Boolean);
  return parts.length ? `${parts.join("・")}の攻撃で` : "";
}

/**
 * 行動の素早さの補正（%。パッシブ特技・装備の action_speed の合計）。順番を決めるときの素早さにかける。
 * 補正のある特技を使うときは、特技の補正だけを使う（battle.ts の actionSpeedPercent）
 */
export function actionSpeedOf(passives: PassiveRow[]) {
  return passives.filter((p) => p.effect_type === "action_speed").reduce((sum, p) => sum + num(p.value), 0);
}

/**
 * 攻撃の回避率（%。パッシブ特技・装備の evasion を掛け算で重ねる）。
 * 当たる確率どうしを掛ける: 20% と 20% なら 1 − 0.8 × 0.8 = 36%。マイナス（当たりやすくなる）は 1 + 値 として掛ける。
 * 小数第 2 位まで
 */
export function evasionOf(passives: PassiveRow[]) {
  const values = passives.filter((p) => p.effect_type === "evasion").map((p) => Math.min(100, num(p.value)));
  if (values.length === 0) return 0;
  const hitRate = values.reduce((r, v) => r * (1 - v / 100), 1);
  return Math.round((1 - hitRate) * 10000) / 100;
}

export function hitSpecOf(mods: SkillMod[] | undefined, skill: SkillRef): CountSpec | null {
  const list = (mods ?? []).filter(
    (m) =>
      m.kind === "hits" &&
      matchesWithFight(m, skill),
  );
  return mergeSpecs(list.map((m) => ({ min: m.min ?? 1, max: m.max ?? m.min ?? 1, chance: m.value })));
}

const num = (v: number | string | null) => Number(v ?? 0);
const STATS: Stat[] = ["hp", "mp", "atk", "def", "int", "spd"];

/**
 * ステータスの変化。HP は 1、ほかは 0 より下がらない。
 *   ・% のプラスは足し算でまとめる（+20% と +20% → +40%）
 *   ・% のマイナスはそれぞれ掛ける（プラスでは打ち消せない。−90% と +50% → ×1.5 × 0.1 = ×0.15）
 *   ・固定値は足し算（% のあとに足す）
 */
export function applyPassiveStats(stats: Stats, passives: PassiveRow[]): Stats {
  const result = { ...stats };
  for (const stat of STATS) {
    const rows = passives.filter((p) => p.effect_type === "stat" && p.stat === stat);
    if (rows.length === 0) continue;
    const percents = rows.filter((p) => p.mode === "percent").map((p) => num(p.value));
    const up = 1 + percents.filter((v) => v > 0).reduce((s, v) => s + v, 0) / 100;
    const down = percents.filter((v) => v < 0).reduce((r, v) => r * Math.max(0, 1 + v / 100), 1);
    const fixed = rows.filter((p) => p.mode !== "percent").reduce((s, p) => s + num(p.value), 0);
    // 小数の誤差（150 が 149.999… になるなど）で 1 減らないように、わずかに足してから切り捨てる
    result[stat] = Math.max(stat === "hp" ? 1 : 0, Math.floor(stats[stat] * up * down + fixed + 1e-9));
  }
  return result;
}

/** 耐性の強さの順（パッシブ特技どうしが同じ相手に別々の耐性を付けたときは、強い方を使う） */
const STRENGTH: ResistanceLevelCode[] = ["weak", "normal", "resist", "adapt", "immune", "absorb", "reflect"];

/** 耐性の種類（指定）と、それを段階で動かす効果・対象の id の列 */
export type ResistKind = "element_resist" | "status_resist" | "type_resist";
const STEP_OF: Record<ResistKind, string> = {
  element_resist: "element_resist_step",
  status_resist: "status_resist_step",
  type_resist: "type_resist_step",
};
const idOf = (p: PassiveRow, kind: ResistKind) =>
  kind === "element_resist" ? p.element_id : kind === "type_resist" ? (p.skill_type_id ?? null) : p.status_effect_id;

/**
 * 耐性の変化を重ねる（パッシブ特技・装備の耐性は、種族の耐性より優先）。
 * 指定（element_resist など）を反映してから、段階（element_resist_step など）を足して動かす
 */
export function applyPassiveResist(
  base: Record<string, ResistanceLevelCode>,
  passives: PassiveRow[],
  kind: ResistKind,
  /** 段階変化で「すべて」を対象にするときの id の一覧（すべての属性・状態異常・タイプ） */
  allIds: number[] = [],
): Record<string, ResistanceLevelCode> {
  return Object.fromEntries(Object.entries(resolvePassiveResist(base, passives, kind, allIds)).map(([id, r]) => [id, r.level]));
}

/** 指定だけを重ねる（強い方を使う。対象の id が空なら allIds のすべて） */
export function applyResistOverrides(
  base: Record<string, ResistanceLevelCode>,
  passives: PassiveRow[],
  kind: ResistKind,
  allIds: number[] = [],
): Record<string, ResistanceLevelCode> {
  const overrides: Record<string, ResistanceLevelCode> = {};
  for (const p of passives) {
    if (p.effect_type !== kind || !p.level) continue;
    const target = idOf(p, kind);
    const level = p.level as ResistanceLevelCode;
    for (const x of target != null ? [target] : allIds) {
      const id = String(x);
      const cur = overrides[id];
      if (!cur || STRENGTH.indexOf(level) > STRENGTH.indexOf(cur)) overrides[id] = level;
    }
  }
  return { ...base, ...overrides };
}

/** 段階で動かすときの並び（弱点 → 無効）。上げても無効より上にはならない */
const LADDER: ResistanceLevelCode[] = ["weak", "normal", "resist", "adapt", "immune"];

/**
 * 耐性の段階変化（*_resist_step。value = 段階。マイナスで下がる。対象の id が空ならすべて）。
 * 指定を反映したあとの耐性から、同じ相手の段階をすべて足して動かす。
 * 上限は無効。無効を超えたぶんは over に数え、下がる段階をそのぶん打ち消す（無効+1 に −2 → 適応）。
 * 反射・吸収は無効の 1 つ上として数える（反射 に −1 → 無効、反射+1 に −2 → 無効）。下限は弱点
 */
export function resolvePassiveResist(
  base: Record<string, ResistanceLevelCode>,
  passives: PassiveRow[],
  kind: ResistKind,
  allIds: number[] = [],
): Record<string, { level: ResistanceLevelCode; over: number }> {
  const set = applyResistOverrides(base, passives, kind, allIds);
  const total = new Map<string, number>();
  for (const p of passives) {
    if (p.effect_type !== STEP_OF[kind] || num(p.value) === 0) continue;
    const id = idOf(p, kind);
    const ids = id !== null ? [id] : allIds;
    for (const x of ids) total.set(String(x), (total.get(String(x)) ?? 0) + Math.trunc(num(p.value)));
  }
  const result: Record<string, { level: ResistanceLevelCode; over: number }> = {};
  for (const [id, level] of Object.entries(set)) result[id] = { level, over: 0 };
  for (const [id, n] of total) result[id] = stepResistDetail(set[id] ?? "normal", n);
  return result;
}

/** 状態異常の耐性（指定を反映済みの耐性に、段階だけを足す） */
export function resolveStatusResist(
  base: Record<string, ResistanceLevelCode>,
  passives: PassiveRow[],
  allStatusIds: number[] = [],
): Record<string, { level: ResistanceLevelCode; over: number }> {
  return resolvePassiveResist(base, passives.filter((p) => p.effect_type !== "status_resist"), "status_resist", allStatusIds);
}

export function applyStatusResistSteps(
  base: Record<string, ResistanceLevelCode>,
  passives: PassiveRow[],
  allStatusIds: number[] = [],
): Record<string, ResistanceLevelCode> {
  return Object.fromEntries(Object.entries(resolveStatusResist(base, passives, allStatusIds)).map(([id, r]) => [id, r.level]));
}

/**
 * 耐性を n 段階動かす。反射・吸収は無効の 1 つ上として数える（1 段階下げると無効、2 段階で適応）。
 * いちばん上（反射・吸収なら反射・吸収、それ以外は無効）を超えたぶんは over に数える
 */
export function stepResistDetail(level: ResistanceLevelCode, n: number): { level: ResistanceLevelCode; over: number } {
  const top = level === "reflect" || level === "absorb" ? level : null;
  const max = LADDER.length - 1;
  const i = (top ? max + 1 : LADDER.indexOf(level)) + n;
  if (top && i > max) return { level: top, over: i - (max + 1) };
  if (i >= max) return { level: "immune", over: i - max };
  return { level: LADDER[Math.max(0, i)], over: 0 };
}

export function stepResist(level: ResistanceLevelCode, n: number): ResistanceLevelCode {
  return stepResistDetail(level, n).level;
}

export function skillModsOf(passives: PassiveRow[]): SkillMod[] {
  const kinds: Record<string, SkillMod["kind"]> = {
    skill_mp: "mp",
    skill_power: "power",
    skill_chance: "chance",
    multi_hit: "hits",
    crit_rate: "crit",
    accuracy: "accuracy",
    status_damage: "status",
  };
  return passives
    .filter((p) => p.effect_type in kinds)
    .map((p) => ({
      kind: kinds[p.effect_type],
      mode: p.mode === "fixed" ? "fixed" : "percent",
      value: num(p.value),
      ...(p.target_skill_id !== null ? { skillId: p.target_skill_id } : {}),
      ...(p.target_element_id !== null ? { elementId: p.target_element_id } : {}),
      ...(p.target_category !== null ? { category: p.target_category } : {}),
      ...(p.skill_type_id != null ? { typeId: p.skill_type_id } : {}),
      ...(p.effect_type === "multi_hit" ? { min: specOf(p).min, max: specOf(p).max } : {}),
      ...(p.effect_type === "status_damage" && p.status_effect_id !== null ? { statusId: p.status_effect_id } : {}),
    }));
}

/** その特技が強化の対象か（「戦う」は、対象を「戦う」にしたときだけ） */
/** 強化の対象を調べるための特技の情報（typeId は特技のタイプ。「戦う」はタイプなし） */
export type SkillRef = { id: number; element_id: number | null; category: string; typeId?: number | null };

export function modMatches(mod: SkillMod, skill: SkillRef) {
  if (mod.category === "fight") return skill.id === 0;
  if (skill.id === 0) return false;
  if (mod.skillId !== undefined) return mod.skillId === skill.id;
  if (mod.elementId !== undefined) return mod.elementId === skill.element_id;
  if (mod.typeId !== undefined) return mod.typeId === (skill.typeId ?? null);
  if (mod.category !== undefined) return mod.category === skill.category;
  return true;
}

/** 強化を反映した消費 MP（% 減と固定値の減少を足し合わせる。マイナスなら増える。0 より下がらない） */
export function modifiedMpCost(mods: SkillMod[] | undefined, skill: SkillRef & { mp_cost: number }) {
  const list = (mods ?? []).filter((m) => m.kind === "mp" && modMatches(m, skill));
  if (list.length === 0) return skill.mp_cost;
  const pct = list.filter((m) => m.mode === "percent").reduce((s, m) => s + m.value, 0);
  const fixed = list.filter((m) => m.mode === "fixed").reduce((s, m) => s + m.value, 0);
  return Math.max(0, Math.floor((skill.mp_cost * Math.max(0, 100 - pct)) / 100 - fixed));
}

/** 強化を反映した威力（% を足し合わせる。マイナスなら下がる。0 より下がらない） */
export function modifiedPower(mods: SkillMod[] | undefined, skill: SkillRef & { power: number }) {
  const pct = (mods ?? []).filter((m) => m.kind === "power" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
  return Math.max(0, (skill.power * (100 + pct)) / 100);
}

/**
 * 威力の変化の倍率（% を足し合わせる。0 より下がらない）。
 * 攻撃の特技では、防御を引いたあとのダメージにかける（−60% なら最終的なダメージが 4 割になる）
 */
export function powerRate(mods: SkillMod[] | undefined, skill: SkillRef) {
  const pct = (mods ?? []).filter((m) => m.kind === "power" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
  return Math.max(0, (100 + pct) / 100);
}

/** 付与率に足すポイント */
export function chanceBonus(mods: SkillMod[] | undefined, skill: SkillRef) {
  return (mods ?? []).filter((m) => m.kind === "chance" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
}

/** 経験値の倍率（持っているモンスター本人） */
export function expRateOf(passives: PassiveRow[]) {
  return Math.max(0, 1 + passives.filter((p) => p.effect_type === "exp_rate").reduce((s, p) => s + num(p.value), 0) / 100);
}

/** ペリーカの倍率（パーティの誰かが持っていれば。全員ぶんを足し算） */
export function pericaRateOf(passives: PassiveRow[]) {
  return Math.max(0, 1 + passives.filter((p) => p.effect_type === "perica_rate").reduce((s, p) => s + num(p.value), 0) / 100);
}

/** ドロップ率アップの倍率（+50% → 1.5。複数あるときは掛け算。パーティのだれか・料理が持っていれば敵全体に効く） */
export function dropRateOf(passives: PassiveRow[]) {
  return passives.filter((p) => p.effect_type === "drop_rate").reduce((r, p) => r * Math.max(0, 1 + num(p.value) / 100), 1);
}

/** 仲間になりやすくなる倍率（+50% → 1.5。複数あるときは掛け算。パーティのだれかが持っていれば敵全体に効く） */
export function recruitRateOf(passives: PassiveRow[]) {
  return passives.filter((p) => p.effect_type === "recruit_rate").reduce((r, p) => r * Math.max(0, 1 + num(p.value) / 100), 1);
}

type Client = SupabaseClient<Database>;

/**
 * モンスター（味方の個体 or 敵の種族）ごとに、特技を「使う特技」と「パッシブ特技の効果」に分けて読み込む。
 * 個体の特技（Monster_Skills）が 1 つでもあれば、そちらを優先（図鑑の初期の特技より）
 */
export async function loadUnitSkills(
  supabase: Client,
  /**
   * skillIds があれば、個体・図鑑の特技の代わりにそれを使う（ボス・闘技場の公開パーティ）。
   * equipment があれば、いま身に着けている装備の代わりにそれを使う（闘技場の公開パーティ。効果は今の定義）
   */
  units: { key: string; monsterId: string | null; speciesId: number; skillIds?: number[]; equipment?: { equipmentId: number; plus: number }[] }[],
): Promise<Map<string, { active: number[]; passive: number[]; passives: PassiveRow[] }>> {
  const monsterIds = [...new Set(units.flatMap((u) => (u.monsterId ? [u.monsterId] : [])))];
  const speciesIds = [...new Set(units.map((u) => u.speciesId))];
  const [own, species] = await Promise.all([
    monsterIds.length
      ? supabase.from("Monster_Skills").select("monster_id, slot, skill_id").in("monster_id", monsterIds).order("slot")
      : Promise.resolve({ data: [], error: null }),
    speciesIds.length
      ? supabase.from("Species_Skills").select("species_id, slot, skill_id").in("species_id", speciesIds).order("slot")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (own.error) throw new Error(own.error.message);
  if (species.error) throw new Error(species.error.message);
  const idsOf = (u: { monsterId: string | null; speciesId: number; skillIds?: number[] }) => {
    if (u.skillIds?.length) return u.skillIds;
    const mine = (own.data ?? []).filter((r) => u.monsterId && r.monster_id === u.monsterId).map((r) => r.skill_id);
    return mine.length ? mine : (species.data ?? []).filter((r) => r.species_id === u.speciesId).map((r) => r.skill_id);
  };
  const allIds = [...new Set(units.flatMap(idsOf))];
  const fixedEquipmentIds = [...new Set(units.flatMap((u) => (u.equipment ?? []).map((e) => e.equipmentId)))];
  const [skills, passives, equipped, fixedEquipments] = await Promise.all([
    allIds.length ? supabase.from("Skills").select("id, category").in("id", allIds) : Promise.resolve({ data: [], error: null }),
    allIds.length
      ? supabase
          .from("Skill_Passives")
          .select("skill_id, effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, dice_face, slot_symbol_id")
          .in("skill_id", allIds)
          .order("sort_order")
      : Promise.resolve({ data: [], error: null }),
    // 身に着けている装備の効果（パッシブ特技の効果と同じように扱う）
    monsterIds.length
      ? supabase
          .from("Player_Equipments")
          .select(
            "monster_id, plus, equipment:Equipments(growth_per_level, effects:Equipment_Effects(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, sort_order))",
          )
          .in("monster_id", monsterIds)
      : Promise.resolve({ data: [], error: null }),
    // 決めた装備（効果は今の定義で読む）
    fixedEquipmentIds.length
      ? supabase
          .from("Equipments")
          .select(
            "id, growth_per_level, effects:Equipment_Effects(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, sort_order)",
          )
          .in("id", fixedEquipmentIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (fixedEquipments.error) throw new Error(fixedEquipments.error.message);
  if (skills.error) throw new Error(skills.error.message);
  if (passives.error) throw new Error(passives.error.message);
  if (equipped.error) throw new Error(equipped.error.message);
  const equipmentOf = (monsterId: string | null): PassiveRow[] =>
    (equipped.data ?? [])
      .filter((e) => monsterId && e.monster_id === monsterId && e.equipment)
      .flatMap((e) =>
        [...(e.equipment!.effects ?? [])]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((x) => scaleEquipmentEffect({ ...x, skill_id: 0 }, e.plus, Number(e.equipment!.growth_per_level))),
      );
  const fixedEquipmentOf = (list: { equipmentId: number; plus: number }[]): PassiveRow[] =>
    list.flatMap((x) => {
      const eq = (fixedEquipments.data ?? []).find((e) => e.id === x.equipmentId);
      if (!eq) return [];
      return [...(eq.effects ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((e) => scaleEquipmentEffect({ ...e, skill_id: 0 }, x.plus, Number(eq.growth_per_level)));
    });
  const isPassive = new Set((skills.data ?? []).filter((s) => s.category === "passive").map((s) => s.id));
  return new Map(
    units.map((u) => {
      const ids = idsOf(u);
      const passive = ids.filter((id) => isPassive.has(id));
      return [
        u.key,
        {
          active: ids.filter((id) => !isPassive.has(id)),
          passive,
          passives: [
            ...((passives.data ?? []).filter((p) => passive.includes(p.skill_id)) as PassiveRow[]),
            ...(u.equipment ? fixedEquipmentOf(u.equipment) : equipmentOf(u.monsterId)),
          ],
        },
      ];
    }),
  );
}

/** 強化値で伸びる効果（数値の大きさが意味を持つもの） */
const SCALABLE = new Set(["stat", "skill_mp", "skill_power", "skill_chance", "exp_rate", "perica_rate", "recruit_rate", "drop_rate", "evasion", "crit_rate", "accuracy", "damage_taken", "status_damage", "attack_status", "counter_status", "action_speed"]);

/**
 * 装備の効果を強化値に合わせて伸ばす（強化値 1 ごとに growth %）。
 * ステータス・威力・消費 MP・付与率・経験値・ペリーカなどだけ。耐性・回数などは変わらない。
 * マイナスの値（デメリット。ステータスが下がる・消費 MP が増えるなど）は伸ばさない
 */
export function scaleEquipmentEffect<T extends PassiveRow>(row: T, plus: number, growth: number): T {
  if (!plus || !SCALABLE.has(row.effect_type) || row.value === null || num(row.value) < 0) return row;
  const value = num(row.value) * (1 + (plus * growth) / 100);
  return { ...row, value: Math.round(value * 100) / 100 };
}

/** 今のパーティ（バトル・スタンバイ）のペリーカの倍率。extra: パーティ全体にかかる効果（探索に持っていった料理） */
export async function partyPericaRate(supabase: Client, userId: string, extra: PassiveRow[] = []) {
  const { data: party, error } = await supabase
    .from("Player_Monsters")
    .select("id, species_id, party_slot")
    .eq("owner_id", userId)
    .not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  if (!party?.length) return pericaRateOf(extra);
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id })),
  );
  return pericaRateOf([...[...units.values()].flatMap((u) => u.passives), ...extra]);
}

/** パーティ（バトル・スタンバイ）全員のパッシブ特技・装備と、extra（料理の効果など）から、ドロップ率アップの倍率 */
export async function partyDropRate(supabase: Client, userId: string, extra: PassiveRow[] = []) {
  const { data: party, error } = await supabase
    .from("Player_Monsters")
    .select("id, species_id, party_slot")
    .eq("owner_id", userId)
    .not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  if (!party?.length) return dropRateOf(extra);
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id })),
  );
  return dropRateOf([...[...units.values()].flatMap((u) => u.passives), ...extra]);
}

/** ダイス・スロットのパッシブ特技の効果（target_skill_id があればその特技だけ） */
export function gambleModsOf(passives: PassiveRow[]): GambleMods | undefined {
  const of = (t: string) => passives.filter((p) => p.effect_type === t);
  const dice = of("dice_weight").flatMap((p) => (p.dice_face ? [{ skillId: p.target_skill_id, face: p.dice_face, percent: num(p.value) }] : []));
  const symbols = of("slot_symbol").flatMap((p) => (p.slot_symbol_id ? [{ skillId: p.target_skill_id, symbolId: p.slot_symbol_id, count: Math.trunc(num(p.value)) }] : []));
  const speed = of("slot_speed").map((p) => ({ skillId: p.target_skill_id, percent: num(p.value) }));
  if (!dice.length && !symbols.length && !speed.length) return undefined;
  return { ...(dice.length ? { dice } : {}), ...(symbols.length ? { symbols } : {}), ...(speed.length ? { speed } : {}) };
}

/** パッシブ特技の効果の種類（表示名） */
export const PASSIVE_TYPE_LABELS: Record<string, string> = {
  stat: "ステータスが変わる",
  element_resist: "属性への耐性（指定）",
  element_resist_step: "属性への耐性（段階）",
  status_resist: "状態異常への耐性（指定）",
  status_resist_step: "状態異常への耐性（段階）",
  type_resist: "特技のタイプへの耐性（指定）",
  type_resist_step: "特技のタイプへの耐性（段階）",
  element_break: "属性ブレイク（相手の属性耐性を下げて判定）",
  status_break: "状態異常ブレイク（相手の状態異常耐性を下げて判定）",
  type_break: "タイプブレイク（相手のタイプ耐性を下げて判定）",
  skill_mp: "消費MPの増減",
  skill_power: "威力の変化",
  skill_chance: "特技の追加効果が付きやすくなる",
  exp_rate: "経験値が増える（本人）",
  perica_rate: "ペリーカが増える（パーティ全体）",
  recruit_rate: "敵が仲間になりやすくなる（パーティ全体・重ねると掛け算）",
  drop_rate: "敵がアイテムを落としやすくなる（パーティ全体・重ねると掛け算）",
  evasion: "回避率",
  action_speed: "行動の素早さ（順番）",
  damage_taken: "被ダメージ減少",
  endure: "死に至るダメージで生き残る",
  status_damage: "状態異常の相手へのダメージ",
  attack_status: "攻撃で状態異常を与える",
  counter_status: "攻撃されたら状態異常を与える",
  counter: "カウンター（攻撃されたら反撃する）",
  crit_rate: "会心率",
  accuracy: "命中率",
  multi_action: "複数回行動",
  multi_hit: "複数回ヒット",
  dice_weight: "ダイスの出目が出やすくなる",
  slot_symbol: "スロットの絵柄が増える",
  slot_speed: "スロットのリールの速さ",
};

const STAT_NAMES: Record<string, string> = { hp: "HP", mp: "MP", atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };
const CATEGORY_NAMES: Record<string, string> = { attack: "攻撃", heal: "回復", support: "効果のみ" };

/** パッシブ特技の効果 1 つの説明（例: 攻撃 +20% / 火属性の特技の威力 +30%） */
export function describePassive(
  p: PassiveRow,
  names: {
    elements?: Record<string, string>;
    statusEffects?: Record<string, string>;
    skills?: Record<string, string>;
    levels?: Record<string, string>;
    skillTypes?: Record<string, string>;
    slotSymbols?: Record<string, string>;
  } = {},
): string {
  const v = num(p.value);
  const sign = (x: number) => (x >= 0 ? `+${x}` : `${x}`);
  const target =
    p.target_skill_id !== null
      ? `「${names.skills?.[p.target_skill_id] ?? `特技#${p.target_skill_id}`}」`
      : p.target_element_id !== null
        ? `${names.elements?.[p.target_element_id] ?? "？"}属性の特技`
        : p.skill_type_id != null && p.effect_type !== "type_resist" && p.effect_type !== "type_resist_step" && p.effect_type !== "type_break"
          ? `${names.skillTypes?.[p.skill_type_id] ?? "？"}タイプの特技`
        : p.target_category === "fight"
          ? "「戦う」（通常攻撃）"
          : p.target_category !== null
            ? `${CATEGORY_NAMES[p.target_category] ?? p.target_category}の特技`
            : "すべての特技";
  const level = (code: string | null) => names.levels?.[code ?? ""] ?? code ?? "？";
  const gambleTarget = p.target_skill_id !== null ? target : "ダイス・スロットの特技";
  switch (p.effect_type) {
    case "dice_weight":
      return `${p.target_skill_id !== null ? target : "ダイスの特技"}で、出目 ${p.dice_face ?? "？"} の出やすさ ${sign(v)}%`;
    case "slot_symbol":
      return `${p.target_skill_id !== null ? target : "スロットの特技"}で、リールの「${names.slotSymbols?.[p.slot_symbol_id ?? ""] ?? "？"}」${sign(Math.trunc(v))}個`;
    case "slot_speed":
      return `${gambleTarget === target ? target : "スロットの特技"}のリールの速さ ${sign(v)}%${v < 0 ? "（目押ししやすくなる）" : ""}`;
    case "stat":
      return `${STAT_NAMES[p.stat ?? ""] ?? p.stat} ${sign(v)}${p.mode === "percent" ? "%" : ""}`;
    case "element_resist":
      return `${p.element_id != null ? `${names.elements?.[p.element_id] ?? "？"}属性` : "すべての属性"}に「${level(p.level)}」`;
    case "status_resist":
      return `${p.status_effect_id != null ? (names.statusEffects?.[p.status_effect_id] ?? "？") : "すべての状態異常"}に「${level(p.level)}」`;
    case "type_resist":
      return `${p.skill_type_id != null ? `${names.skillTypes?.[p.skill_type_id] ?? "？"}タイプ` : "すべてのタイプ"}に「${level(p.level)}」`;
    case "status_resist_step":
      return `${p.status_effect_id !== null ? (names.statusEffects?.[p.status_effect_id] ?? "？") : "すべての状態異常"}への耐性 ${sign(Math.trunc(v))}段階`;
    case "element_resist_step":
      return `${p.element_id !== null ? `${names.elements?.[p.element_id] ?? "？"}属性` : "すべての属性"}への耐性 ${sign(Math.trunc(v))}段階`;
    case "type_resist_step":
      return `${p.skill_type_id != null ? `${names.skillTypes?.[p.skill_type_id] ?? "？"}タイプ` : "すべてのタイプ"}への耐性 ${sign(Math.trunc(v))}段階`;
    case "element_break":
      return `${p.element_id !== null ? `${names.elements?.[p.element_id] ?? "？"}属性` : "すべての属性"}ブレイク（自分の特技で、相手のその耐性を ${Math.trunc(v)} 段階低くして判定）`;
    case "status_break":
      return `${p.status_effect_id !== null ? (names.statusEffects?.[p.status_effect_id] ?? "？") : "すべての状態異常"}ブレイク（自分の特技で、相手のその耐性を ${Math.trunc(v)} 段階低くして判定）`;
    case "type_break":
      return `${p.skill_type_id != null ? `${names.skillTypes?.[p.skill_type_id] ?? "？"}タイプ` : "すべてのタイプ"}ブレイク（自分の特技で、相手のその耐性を ${Math.trunc(v)} 段階低くして判定）`;
    case "skill_mp":
      return `${target}の消費 MP ${p.mode === "percent" ? `${Math.abs(v)}% ${v < 0 ? "増" : "減"}` : v < 0 ? `+${-v}` : `−${v}`}`;
    case "skill_power":
      return `${target}の威力 ${sign(v)}%`;
    case "skill_chance":
      return `${target}の付与率 ${sign(v)}`;
    case "exp_rate":
      return `得る経験値 ${sign(v)}%`;
    case "perica_rate":
      return `パーティが得るペリーカ ${sign(v)}%`;
    case "recruit_rate":
      return `敵が仲間になる確率 ×${Math.round(Math.max(0, 1 + v / 100) * 100) / 100}（パーティにいれば。ボスには効かない。重ねると掛け算）`;
    case "drop_rate":
      return `敵がアイテムを落とす確率 ×${Math.round(Math.max(0, 1 + v / 100) * 100) / 100}（パーティにいれば。重ねると掛け算）`;
    case "evasion":
      return `攻撃の回避率 ${sign(v)}%`;
    case "action_speed":
      return `行動の素早さ ${sign(v)}%（順番を決めるとき。補正のある特技を使うときは特技の補正だけ）`;
    case "damage_taken": {
      const by = damageTakenTargetText(p.element_id, p.skill_type_id, names);
      return v >= 0 ? `${by}受けるダメージ ${v}% 減` : `${by}受けるダメージ ${-v}% 増`;
    }
    case "endure":
      return `死に至るダメージを受けても HP 1 で生き残る（${names.statusEffects?.[p.status_effect_id ?? ""] ?? "？"}。戦闘ごとに 1 回）`;
    case "counter": {
      const by = p.skill_type_id != null ? `${names.skillTypes?.[p.skill_type_id] ?? "？"}タイプの特技` : "攻撃（「戦う」も含む）";
      const power =
        p.mode === "mirror"
          ? "相手の攻撃と同じ威力"
          : p.mode === "range"
            ? `威力 ${p.min_count ?? 100}〜${p.max_count ?? p.min_count ?? 100}（ランダム）`
            : `威力 ${v}`;
      const rate = p.chance != null && Number(p.chance) < 100 ? `${Number(p.chance)}% の確率で` : "";
      return `${by}を受けたら、${rate}攻撃してきた相手に反撃（${power}）`;
    }
    case "attack_status":
    case "counter_status": {
      const by = p.skill_type_id != null ? `${names.skillTypes?.[p.skill_type_id] ?? "？"}タイプの特技` : "攻撃（「戦う」も含む）";
      const st = names.statusEffects?.[p.status_effect_id ?? ""] ?? "？";
      return p.effect_type === "attack_status"
        ? `${by}が当たった相手に ${Math.min(100, v)}% で${st}`
        : `${by}で攻撃してきた相手に ${Math.min(100, v)}% で${st}`;
    }
    case "status_damage":
    case "crit_rate":
    case "accuracy": {
      const who =
        p.target_skill_id === null && p.target_element_id === null && p.skill_type_id == null && (p.target_category ?? "attack") === "attack"
          ? `${target}と「戦う」`
          : target;
      if (p.effect_type === "status_damage") return `${names.statusEffects?.[p.status_effect_id ?? ""] ?? "？"}の相手への${who}のダメージ ${sign(v)}%`;
      return `${who}の${p.effect_type === "accuracy" ? "命中率" : "会心率"} ${sign(v)}%`;
    }
    case "multi_action":
    case "multi_hit": {
      const { min, max, chance } = specOf(p);
      const count = min === max ? `${min} 回` : `${min}〜${max} 回（${chance}% で 1 回ずつ追加）`;
      if (p.effect_type === "multi_action") return `1 ターンに ${count}行動`;
      const who =
        p.target_skill_id === null && p.target_element_id === null && p.skill_type_id == null && (p.target_category ?? "attack") === "attack"
          ? `${target}と「戦う」`
          : target;
      return `${who}が ${count}当たる`;
    }
    default:
      return p.effect_type;
  }
}
