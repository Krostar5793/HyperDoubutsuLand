/**
 * DB の行 → 戦闘の特技・状態異常の定義（サーバーの戦闘と、特技エディタのシミュレーターで同じものを使う）
 */
import type { Database } from "@/lib/supabase/database.types";
import type { DownStat, SkillBuff, SkillDef, StatCurve, StatusEffectDef } from "./battle";
import type { GambleSpec } from "./gamble";

type Tables = Database["public"]["Tables"];
export type SkillRow = Tables["Skills"]["Row"];
export type BuffRow = Tables["Skill_Buffs"]["Row"];
export type SkillRows = {
  skills: SkillRow[];
  effects: { skill_id: number; status_effect_id: number; chance: number; to_self: boolean }[];
  buffs: BuffRow[];
  gamble: {
    skill_id: number;
    kind: string;
    face: number | null;
    symbol_id: number | null;
    count: number | null;
    weight: number;
    result_skill_id: number | null;
    power_rate?: number | null;
    chance_rate?: number | null;
    locked?: boolean | null;
  }[];
  symbols: { id: number; name: string; label: string; color: string | null; image_path?: string | null }[];
};

export function toSkillDefs(r: SkillRows): SkillDef[] {
  const symbols = new Map(r.symbols.map((x) => [x.id, x]));
  /** 出目・絵柄の威力・付与率（100% のときは入れない） */
  const rates = (r: SkillRows["gamble"][number]) => ({
    ...(r.power_rate != null && Number(r.power_rate) !== 100 ? { powerRate: Number(r.power_rate) } : {}),
    ...(r.chance_rate != null && Number(r.chance_rate) !== 100 ? { chanceRate: Number(r.chance_rate) } : {}),
  });
  /** ダイス・スロットの設定 */
  const gambleOf = (s: SkillRow): GambleSpec | null => {
    const g = r.gamble.filter((r) => r.skill_id === s.id);
    if (s.gamble_kind === "dice") {
      return {
        kind: "dice",
        faces: g
          .filter((r) => r.kind === "face" && r.face)
          .map((r) => ({ face: r.face!, weight: Number(r.weight), skillId: r.result_skill_id, ...rates(r), ...(r.locked && r.result_skill_id ? { locked: true } : {}) })),
      };
    }
    if (s.gamble_kind === "slot") {
      return {
        kind: "slot",
        reels: s.slot_reels,
        speed: Number(s.slot_speed),
        powerRate: Number(s.slot_power_rate),
        chanceRate: Number(s.slot_chance_rate),
        symbols: g
          .filter((r) => r.kind === "symbol" && r.symbol_id && symbols.has(r.symbol_id))
          .map((r) => {
            const sym = symbols.get(r.symbol_id!)!;
            return { id: sym.id, name: sym.name, label: sym.label, color: sym.color, ...(sym.image_path ? { imagePath: sym.image_path } : {}), count: r.count ?? 1, skillId: r.result_skill_id, ...rates(r) };
          }),
        miss: g.filter((r) => r.kind === "miss" && r.result_skill_id).map((r) => ({ skillId: r.result_skill_id!, weight: Number(r.weight) })),
      };
    }
    return null;
  };
  return r.skills.map((s) => ({
    id: s.id,
    name: s.name ?? "特技",
    category: s.category as SkillDef["category"],
    attack_stat: s.attack_stat as SkillDef["attack_stat"],
    defense_stat: s.defense_stat as SkillDef["defense_stat"],
    power: Number(s.power),
    mp_cost: s.mp_cost,
    target: s.target as SkillDef["target"],
    accuracy: Number(s.accuracy),
    element_id: s.element_id,
    hits: s.hits_max > 1 ? { min: s.hits_min, max: s.hits_max, chance: Number(s.hits_chance) } : null,
    hitsOnly: s.hits_only,
    critRate: s.crit_rate === null ? null : Number(s.crit_rate),
    typeId: s.skill_type_id,
    drainPercent: s.drain_percent === null ? null : Number(s.drain_percent),
    statCurve: toStatCurve(s.stat_curve),
    statusBonus: toStatusBonus(s.status_bonus),
    statRefPercent: s.stat_ref_percent == null ? null : Number(s.stat_ref_percent),
    ignoreSubstitute: s.ignore_substitute ?? false,
    speedMod: s.speed_mod == null ? null : Number(s.speed_mod),
    gamble: gambleOf(s),
    revive:
      s.category === "heal" && s.revive_chance != null && (s.target === "ally" || s.target === "all_allies")
        ? { chance: Number(s.revive_chance), hpPercent: Number(s.revive_hp_percent) }
        : null,
    effects: r.effects
      .filter((e) => e.skill_id === s.id && !e.to_self)
      .map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) })),
    buffs: r.buffs
      .filter((b) => b.skill_id === s.id && !b.to_self)
      .map(toSkillBuff),
    // 使った本人（自分）への効果
    ...selfEffectsOf(s, r.effects.filter((e) => e.skill_id === s.id && e.to_self), r.buffs.filter((b) => b.skill_id === s.id && b.to_self)),
  }));
}

/** DB の stat_curve（jsonb）→ 区間。数字でないものは捨てる */
function toStatCurve(v: unknown): StatCurve | null {
  if (!Array.isArray(v)) return null;
  const curve = v
    .map((c) => ({ from: Number(c?.from), to: Number(c?.to), min: Number(c?.min), max: Number(c?.max) }))
    .filter((c) => [c.from, c.to, c.min, c.max].every(Number.isFinite) && c.to > c.from);
  return curve.length > 0 ? curve : null;
}

/** DB の status_bonus（jsonb）→ 状態異常ごとのダメージ倍率 */
function toStatusBonus(v: unknown): SkillDef["statusBonus"] {
  if (!Array.isArray(v)) return null;
  const list = v
    .map((b) => ({ statusId: Number(b?.status_effect_id), percent: Number(b?.percent) }))
    .filter((b) => Number.isInteger(b.statusId) && Number.isFinite(b.percent) && b.percent >= 0);
  return list.length > 0 ? list : null;
}


export function toSkillBuff(b: BuffRow): SkillBuff {
  return b.kind === "cure"
    ? { kind: "cure", stats: (b.stats ?? []) as DownStat[], statuses: (b.status_ids ?? []).map(Number), chance: Number(b.chance) }
    : {
        kind: "stat_up",
        stat: b.stat as DownStat,
        percent: Number(b.percent),
        turnsMin: b.turns_min ?? 1,
        turnsMax: b.turns_max ?? b.turns_min ?? 1,
        chance: Number(b.chance),
      };
}

/** JSON に入ったステータスアップ・デバフ解除（生き残る状態の trigger_buffs。Skill_Buffs と同じ形） */
export const toSkillBuffs = (list: BuffRow[]) => (Array.isArray(list) ? list.map(toSkillBuff) : []);

/** 自分への効果（なければ何も足さない） */
function selfEffectsOf(
  s: { self_faint: boolean; self_hp_percent: number | null; self_condition: string },
  effects: { status_effect_id: number; chance: number }[],
  buffs: BuffRow[],
): { self?: SkillDef["self"] } {
  const hpPercent = s.self_hp_percent === null ? null : Number(s.self_hp_percent);
  if (!s.self_faint && !hpPercent && effects.length === 0 && buffs.length === 0) return {};
  return {
    self: {
      condition: (s.self_condition as "always" | "hit" | "miss") ?? "always",
      faint: s.self_faint,
      hpPercent,
      effects: effects.map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) })),
      buffs: buffs.map(toSkillBuff),
    },
  };
}


export function toStatusEffectDef(e: {
  id: number; name: string; effect_type: string; stat: string | null; stages: number;
  turns_min: number | null; turns_max: number | null; value: number | null; chance: number | null;
  trigger_status_ids?: number[] | null; trigger_buffs?: unknown; has_resist?: boolean | null; skill_type_id?: number | null;
  element_id?: number | null; barrier_kind?: string | null;
}): StatusEffectDef {
  const noResist = e.has_resist === false ? { hasResist: false } : {};
  if (e.effect_type === "stat_down")
    return { id: e.id, name: e.name, effect_type: "stat_down", stat: e.stat as StatusEffectDef["stat"], stages: e.stages, ...noResist };
  return {
    ...noResist,
    id: e.id,
    name: e.name,
    effect_type: e.effect_type as StatusEffectDef["effect_type"],
    turnsMin: e.turns_min ?? undefined,
    turnsMax: e.turns_max ?? undefined,
    value: e.value == null ? undefined : Number(e.value),
    chance: e.chance == null ? undefined : Number(e.chance),
    ...(e.effect_type === "type_seal" ? { skillTypeId: e.skill_type_id ?? null } : {}),
    // 被ダメージ増減: 受ける攻撃の属性・タイプ（指定があるときだけ）
    ...(e.effect_type === "damage_taken" && e.skill_type_id != null ? { skillTypeId: e.skill_type_id } : {}),
    ...(e.effect_type === "damage_taken" && e.element_id != null ? { elementId: e.element_id } : {}),
    ...(e.effect_type === "barrier" ? { barrierKind: (e.barrier_kind ?? null) as StatusEffectDef["barrierKind"], skillTypeId: e.skill_type_id ?? null } : {}),
    ...(e.effect_type === "endure"
      ? { triggerStatusIds: e.trigger_status_ids ?? [], triggerBuffs: toSkillBuffs((e.trigger_buffs ?? []) as BuffRow[]) }
      : {}),
  };
}
