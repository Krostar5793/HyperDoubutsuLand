import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  battleExp,
  createBattle,
  fleeBattle,
  partyState,
  runTurn,
  type BattleState,
  type Command,
  type FighterInput,
  type SkillDef,
  type StatusEffectDef,
  type SkillBuff,
  type Tactic,
  type DownStat,
  type StatCurve,
  type BossLine,
} from "./battle";
import { check, one, rows } from "./db";
import { actionSpeedOf, breaksOf, countersOf, applyPassiveResist, applyPassiveStats, damageTakenRateOf, endureStatusOf, statusTriggersOf, evasionOf, expRateOf, gambleModsOf, loadUnitSkills, recruitRateOf, multiActionOf, partyPericaRate, skillModsOf } from "./passives";
import type { GambleSpec } from "./gamble";
import { battleItemEffect } from "./items";
import { rollEventLoot, type AreaConfig, type AreaEventLoot, type Enemy } from "./explore";
import { ARENA_LEVEL, statsAt } from "./growth";
import { applySizeRates, loadSizeRules, sizeOf } from "./size";
import { toRankTable, type RankData } from "./ranks";
import { resolveRecruit } from "./recruit";
import { dishRecruitMultiplier, loadExpeditionDish, type Dish } from "./dish";
import type { PassiveRow } from "./passives";
import type { ResistanceLevelCode, ResistanceLevel } from "./resistance";
import { speciesElementResist, toResistanceTable } from "./resistance";

/**
 * 戦闘のサーバー側の処理。引数の supabase は管理者クライアント（createAdminClient）。
 * 呼び出し側で userId がログイン中のユーザー本人であることを確認してから使う。
 */

type Admin = SupabaseClient<Database>;

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };

type SpeciesRow = Database["public"]["Tables"]["Monster_Species"]["Row"];

/** 戦闘に必要な種族の情報（ステータス・特技・耐性）をまとめて読み込む */
async function loadSpeciesData(supabase: Admin, speciesIds: number[]) {
  const [species, statusRes, elementOverrides, matchups, typeRes] = await Promise.all([
    supabase.from("Monster_Species").select("*").in("id", speciesIds),
    supabase.from("Species_Status_Resistances").select("species_id, status_effect_id, level").in("species_id", speciesIds),
    supabase.from("Species_Element_Resistances").select("species_id, element_id, level").in("species_id", speciesIds),
    supabase.from("Element_Matchups").select("attack_element_id, defense_element_id, level"),
    supabase.from("Species_Type_Resistances").select("species_id, skill_type_id, level").in("species_id", speciesIds),
  ]);
  const byId = new Map(rows(species).map((s) => [s.id, s]));

  const elementResist = (s: SpeciesRow): Record<string, ResistanceLevelCode> =>
    speciesElementResist(s, rows(matchups), rows(elementOverrides));
  const statusResist = (id: number): Record<string, ResistanceLevelCode> =>
    Object.fromEntries(
      rows(statusRes).filter((r) => r.species_id === id).map((r) => [String(r.status_effect_id), r.level as ResistanceLevelCode]),
    );
  const typeResist = (id: number): Record<string, ResistanceLevelCode> =>
    Object.fromEntries(rows(typeRes).filter((r) => r.species_id === id).map((r) => [String(r.skill_type_id), r.level as ResistanceLevelCode]));
  return { byId, elementResist, statusResist, typeResist };
}

async function loadSkillDefs(supabase: Admin, skillIds: number[]): Promise<SkillDef[]> {
  if (skillIds.length === 0) return [];
  const [skills, effects, buffs, gambleRows, symbolRows] = await Promise.all([
    supabase.from("Skills").select("*").in("id", skillIds),
    supabase.from("Skill_Effects").select("skill_id, status_effect_id, chance, to_self").in("skill_id", skillIds),
    supabase.from("Skill_Buffs").select("*").in("skill_id", skillIds).order("sort_order"),
    supabase.from("Skill_Gamble").select("skill_id, kind, sort_order, face, symbol_id, count, weight, result_skill_id").in("skill_id", skillIds).order("sort_order"),
    supabase.from("Slot_Symbols").select("id, name, label, color"),
  ]);
  const symbols = new Map(rows(symbolRows).map((x) => [x.id, x]));
  /** ダイス・スロットの設定 */
  const gambleOf = (s: Database["public"]["Tables"]["Skills"]["Row"]): GambleSpec | null => {
    const g = rows(gambleRows).filter((r) => r.skill_id === s.id);
    if (s.gamble_kind === "dice") {
      return { kind: "dice", faces: g.filter((r) => r.kind === "face" && r.face).map((r) => ({ face: r.face!, weight: Number(r.weight), skillId: r.result_skill_id })) };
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
            return { id: sym.id, name: sym.name, label: sym.label, color: sym.color, count: r.count ?? 1, skillId: r.result_skill_id };
          }),
        miss: g.filter((r) => r.kind === "miss" && r.result_skill_id).map((r) => ({ skillId: r.result_skill_id!, weight: Number(r.weight) })),
      };
    }
    return null;
  };
  return rows(skills).map((s) => ({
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
    effects: rows(effects)
      .filter((e) => e.skill_id === s.id && !e.to_self)
      .map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) })),
    buffs: rows(buffs)
      .filter((b) => b.skill_id === s.id && !b.to_self)
      .map(toSkillBuff),
    // 使った本人（自分）への効果
    ...selfEffectsOf(s, rows(effects).filter((e) => e.skill_id === s.id && e.to_self), rows(buffs).filter((b) => b.skill_id === s.id && b.to_self)),
  }));
}

/** 特技の定義と、ダイス・スロットから出る特技（個体のダイスの表の特技 extraIds も）の定義 */
async function loadSkillDefsWithGamble(supabase: Admin, skillIds: number[], extraIds: number[]): Promise<SkillDef[]> {
  const first = await loadSkillDefs(supabase, skillIds);
  const have = new Set(first.map((s) => s.id));
  const subIds = [
    ...new Set([
      ...extraIds,
      ...first.flatMap((s) =>
        !s.gamble ? [] : s.gamble.kind === "dice" ? s.gamble.faces.flatMap((f) => (f.skillId ? [f.skillId] : [])) : [...s.gamble.symbols.flatMap((x) => (x.skillId ? [x.skillId] : [])), ...s.gamble.miss.map((m) => m.skillId)],
      ),
    ]),
  ].filter((id) => !have.has(id));
  return subIds.length ? [...first, ...(await loadSkillDefs(supabase, subIds))] : first;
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

type BuffRow = Database["public"]["Tables"]["Skill_Buffs"]["Row"];

function toSkillBuff(b: BuffRow): SkillBuff {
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
const toSkillBuffs = (list: BuffRow[]) => (Array.isArray(list) ? list.map(toSkillBuff) : []);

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

/** 同じ名前が複数いるときに A / B / C… を付ける */
function distinguishNames(fighters: FighterInput[]) {
  const counts = new Map<string, number>();
  for (const f of fighters) counts.set(f.name, (counts.get(f.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const f of fighters) {
    if ((counts.get(f.name) ?? 0) > 1) {
      const n = seen.get(f.name) ?? 0;
      seen.set(f.name, n + 1);
      f.name = `${f.name} ${String.fromCharCode(65 + n)}`;
    }
  }
}

type MonsterRow = Database["public"]["Tables"]["Player_Monsters"]["Row"];

/** 戦闘に出すモンスター 1 体ぶんの材料（味方の個体 or 探索の敵） */
type Unit = {
  key: string;
  side: "ally" | "enemy";
  slot: number;
  speciesId: number;
  level: number;
  /** プレイヤーのモンスター（LP・合成のボーナス・個体の特技を使う）。探索の敵は null */
  monster: MonsterRow | null;
  isBoss?: boolean;
  /** 図鑑の特技の代わりに使う特技（ボス・闘技場の公開パーティ） */
  skillIds?: number[];
  /** いま身に着けている装備の代わりに使う装備（闘技場の公開パーティ） */
  equipment?: { equipmentId: number; plus: number }[];
  hp?: number;
  mp?: number;
  /** パッシブ特技・装備のほかにかかる効果（探索に持っていった料理） */
  extraPassives?: PassiveRow[];
};

/** 材料から戦闘のモンスターを作る（ステータス・サイズの倍率・耐性・特技・パッシブ特技） */
async function buildFighters(supabase: Admin, units: Unit[]): Promise<FighterInput[]> {
  const speciesIds = [...new Set(units.map((u) => u.speciesId))];
  // 使う特技とパッシブ特技（個体の特技が 1 つでもあれば、そちらを優先）。ほかの読み込みと同時に進める
  const unitSkillsP = loadUnitSkills(
    supabase,
    units.map((u) => ({ key: u.key, monsterId: u.monster?.id ?? null, speciesId: u.speciesId, skillIds: u.skillIds, equipment: u.equipment })),
  );
  const monsterIds = units.flatMap((u) => (u.monster ? [u.monster.id] : []));
  const [data, statusIdRows, elementIdRows, typeIdRows, sizeRules, rankRows, unitSkills, diceRows] = await Promise.all([
    loadSpeciesData(supabase, speciesIds),
    // 耐性なしの状態異常は「すべて」の対象にしない
    supabase.from("Status_Effects").select("id").eq("has_resist", true),
    supabase.from("Elements").select("id"),
    supabase.from("Skill_Types").select("id"),
    loadSizeRules(supabase),
    supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate"),
    unitSkillsP,
    // 個体のダイスの表
    monsterIds.length
      ? supabase.from("Monster_Dice_Tables").select("monster_id, skill_id, face, result_skill_id").in("monster_id", monsterIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  // ダイスの表に使えるのは、同じ側（パーティ）のだれかが持つ特技だけ
  const sideSkills = (side: Unit["side"]) => new Set(units.filter((u) => u.side === side).flatMap((u) => unitSkills.get(u.key)?.active ?? []));
  const allySkills = sideSkills("ally");
  const enemySkills = sideSkills("enemy");
  const diceTablesOf = (u: Unit) => {
    if (!u.monster) return undefined;
    const own = (u.side === "ally" ? allySkills : enemySkills);
    const mine = new Set(unitSkills.get(u.key)?.active ?? []);
    const t: Record<string, Record<string, number>> = {};
    for (const r of rows(diceRows).filter((r) => r.monster_id === u.monster!.id && mine.has(r.skill_id) && own.has(r.result_skill_id))) {
      (t[String(r.skill_id)] ??= {})[String(r.face)] = r.result_skill_id;
    }
    return Object.keys(t).length ? t : undefined;
  };
  // 耐性の段階変化で「すべて」を対象にするときの id
  const allStatusIds = rows(statusIdRows).map((r) => r.id);
  const allElementIds = rows(elementIdRows).map((r) => r.id);
  const allTypeIds = rows(typeIdRows).map((r) => r.id);
  const ranks = toRankTable(rows(rankRows) as RankData[]);
  return units.map((u) => {
    const s = data.byId.get(u.speciesId)!;
    const base = statsAt(s, u.monster ? { ...u.monster, level: u.level } : { level: u.level, ...NO_ALLOC }, ranks);
    const f: FighterInput = {
      key: u.key,
      side: u.side,
      name: u.monster?.nickname ?? s.name,
      speciesId: s.id,
      monsterId: u.monster?.id ?? null,
      imagePath: s.image_path,
      level: u.level,
      rank: s.rank,
      expMultiplier: Number(s.exp_multiplier),
      isBoss: u.isBoss ?? false,
      slot: u.slot,
      size: sizeOf(s),
      // 自動で行動するときの作戦とオートスイッチ（プレイヤーのモンスターだけ）
      ...(u.monster ? { tactic: u.monster.tactic as Tactic, autoOff: u.monster.auto_off_skills, autoFavor: u.monster.auto_favor_skills } : {}),
      stats: applySizeRates(base, sizeOf(s), sizeRules),
      hp: u.hp,
      mp: u.mp,
      skillIds: [],
      elementResist: data.elementResist(s),
      statusResist: data.statusResist(s.id),
      typeResist: data.typeResist(s.id),
    };
    // パッシブ特技の効果（ステータス・耐性・特技の強化・経験値・複数回行動）を反映する
    const k = unitSkills.get(u.key);
    if (!k) return f;
    // 料理の効果も、パッシブ特技・装備の効果と同じように扱う
    const passives = [...k.passives, ...(u.extraPassives ?? [])];
    return {
      ...f,
      skillIds: k.active,
      stats: applyPassiveStats(f.stats, passives),
      elementResist: applyPassiveResist(f.elementResist, passives, "element_resist", allElementIds),
      statusResist: applyPassiveResist(f.statusResist, passives, "status_resist", allStatusIds),
      typeResist: applyPassiveResist(f.typeResist ?? {}, passives, "type_resist", allTypeIds),
      skillMods: skillModsOf(passives),
      expRate: expRateOf(passives),
      // 仲間になりやすくなる: 料理（extraPassives）は全員に付くので数えない（buildBattle で 1 回だけ掛ける）
      ...(recruitRateOf(k.passives) !== 1 ? { recruitRate: recruitRateOf(k.passives) } : {}),
      multiAction: multiActionOf(passives),
      evasion: evasionOf(passives),
      actionSpeed: actionSpeedOf(passives),
      damageTaken: damageTakenRateOf(passives),
      endure: endureStatusOf(passives),
      statusTriggers: statusTriggersOf(passives),
      breaks: breaksOf(passives),
      counters: countersOf(passives),
      passiveSkillIds: k.passive,
      ...(gambleModsOf(passives) ? { gambleMods: gambleModsOf(passives) } : {}),
      ...(diceTablesOf(u) ? { diceTables: diceTablesOf(u) } : {}),
    };
  });
}

/** Status_Effects の行を戦闘で使う形にする */
function toStatusEffectDef(e: {
  id: number; name: string; effect_type: string; stat: string | null; stages: number;
  turns_min: number | null; turns_max: number | null; value: number | null; chance: number | null;
  trigger_status_ids?: number[] | null; trigger_buffs?: unknown; has_resist?: boolean | null; skill_type_id?: number | null;
  barrier_kind?: string | null;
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
    ...(e.effect_type === "barrier" ? { barrierKind: (e.barrier_kind ?? null) as StatusEffectDef["barrierKind"], skillTypeId: e.skill_type_id ?? null } : {}),
    ...(e.effect_type === "endure"
      ? { triggerStatusIds: e.trigger_status_ids ?? [], triggerBuffs: toSkillBuffs((e.trigger_buffs ?? []) as BuffRow[]) }
      : {}),
  };
}

/** 特技・状態異常・耐性の定義を読み込んで、戦闘の状態を作る */
async function assembleBattle(
  supabase: Admin,
  allies: FighterInput[],
  foes: FighterInput[],
  opts: { boss: boolean; pvp?: boolean; manualReplace?: { ally?: boolean; enemy?: boolean }; challengeTurns?: number | null },
) {
  // 戦闘で使う特技と、パッシブ特技（カードや一覧に名前を出すため）の定義
  const skillIds = [...new Set([...allies, ...foes].flatMap((f) => [...f.skillIds, ...(f.passiveSkillIds ?? [])]))];
  const [skills, effects, levels, settings] = await Promise.all([
    loadSkillDefsWithGamble(supabase, skillIds, [...allies, ...foes].flatMap((f) => Object.values(f.diceTables ?? {}).flatMap((t) => Object.values(t)))),
    supabase.from("Status_Effects").select("id, name, effect_type, stat, stages, turns_min, turns_max, value, chance, trigger_status_ids, trigger_buffs, has_resist, skill_type_id, barrier_kind"),
    supabase.from("Resistance_Levels").select("code, name, multiplier, effect"),
    supabase.from("Battle_Settings").select("damage_rate").maybeSingle(),
  ]);
  return createBattle({
    // 設定が読めなければ 1 倍（戦闘は始められるように）
    damageRate: settings.data ? Number(settings.data.damage_rate) : undefined,
    allies,
    enemies: foes,
    skills,
    statusEffects: rows(effects).map((e) => toStatusEffectDef(e)),
    resistance: toResistanceTable(rows(levels) as ResistanceLevel[]),
    boss: opts.boss,
    pvp: opts.pvp,
    manualReplace: opts.manualReplace,
    challengeTurns: opts.challengeTurns ?? undefined,
  });
}

/** 探索で出会った敵と、今のパーティ（枠 1〜8）で戦闘の状態を作る。dish: 探索に持っていった料理（味方全員にかかる） */
export async function buildBattle(
  supabase: Admin,
  userId: string,
  enemies: Enemy[],
  boss: boolean,
  carried: Record<string, { hp: number; mp: number }>,
  dish: Dish | null = null,
  /** ダメージチャレンジのターン数（ボス戦のときだけ） */
  challengeTurns: number | null = null,
): Promise<BattleState> {
  // 手動で入れ替えるかの設定は、ほかと同時に読んでおく
  const manualP = manualReplaceOf(supabase, userId);
  const party = rows(
    await supabase
      .from("Player_Monsters")
      .select("*")
      .eq("owner_id", userId)
      .not("party_slot", "is", null)
      .order("party_slot"),
  );
  if (!party.some((m) => (m.party_slot ?? 99) <= 4)) {
    throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
  }

  const fighters = await buildFighters(supabase, [
    ...party.map((m): Unit => ({
      key: `a${m.party_slot}`,
      side: "ally",
      slot: m.party_slot!,
      speciesId: m.species_id,
      level: m.level,
      monster: m,
      hp: carried[m.id]?.hp,
      mp: carried[m.id]?.mp,
      extraPassives: dish?.effects,
    })),
    ...enemies.map((e, i): Unit => ({
      key: e.id,
      side: "enemy",
      slot: i + 1,
      speciesId: e.species_id,
      level: e.level,
      monster: null,
      isBoss: e.isBoss,
      ...(e.skill_ids?.length ? { skillIds: e.skill_ids } : {}),
    })),
  ]);
  const allies = fighters.filter((f) => f.side === "ally");
  const foes = fighters.filter((f) => f.side === "enemy");

  // 味方と見分けるため、通常の敵には「野生の」を付ける。同じ名前が並ぶときは A / B / C… も付ける
  for (const f of foes) if (!f.isBoss) f.name = `野生の${f.name}`;
  distinguishNames(foes);
  distinguishNames(allies);

  const state = await assembleBattle(supabase, allies, foes, { boss, manualReplace: { ally: await manualP }, challengeTurns });
  // ボスのセリフ（空のセリフは出さない）
  const lines: BossLine[] = enemies.flatMap((e) =>
    (e.lines ?? [])
      .filter((l) => l.text?.trim() && ["start", "hp", "won", "lost"].includes(l.trigger))
      .map((l) => ({ key: e.id, trigger: l.trigger, hpPercent: l.trigger === "hp" ? Number(l.hp_percent ?? 50) : null, text: l.text.trim() })),
  );
  if (lines.length) state.lines = lines;
  // 仲間になりやすくなる倍率は、戦闘のはじめからボス以外の敵にかけておく（あとで使うアイテムの倍率とも掛け合わせ）。
  // 料理の「仲間になりやすい」と、パッシブ特技・装備・料理の効果「仲間になりやすくなる」（パーティのバトル・スタンバイ全員のぶん）をすべて掛け算
  const recruitRate =
    dishRecruitMultiplier(dish) *
    recruitRateOf(dish?.effects ?? []) *
    state.fighters.filter((f) => f.side === "ally").reduce((r, f) => r * (f.recruitRate ?? 1), 1);
  if (recruitRate !== 1 && !boss) for (const f of state.fighters) if (f.side === "enemy" && !f.isBoss) state.itemBoosts[f.key] = [recruitRate];
  return state;
}

/**
 * 闘技場の対戦: 2 人の対戦用パーティ（Arena_Party）で戦闘の状態を作る。ホストが味方、ゲストが敵。
 * レベルは ARENA_LEVEL に固定（LP・合成のボーナス・サイズ・パッシブ特技はそのまま）。名前には持ち主を付けない（同じ名前なら A / B…）
 */
export { ARENA_LEVEL };

/** 対戦用パーティ（Arena_Party）の並び */
type ArenaSlot = { slot: number; monster_id: string };

/** 対戦用パーティの並びから、戦闘のモンスターを作る（持ち主のモンスターだけ。いなくなったものは飛ばす） */
async function arenaFighters(supabase: Admin, ownerId: string, slots: ArenaSlot[], side: "ally" | "enemy"): Promise<FighterInput[]> {
  const ids = slots.map((s) => s.monster_id);
  const monsters = ids.length
    ? rows(await supabase.from("Player_Monsters").select("*").eq("owner_id", ownerId).in("id", ids))
    : [];
  const units = slots
    .map((s) => ({ s, m: monsters.find((m) => m.id === s.monster_id) }))
    .filter((x): x is { s: ArenaSlot; m: (typeof monsters)[number] } => !!x.m)
    .sort((a, b) => a.s.slot - b.s.slot)
    .map(({ s, m }): Unit => ({ key: `${side === "ally" ? "a" : "b"}${s.slot}`, side, slot: s.slot, speciesId: m.species_id, level: ARENA_LEVEL, monster: m }));
  if (!units.some((u) => u.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーが 1 体もいません");
  return buildFighters(supabase, units);
}

async function currentArenaSlots(supabase: Admin, ownerId: string): Promise<ArenaSlot[]> {
  return rows(await supabase.from("Arena_Party").select("slot, monster_id").eq("owner_id", ownerId).order("slot"));
}

/** 2 つの陣営から対戦の戦闘を作る。同じ名前が両方にいても見分けられるように、全員まとめて A / B… を付ける */
function assembleArena(supabase: Admin, allies: FighterInput[], foes: FighterInput[], manualReplace?: { ally?: boolean; enemy?: boolean }) {
  const all = [...allies, ...foes];
  distinguishNames(all);
  return assembleBattle(supabase, all.filter((f) => f.side === "ally"), all.filter((f) => f.side === "enemy"), {
    boss: false,
    pvp: true,
    manualReplace,
  });
}

/** 編成画面の「自動入れ替えなし」（profiles.manual_replace） */
async function manualReplaceOf(supabase: Admin, userId: string): Promise<boolean> {
  const { data } = await supabase.from("profiles").select("manual_replace").eq("id", userId).maybeSingle();
  return !!data?.manual_replace;
}

export async function buildArenaBattle(supabase: Admin, hostId: string, guestId: string): Promise<BattleState> {
  const [host, guest, hostManual, guestManual] = await Promise.all([
    currentArenaSlots(supabase, hostId).then((s) => arenaFighters(supabase, hostId, s, "ally")),
    currentArenaSlots(supabase, guestId).then((s) => arenaFighters(supabase, guestId, s, "enemy")),
    manualReplaceOf(supabase, hostId),
    manualReplaceOf(supabase, guestId),
  ]);
  return assembleArena(supabase, host, guest, { ally: hostManual, enemy: guestManual });
}

/** 公開したパーティの 1 体。build は公開したときの育成状態（個体・特技・装備）で、対戦のたびにここから組み立て直す */
export type ArenaSnapshotFighter = FighterInput & {
  build?: { monster: MonsterRow; skillIds: number[]; equipment: { equipmentId: number; plus: number }[] };
};

/**
 * 保存したパーティを公開するときの、戦闘用のモンスター（相手側）。育成状態（レベル・LP・特技・装備）はこのときのまま固定する
 * （あとで育てても・リリースしても、公開したパーティは変わらない）。
 * パッシブ特技・装備の効果は固定せず、対戦のたびに今の定義で組み立て直す（refreshArenaSnapshot）
 */
export async function buildArenaSnapshot(supabase: Admin, ownerId: string, slots: ArenaSlot[]): Promise<ArenaSnapshotFighter[]> {
  const fighters = await arenaFighters(supabase, ownerId, slots, "enemy");
  const ids = fighters.flatMap((f) => (f.monsterId ? [f.monsterId] : []));
  const [monsters, equipped] = ids.length
    ? await Promise.all([
        supabase.from("Player_Monsters").select("*").eq("owner_id", ownerId).in("id", ids),
        supabase.from("Player_Equipments").select("monster_id, equipment_id, plus").in("monster_id", ids),
      ])
    : [{ data: [] as MonsterRow[], error: null }, { data: [] as { monster_id: string | null; equipment_id: number; plus: number }[], error: null }];
  return fighters.map((f) => {
    const monster = rows(monsters).find((m) => m.id === f.monsterId);
    if (!monster) return f;
    return {
      ...f,
      build: {
        monster,
        skillIds: [...f.skillIds, ...(f.passiveSkillIds ?? [])],
        equipment: rows(equipped)
          .filter((e) => e.monster_id === f.monsterId)
          .map((e) => ({ equipmentId: e.equipment_id, plus: e.plus })),
      },
    };
  });
}

/**
 * 公開したパーティを、今のパッシブ特技・装備・種族の定義で組み立て直す（育成状態は公開したときのまま）。
 * build のない古い公開パーティは、公開したときの値をそのまま使う
 */
export async function refreshArenaSnapshot(supabase: Admin, snapshot: ArenaSnapshotFighter[]): Promise<FighterInput[]> {
  const units: Unit[] = snapshot.flatMap((f) =>
    f.build
      ? [
          {
            key: f.key,
            side: "enemy" as const,
            slot: f.slot,
            speciesId: f.build.monster.species_id,
            level: f.level,
            monster: f.build.monster,
            skillIds: f.build.skillIds,
            equipment: f.build.equipment,
          },
        ]
      : [],
  );
  const rebuilt = units.length ? await buildFighters(supabase, units) : [];
  return snapshot.map((f) => {
    const old: ArenaSnapshotFighter = { ...f };
    delete old.build;
    return rebuilt.find((r) => r.key === f.key) ?? old;
  });
}

/** 公開されたパーティ（固定した相手）との対戦。ホスト（自分）は今の対戦用パーティ */
export async function buildArenaGhostBattle(supabase: Admin, hostId: string, snapshot: ArenaSnapshotFighter[]): Promise<BattleState> {
  const [host, refreshed] = await Promise.all([
    currentArenaSlots(supabase, hostId).then((s) => arenaFighters(supabase, hostId, s, "ally")),
    refreshArenaSnapshot(supabase, snapshot),
  ]);
  const foes = refreshed.map((f) => ({ ...f, side: "enemy" as const }));
  // 相手（AI）は自動で入れ替える
  return assembleArena(supabase, host, foes, { ally: await manualReplaceOf(supabase, hostId) });
}

export type TurnResult = {
  state: BattleState;
  finished: boolean;
  details: Record<string, unknown>;
};

/** 戦闘の 1 ターンを進める */
export async function submitBattleTurn(
  supabase: Admin,
  userId: string,
  battleId: string,
  commands: Command[],
  random: () => number = Math.random,
): Promise<TurnResult> {
  const battle = one(
    await supabase.from("Battles").select("id, owner_id, status, turn, state, expedition_id").eq("id", battleId).single(),
  );
  if (battle.owner_id !== userId) throw new Error("戦闘が見つかりません");
  if (battle.status !== "active") throw new Error("この戦闘はすでに終わっています");
  const state = battle.state as unknown as BattleState;

  // アイテムの内容は DB の値で上書きする（画面から送られた倍率は信用しない）
  let itemId: number | null = null;
  const safe: Command[] = [];
  for (const c of commands) {
    if (c.type !== "item") {
      safe.push(c);
      continue;
    }
    const item = check(
      await supabase
        .from("Items")
        .select("id, name, usable_in_battle, effect_type, effect_value, effect_mode, effect_target, effect_stat, effect_stages, effect_turns")
        .eq("id", c.itemId)
        .maybeSingle(),
    );
    const effect = item?.usable_in_battle ? battleItemEffect(item) : null;
    if (!item || !effect) throw new Error("このアイテムは戦闘では使えません");
    const owned = check(
      await supabase.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", item.id).maybeSingle(),
    );
    if (!owned || owned.quantity < 1) throw new Error("アイテムを持っていません");
    if (effect.kind === "recruit_boost" && state.boss) throw new Error("ボスには使えません");
    itemId = item.id;
    // 効果と名前は DB の値を使う（画面から送られた値は使わない）
    safe.push({ actor: c.actor, type: "item", itemId: item.id, itemName: item.name, effect, target: c.target });
  }

  const next = runTurn(state, safe, random);

  if (!next.result) {
    check(
      await supabase.rpc("commit_battle_turn", {
        p_battle_id: battleId,
        p_expected_turn: battle.turn,
        p_state: next as never,
        p_item_id: itemId as number,
      }),
    );
    return { state: next, finished: false, details: {} };
  }

  return finishExpeditionBattle(supabase, userId, battle, next, itemId, random);
}

/**
 * 探索の戦闘の終わり（勝ち・負け）: 経験値・仲間になる判定・HP の持ち越し・ボスならクリア。
 * submitBattleTurn と、探索スキップの「戦闘はすべて勝ち」（winExpeditionBattle）で使う
 */
async function finishExpeditionBattle(
  supabase: Admin,
  userId: string,
  battle: { id: string; turn: number; expedition_id: string },
  next: BattleState,
  itemId: number | null,
  random: () => number,
): Promise<TurnResult> {
  const battleId = battle.id;
  const enemies = next.fighters.filter((f) => f.side === "enemy");
  let recruit: { species_id: number; level: number } | null = null;
  let exp: { monster_id: string; amount: number }[] = [];
  if (next.result === "won") {
    const ranks = toRankTable(rows(await supabase.from("Ranks").select("code, exp_rate, recruit_rate")) as RankData[]);
    // 経験値アップのアイテムを使っていれば、その探索の倍率をかける
    const boost = Number(
      one(await supabase.from("Expeditions").select("exp_multiplier").eq("id", battle.expedition_id).single()).exp_multiplier,
    );
    exp = battleExp(next, ranks).map((e) => ({ ...e, amount: Math.floor(e.amount * (boost > 0 ? boost : 1)) }));
    if (!next.boss) {
      const owned = rows(
        await supabase
          .from("Player_Monsters")
          .select("species_id")
          .eq("owner_id", userId)
          .in("species_id", enemies.map((e) => e.speciesId)),
      );
      const r = resolveRecruit(
        enemies.map((e) => ({
          id: e.key,
          speciesId: e.speciesId,
          rank: e.rank,
          level: e.level,
          isBoss: e.isBoss,
          itemMultipliers: next.itemBoosts[e.key] ?? [],
        })),
        new Set(owned.map((m) => m.species_id)),
        { ranks, random },
      );
      if (r.joined) recruit = { species_id: r.joined.speciesId, level: r.joined.level };
    }
  }

  const expRow = one(
    await supabase.from("Expeditions").select("position, area_id").eq("id", battle.expedition_id).single(),
  );
  const position = expRow.position;
  // モンスターハウスに勝ったら特別な宝箱（中身はここで決める）
  let houseChest = next.result === "won" && next.house ? await rollHouseChest(supabase, expRow.area_id, random) : null;
  // 中身のペリーカには、落とし物・宝箱と同じくペリーカの倍率をかける
  if (houseChest && "currency_code" in houseChest && houseChest.currency_code === "perica") {
    const rate = await partyPericaRate(supabase, userId, (await loadExpeditionDish(supabase, battle.expedition_id))?.effects);
    houseChest = { ...houseChest, quantity: Math.max(1, Math.floor(houseChest.quantity * rate)) };
  }
  const details = check(
    await supabase.rpc("commit_battle_turn", {
      p_battle_id: battleId,
      p_expected_turn: battle.turn,
      p_state: next as never,
      p_item_id: itemId as number,
      p_result: next.result ?? undefined,
      p_exp: exp as never,
      p_party_state: partyState(next) as never,
      p_recruit: recruit as never,
      p_event: {
        type: "battle_end",
        position: position + 1,
        boss: next.boss,
        outcome: next.result === "won" ? "win" : "lose",
        recruited: recruit,
        ...(houseChest ? { houseChest: true } : {}),
      } as never,
      p_boss: next.boss,
      // ボスに勝ってクリアしたときのクリア報酬に、パッシブ特技のペリーカの倍率をかける
      p_currency_multiplier:
        next.result === "won" && next.boss
          ? await partyPericaRate(supabase, userId, (await loadExpeditionDish(supabase, battle.expedition_id))?.effects)
          : 1,
    }),
  ) as Record<string, unknown>;

  // 特別な宝箱は、戦闘の終わりを保存できてから持たせる（二重に保存しようとしたときに増えないように）
  if (houseChest) {
    check(
      await supabase.from("Treasure_Chests").insert({
        owner_id: userId,
        expedition_id: battle.expedition_id,
        area_id: expRow.area_id,
        item_id: "item_id" in houseChest ? houseChest.item_id : null,
        currency_code: "currency_code" in houseChest ? houseChest.currency_code : null,
        quantity: houseChest.quantity,
        special: true,
      }),
    );
  }

  // ダメージチャレンジ: 与えたダメージの合計を記録する（ターン切れでも全滅でも）
  let challenge: unknown = null;
  if (next.challenge) {
    const area = one(await supabase.from("Expeditions").select("area_id").eq("id", battle.expedition_id).single()).area_id;
    const party = next.fighters
      .filter((f) => f.side === "ally" && f.monsterId)
      .sort((a, b) => a.slot - b.slot)
      .map((f) => ({ name: f.name, species_id: f.speciesId, level: f.level, image_path: f.imagePath ?? null }));
    challenge = check(
      await supabase.rpc("record_challenge_score", {
        p_owner_id: userId,
        p_area_id: area,
        p_damage: next.challenge.damage,
        p_party: party as never,
      }),
    );
  }

  return { state: next, finished: true, details: { ...details, exp, recruit, challenge, houseChest: !!houseChest } };
}

/** モンスターハウスのごほうびの特別な宝箱の中身（候補がなければ null） */
async function rollHouseChest(supabase: Admin, areaId: number, random: () => number) {
  const loot = rows(
    await supabase.from("Area_Event_Loot").select("kind, item_id, currency_code, weight, min_quantity, max_quantity").eq("area_id", areaId).eq("kind", "special_chest"),
  ) as AreaEventLoot[];
  return rollEventLoot({ eventLoot: loot } as AreaConfig, "special_chest", random);
}

/**
 * 探索スキップ用: 戦闘をパーティに関係なく勝ちにする（敵は全員倒れたことにする。味方の HP・MP はそのまま）。
 * 経験値・仲間になる判定・ボスのクリア報酬は、ふつうに勝ったときと同じ
 */
export async function winExpeditionBattle(
  supabase: Admin,
  userId: string,
  battleId: string,
  random: () => number = Math.random,
): Promise<TurnResult> {
  const battle = one(
    await supabase.from("Battles").select("id, owner_id, status, turn, state, expedition_id").eq("id", battleId).single(),
  );
  if (battle.owner_id !== userId) throw new Error("戦闘が見つかりません");
  if (battle.status !== "active") throw new Error("この戦闘はすでに終わっています");
  const state = battle.state as unknown as BattleState;
  const next: BattleState = {
    ...state,
    result: "won",
    fighters: state.fighters.map((f) => (f.side === "enemy" ? { ...f, hp: 0, fainted: true } : f)),
  };
  return finishExpeditionBattle(supabase, userId, battle, next, null, random);
}

/**
 * 戦闘から逃げる。探索をあきらめることになり、その探索で拾ったアイテム・通貨は失う（経験値もなし）。
 * チュートリアルの探索では逃げられない。
 */
export async function fleeFromBattle(supabase: Admin, userId: string, battleId: string): Promise<TurnResult> {
  const battle = one(
    await supabase.from("Battles").select("id, owner_id, status, turn, state, expedition_id").eq("id", battleId).single(),
  );
  if (battle.owner_id !== userId) throw new Error("戦闘が見つかりません");
  if (battle.status !== "active") throw new Error("この戦闘はすでに終わっています");
  const expedition = one(
    await supabase.from("Expeditions").select("position, area:Areas(is_tutorial)").eq("id", battle.expedition_id).single(),
  );
  if (expedition.area?.is_tutorial) throw new Error("チュートリアルの戦闘からは逃げられません");

  const next = fleeBattle(battle.state as unknown as BattleState);
  const details = check(
    await supabase.rpc("commit_battle_turn", {
      p_battle_id: battleId,
      p_expected_turn: battle.turn,
      p_state: next as never,
      p_result: "fled",
      p_event: {
        type: "battle_end",
        position: expedition.position + 1,
        boss: next.boss,
        outcome: "flee",
        recruited: null,
      } as never,
      p_boss: next.boss,
    }),
  ) as Record<string, unknown>;
  return { state: next, finished: true, details: { ...details, exp: [], recruit: null } };
}
