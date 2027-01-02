// このファイルは npm run edge:build で作られます。直接編集しないでください（元は src/edge/）

// src/edge/game.ts
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

// src/lib/game/passives.ts
function rollCount(spec, random) {
  if (!spec) return 1;
  let n = Math.max(1, spec.min);
  while (n < spec.max && random() * 100 < spec.chance) n++;
  return n;
}
function mergeSpecs(specs) {
  if (specs.length === 0) return null;
  const min = Math.max(...specs.map((x) => x.min));
  return { min, max: Math.max(min, ...specs.map((x) => x.max)), chance: Math.max(...specs.map((x) => x.chance)) };
}
var specOf = (p) => {
  const min = Math.max(1, Number(p.min_count ?? 1));
  return { min, max: Math.max(min, Number(p.max_count ?? min)), chance: num(p.value) };
};
function multiActionOf(passives) {
  return mergeSpecs(passives.filter((p) => p.effect_type === "multi_action").map(specOf));
}
function matchesWithFight(m, skill) {
  return skill.id === 0 ? m.skillId === void 0 && m.elementId === void 0 && m.typeId === void 0 && (m.category === void 0 || m.category === "attack" || m.category === "fight") : modMatches(m, skill);
}
function critBonus(mods, skill) {
  return (mods ?? []).filter((m) => m.kind === "crit" && matchesWithFight(m, skill)).reduce((s, m) => s + m.value, 0);
}
function statusDamageRate(mods, skill, ailments) {
  const pct = (mods ?? []).filter((m) => m.kind === "status" && m.statusId !== void 0 && ailments?.[String(m.statusId)] && matchesWithFight(m, skill)).reduce((s, m) => s + m.value, 0);
  return Math.max(0, (100 + pct) / 100);
}
function accuracyBonus(mods, skill) {
  return (mods ?? []).filter((m) => m.kind === "accuracy" && matchesWithFight(m, skill)).reduce((s, m) => s + m.value, 0);
}
function statusTriggersOf(passives) {
  return passives.filter((p) => (p.effect_type === "attack_status" || p.effect_type === "counter_status") && p.status_effect_id !== null).map((p) => ({
    when: p.effect_type === "attack_status" ? "attack" : "counter",
    statusId: p.status_effect_id,
    chance: Math.min(100, Math.max(0, num(p.value))),
    typeId: p.skill_type_id ?? null
  }));
}
function countersOf(passives) {
  return passives.filter((p) => p.effect_type === "counter").map((p) => ({
    typeId: p.skill_type_id ?? null,
    mode: p.mode === "mirror" || p.mode === "range" ? p.mode : "fixed",
    power: num(p.value),
    min: p.min_count ?? 100,
    max: p.max_count ?? p.min_count ?? 100,
    chance: p.chance == null ? 100 : Math.min(100, Math.max(0, num(p.chance)))
  }));
}
function breaksOf(passives) {
  return passives.flatMap((p) => {
    const stages = Math.max(0, Math.trunc(num(p.value)));
    if (!stages) return [];
    if (p.effect_type === "element_break") return [{ kind: "element", id: p.element_id, stages }];
    if (p.effect_type === "status_break") return [{ kind: "status", id: p.status_effect_id, stages }];
    if (p.effect_type === "type_break") return [{ kind: "type", id: p.skill_type_id ?? null, stages }];
    return [];
  });
}
function endureStatusOf(passives) {
  return passives.find((p) => p.effect_type === "endure" && p.status_effect_id !== null)?.status_effect_id ?? null;
}
function damageTakenRateOf(passives) {
  const values = passives.filter((p) => p.effect_type === "damage_taken" && p.element_id == null && p.skill_type_id == null).map((p) => Math.min(100, num(p.value)));
  if (values.length === 0) return 1;
  return Math.round(values.reduce((r, v) => r * (1 - v / 100), 1) * 1e4) / 1e4;
}
function damageTakenByOf(passives) {
  return passives.filter((p) => p.effect_type === "damage_taken" && (p.element_id != null || p.skill_type_id != null)).map((p) => ({ elementId: p.element_id ?? null, typeId: p.skill_type_id ?? null, rate: Math.max(0, 1 - Math.min(100, num(p.value)) / 100) })).filter((x) => x.rate !== 1);
}
function actionSpeedOf(passives) {
  return passives.filter((p) => p.effect_type === "action_speed").reduce((sum, p) => sum + num(p.value), 0);
}
function evasionOf(passives) {
  const values = passives.filter((p) => p.effect_type === "evasion").map((p) => Math.min(100, num(p.value)));
  if (values.length === 0) return 0;
  const hitRate = values.reduce((r, v) => r * (1 - v / 100), 1);
  return Math.round((1 - hitRate) * 1e4) / 100;
}
function hitSpecOf(mods, skill) {
  const list = (mods ?? []).filter(
    (m) => m.kind === "hits" && matchesWithFight(m, skill)
  );
  return mergeSpecs(list.map((m) => ({ min: m.min ?? 1, max: m.max ?? m.min ?? 1, chance: m.value })));
}
var num = (v) => Number(v ?? 0);
var STATS = ["hp", "mp", "atk", "def", "int", "spd"];
function applyPassiveStats(stats, passives) {
  const result = { ...stats };
  for (const stat of STATS) {
    const rows2 = passives.filter((p) => p.effect_type === "stat" && p.stat === stat);
    if (rows2.length === 0) continue;
    const percents = rows2.filter((p) => p.mode === "percent").map((p) => num(p.value));
    const up = 1 + percents.filter((v) => v > 0).reduce((s, v) => s + v, 0) / 100;
    const down = percents.filter((v) => v < 0).reduce((r, v) => r * Math.max(0, 1 + v / 100), 1);
    const fixed = rows2.filter((p) => p.mode !== "percent").reduce((s, p) => s + num(p.value), 0);
    result[stat] = Math.max(stat === "hp" ? 1 : 0, Math.floor(stats[stat] * up * down + fixed + 1e-9));
  }
  return result;
}
var STRENGTH = ["weak", "normal", "resist", "adapt", "immune", "absorb", "reflect"];
var STEP_OF = {
  element_resist: "element_resist_step",
  status_resist: "status_resist_step",
  type_resist: "type_resist_step"
};
var idOf = (p, kind) => kind === "element_resist" ? p.element_id : kind === "type_resist" ? p.skill_type_id ?? null : p.status_effect_id;
function applyResistOverrides(base, passives, kind, allIds = []) {
  const overrides = {};
  for (const p of passives) {
    if (p.effect_type !== kind || !p.level) continue;
    const target = idOf(p, kind);
    const level = p.level;
    for (const x of target != null ? [target] : allIds) {
      const id = String(x);
      const cur = overrides[id];
      if (!cur || STRENGTH.indexOf(level) > STRENGTH.indexOf(cur)) overrides[id] = level;
    }
  }
  return { ...base, ...overrides };
}
var LADDER = ["weak", "normal", "resist", "adapt", "immune"];
function resolvePassiveResist(base, passives, kind, allIds = []) {
  const set = applyResistOverrides(base, passives, kind, allIds);
  const total = /* @__PURE__ */ new Map();
  for (const p of passives) {
    if (p.effect_type !== STEP_OF[kind] || num(p.value) === 0) continue;
    const id = idOf(p, kind);
    const ids = id !== null ? [id] : allIds;
    for (const x of ids) total.set(String(x), (total.get(String(x)) ?? 0) + Math.trunc(num(p.value)));
  }
  const result = {};
  for (const [id, level] of Object.entries(set)) result[id] = { level, over: 0 };
  for (const [id, n] of total) result[id] = stepResistDetail(set[id] ?? "normal", n);
  return result;
}
function stepResistDetail(level, n) {
  const top = level === "reflect" || level === "absorb" ? level : null;
  const max = LADDER.length - 1;
  const i = (top ? max + 1 : LADDER.indexOf(level)) + n;
  if (top && i > max) return { level: top, over: i - (max + 1) };
  if (i >= max) return { level: "immune", over: i - max };
  return { level: LADDER[Math.max(0, i)], over: 0 };
}
function stepResist(level, n) {
  return stepResistDetail(level, n).level;
}
function skillModsOf(passives) {
  const kinds = {
    skill_mp: "mp",
    skill_power: "power",
    skill_chance: "chance",
    multi_hit: "hits",
    crit_rate: "crit",
    accuracy: "accuracy",
    status_damage: "status"
  };
  return passives.filter((p) => p.effect_type in kinds).map((p) => ({
    kind: kinds[p.effect_type],
    mode: p.mode === "fixed" ? "fixed" : "percent",
    value: num(p.value),
    ...p.target_skill_id !== null ? { skillId: p.target_skill_id } : {},
    ...p.target_element_id !== null ? { elementId: p.target_element_id } : {},
    ...p.target_category !== null ? { category: p.target_category } : {},
    ...p.skill_type_id != null ? { typeId: p.skill_type_id } : {},
    ...p.effect_type === "multi_hit" ? { min: specOf(p).min, max: specOf(p).max } : {},
    ...p.effect_type === "status_damage" && p.status_effect_id !== null ? { statusId: p.status_effect_id } : {}
  }));
}
function modMatches(mod, skill) {
  if (mod.category === "fight") return skill.id === 0;
  if (skill.id === 0) return false;
  if (mod.skillId !== void 0) return mod.skillId === skill.id;
  if (mod.elementId !== void 0) return mod.elementId === skill.element_id;
  if (mod.typeId !== void 0) return mod.typeId === (skill.typeId ?? null);
  if (mod.category !== void 0) return mod.category === skill.category;
  return true;
}
function modifiedMpCost(mods, skill) {
  const list = (mods ?? []).filter((m) => m.kind === "mp" && modMatches(m, skill));
  if (list.length === 0) return skill.mp_cost;
  const pct = list.filter((m) => m.mode === "percent").reduce((s, m) => s + m.value, 0);
  const fixed = list.filter((m) => m.mode === "fixed").reduce((s, m) => s + m.value, 0);
  return Math.max(0, Math.floor(skill.mp_cost * Math.max(0, 100 - pct) / 100 - fixed));
}
function modifiedPower(mods, skill) {
  const pct = (mods ?? []).filter((m) => m.kind === "power" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
  return Math.max(0, skill.power * (100 + pct) / 100);
}
function powerRate(mods, skill) {
  const pct = (mods ?? []).filter((m) => m.kind === "power" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
  return Math.max(0, (100 + pct) / 100);
}
function chanceBonus(mods, skill) {
  return (mods ?? []).filter((m) => m.kind === "chance" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
}
function expRateOf(passives) {
  return Math.max(0, 1 + passives.filter((p) => p.effect_type === "exp_rate").reduce((s, p) => s + num(p.value), 0) / 100);
}
function pericaRateOf(passives) {
  return Math.max(0, 1 + passives.filter((p) => p.effect_type === "perica_rate").reduce((s, p) => s + num(p.value), 0) / 100);
}
function dropRateOf(passives) {
  return passives.filter((p) => p.effect_type === "drop_rate").reduce((r, p) => r * Math.max(0, 1 + num(p.value) / 100), 1);
}
function recruitRateOf(passives) {
  return passives.filter((p) => p.effect_type === "recruit_rate").reduce((r, p) => r * Math.max(0, 1 + num(p.value) / 100), 1);
}
async function loadUnitSkills(supabase, units) {
  const monsterIds = [...new Set(units.flatMap((u) => u.monsterId ? [u.monsterId] : []))];
  const speciesIds = [...new Set(units.map((u) => u.speciesId))];
  const [own, species] = await Promise.all([
    monsterIds.length ? supabase.from("Monster_Skills").select("monster_id, slot, skill_id").in("monster_id", monsterIds).order("slot") : Promise.resolve({ data: [], error: null }),
    speciesIds.length ? supabase.from("Species_Skills").select("species_id, slot, skill_id").in("species_id", speciesIds).order("slot") : Promise.resolve({ data: [], error: null })
  ]);
  if (own.error) throw new Error(own.error.message);
  if (species.error) throw new Error(species.error.message);
  const idsOf = (u) => {
    if (u.skillIds?.length) return u.skillIds;
    const mine = (own.data ?? []).filter((r) => u.monsterId && r.monster_id === u.monsterId).map((r) => r.skill_id);
    return mine.length ? mine : (species.data ?? []).filter((r) => r.species_id === u.speciesId).map((r) => r.skill_id);
  };
  const allIds = [...new Set(units.flatMap(idsOf))];
  const fixedEquipmentIds = [...new Set(units.flatMap((u) => (u.equipment ?? []).map((e) => e.equipmentId)))];
  const [skills, passives, equipped, fixedEquipments] = await Promise.all([
    allIds.length ? supabase.from("Skills").select("id, category").in("id", allIds) : Promise.resolve({ data: [], error: null }),
    allIds.length ? supabase.from("Skill_Passives").select("skill_id, effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, dice_face, slot_symbol_id").in("skill_id", allIds).order("sort_order") : Promise.resolve({ data: [], error: null }),
    // 身に着けている装備の効果（パッシブ特技の効果と同じように扱う）
    monsterIds.length ? supabase.from("Player_Equipments").select(
      "monster_id, plus, equipment:Equipments(growth_per_level, effects:Equipment_Effects(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, sort_order))"
    ).in("monster_id", monsterIds) : Promise.resolve({ data: [], error: null }),
    // 決めた装備（効果は今の定義で読む）
    fixedEquipmentIds.length ? supabase.from("Equipments").select(
      "id, growth_per_level, effects:Equipment_Effects(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, sort_order)"
    ).in("id", fixedEquipmentIds) : Promise.resolve({ data: [], error: null })
  ]);
  if (fixedEquipments.error) throw new Error(fixedEquipments.error.message);
  if (skills.error) throw new Error(skills.error.message);
  if (passives.error) throw new Error(passives.error.message);
  if (equipped.error) throw new Error(equipped.error.message);
  const equipmentOf = (monsterId) => (equipped.data ?? []).filter((e) => monsterId && e.monster_id === monsterId && e.equipment).flatMap(
    (e) => [...e.equipment.effects ?? []].sort((a, b) => a.sort_order - b.sort_order).map((x) => scaleEquipmentEffect({ ...x, skill_id: 0 }, e.plus, Number(e.equipment.growth_per_level)))
  );
  const fixedEquipmentOf = (list) => list.flatMap((x) => {
    const eq = (fixedEquipments.data ?? []).find((e) => e.id === x.equipmentId);
    if (!eq) return [];
    return [...eq.effects ?? []].sort((a, b) => a.sort_order - b.sort_order).map((e) => scaleEquipmentEffect({ ...e, skill_id: 0 }, x.plus, Number(eq.growth_per_level)));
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
            ...(passives.data ?? []).filter((p) => passive.includes(p.skill_id)),
            ...u.equipment ? fixedEquipmentOf(u.equipment) : equipmentOf(u.monsterId)
          ]
        }
      ];
    })
  );
}
var SCALABLE = /* @__PURE__ */ new Set(["stat", "skill_mp", "skill_power", "skill_chance", "exp_rate", "perica_rate", "recruit_rate", "drop_rate", "evasion", "crit_rate", "accuracy", "damage_taken", "status_damage", "attack_status", "counter_status", "action_speed"]);
function scaleEquipmentEffect(row, plus, growth) {
  if (!plus || !SCALABLE.has(row.effect_type) || row.value === null || num(row.value) < 0) return row;
  const value = num(row.value) * (1 + plus * growth / 100);
  return { ...row, value: Math.round(value * 100) / 100 };
}
async function partyPericaRate(supabase, userId, extra = []) {
  const { data: party, error } = await supabase.from("Player_Monsters").select("id, species_id, party_slot").eq("owner_id", userId).not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  if (!party?.length) return pericaRateOf(extra);
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id }))
  );
  return pericaRateOf([...[...units.values()].flatMap((u) => u.passives), ...extra]);
}
async function partyDropRate(supabase, userId, extra = []) {
  const { data: party, error } = await supabase.from("Player_Monsters").select("id, species_id, party_slot").eq("owner_id", userId).not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  if (!party?.length) return dropRateOf(extra);
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id }))
  );
  return dropRateOf([...[...units.values()].flatMap((u) => u.passives), ...extra]);
}
function gambleModsOf(passives) {
  const of = (t) => passives.filter((p) => p.effect_type === t);
  const dice = of("dice_weight").flatMap((p) => p.dice_face ? [{ skillId: p.target_skill_id, face: p.dice_face, percent: num(p.value) }] : []);
  const symbols = of("slot_symbol").flatMap((p) => p.slot_symbol_id ? [{ skillId: p.target_skill_id, symbolId: p.slot_symbol_id, count: Math.trunc(num(p.value)) }] : []);
  const speed = of("slot_speed").map((p) => ({ skillId: p.target_skill_id, percent: num(p.value) }));
  if (!dice.length && !symbols.length && !speed.length) return void 0;
  return { ...dice.length ? { dice } : {}, ...symbols.length ? { symbols } : {}, ...speed.length ? { speed } : {} };
}

// src/lib/game/resistance.ts
var DEFAULT_RESISTANCE_TABLE = {
  weak: { code: "weak", name: "弱点", multiplier: 2, effect: "damage" },
  normal: { code: "normal", name: "普通", multiplier: 1, effect: "damage" },
  resist: { code: "resist", name: "耐性", multiplier: 0.6, effect: "damage" },
  adapt: { code: "adapt", name: "適応", multiplier: 0.2, effect: "damage" },
  immune: { code: "immune", name: "無効", multiplier: 0, effect: "damage" },
  absorb: { code: "absorb", name: "吸収", multiplier: 1, effect: "absorb" },
  reflect: { code: "reflect", name: "反射", multiplier: 1, effect: "reflect" }
};
function toResistanceTable(rows2) {
  const table = { ...DEFAULT_RESISTANCE_TABLE };
  for (const row of rows2) {
    table[row.code] = { ...row, multiplier: Number(row.multiplier) };
  }
  return table;
}
function lowerOneStep(code) {
  switch (code) {
    case "reflect":
    case "absorb":
      return "immune";
    case "immune":
      return "adapt";
    case "adapt":
      return "resist";
    case "resist":
      return "normal";
    case "normal":
    case "weak":
      return "weak";
  }
}
function speciesElementResist(species, matchups, overrides) {
  const r = {};
  for (const m of matchups) {
    if (species.element_id !== null && m.defense_element_id === species.element_id) {
      r[String(m.attack_element_id)] = m.level;
    }
  }
  for (const o of overrides) {
    if (o.species_id === species.id) r[String(o.element_id)] = o.level;
  }
  return r;
}

// src/lib/game/hit.ts
function round(kind, value) {
  return kind === "damage" ? Math.floor(value) : value;
}
function settle(input, monsterId, level, amount) {
  const def = input.table[level];
  const value = round(input.kind, amount * def.multiplier);
  if (def.effect === "absorb") {
    if (input.kind === "status") {
      throw new Error("状態異常に「吸収」は設定できません");
    }
    return { type: "absorb", monsterId, amount: value };
  }
  return { type: "hit", monsterId, amount: value };
}
function resolveHit(input) {
  const { table, target, attacker } = input;
  const random = input.random ?? Math.random;
  const steps = [];
  steps.push({ stage: "direct", monsterId: target.id, level: target.level });
  if (table[target.level].effect !== "reflect") {
    return {
      steps,
      outcome: settle(input, target.id, target.level, input.baseAmount)
    };
  }
  const reflected = input.baseAmount * table[target.level].multiplier;
  steps.push({
    stage: "reflected",
    monsterId: attacker.id,
    level: attacker.level
  });
  if (table[attacker.level].effect !== "reflect") {
    return { steps, outcome: settle(input, attacker.id, attacker.level, reflected) };
  }
  const bounced = reflected * table[attacker.level].multiplier;
  const candidates = input.attackerAllies.filter((m) => m.id !== attacker.id).filter((m) => m.level !== "reflect" && m.level !== "absorb").map((m) => ({ id: m.id, level: lowerOneStep(m.level) }));
  if (candidates.length === 0) {
    return { steps, outcome: { type: "dissipated" } };
  }
  const worst = Math.max(...candidates.map((c) => table[c.level].multiplier));
  const pool = candidates.filter((c) => table[c.level].multiplier === worst);
  const chosen = pool[Math.floor(random() * pool.length)];
  steps.push({ stage: "tobacchiri", monsterId: chosen.id, level: chosen.level });
  return { steps, outcome: settle(input, chosen.id, chosen.level, bounced) };
}

// src/lib/game/ranks.ts
var RANKS = ["SS", "S", "A", "B", "C", "D", "E"];
var DEFAULT_RANK_TABLE = {
  SS: { code: "SS", exp_rate: 2, recruit_rate: 1e-3, growth_rate: 1 },
  S: { code: "S", exp_rate: 1.8, recruit_rate: 5e-3, growth_rate: 1 },
  A: { code: "A", exp_rate: 1.6, recruit_rate: 0.01, growth_rate: 1 },
  B: { code: "B", exp_rate: 1.4, recruit_rate: 0.02, growth_rate: 1 },
  C: { code: "C", exp_rate: 1.2, recruit_rate: 0.05, growth_rate: 1 },
  D: { code: "D", exp_rate: 1, recruit_rate: 0.1, growth_rate: 1 },
  E: { code: "E", exp_rate: 0.8, recruit_rate: 0.2, growth_rate: 1 }
};
function toRankTable(rows2) {
  const table = { ...DEFAULT_RANK_TABLE };
  for (const row of rows2) {
    table[row.code] = {
      ...row,
      exp_rate: Number(row.exp_rate),
      recruit_rate: Number(row.recruit_rate),
      growth_rate: row.growth_rate === void 0 || row.growth_rate === null ? table[row.code]?.growth_rate : Number(row.growth_rate)
    };
  }
  return table;
}
function growthRateOf(rank, table = DEFAULT_RANK_TABLE) {
  if (rank === null || !(rank in table)) return 1;
  return Number(table[rank].growth_rate ?? 1);
}
function getRank(rank, table = DEFAULT_RANK_TABLE) {
  if (rank === null || !(rank in table)) {
    throw new Error(`ランクが未設定または不正です: ${rank}`);
  }
  return table[rank];
}

// src/lib/game/formation.ts
var sizeOf = (m) => Math.max(1, m.size);
var groupOf = (groups, slot) => slot === null ? void 0 : groups.find((g) => slot >= g.start && slot < g.start + g.cells);
function freeStart(used, g, size, from = 0) {
  const order = [...Array(g.cells).keys()].filter((i) => i >= from).concat([...Array(g.cells).keys()].filter((i) => i < from));
  for (const i of order) {
    if (i + size > g.cells) continue;
    if ([...Array(size).keys()].every((d) => !used.has(i + d))) return i;
  }
  return null;
}
function normalizeLayout(members, groups) {
  const out = members.map((m) => ({ ...m }));
  for (const g of groups) {
    const list = out.filter((m) => groupOf([g], m.slot) === g).sort((a, b) => a.slot - b.slot);
    const used = /* @__PURE__ */ new Set();
    for (const m of list) {
      const want = Math.min(m.slot - g.start, g.cells - sizeOf(m));
      const at = freeStart(used, g, sizeOf(m), Math.max(0, want));
      if (at === null) {
        m.slot = null;
        continue;
      }
      m.slot = g.start + at;
      for (let i = 0; i < sizeOf(m); i++) used.add(at + i);
    }
  }
  for (const m of out) if (m.slot !== null && !groupOf(groups, m.slot)) m.slot = null;
  return out;
}

// src/lib/game/fishing.ts
var FISH_LEVELS = {
  1: { hookMs: 1e3, fight: null, skipRate: 95 },
  2: { hookMs: 800, fight: null, skipRate: 85 },
  3: { hookMs: 650, fight: { durationMs: 8e3, stamina: 3, thrashMinMs: 1600, thrashMaxMs: 2600, thrashPower: 22 }, skipRate: 65 },
  4: { hookMs: 550, fight: { durationMs: 1e4, stamina: 4, thrashMinMs: 1300, thrashMaxMs: 2200, thrashPower: 26 }, skipRate: 45 },
  5: { hookMs: 450, fight: { durationMs: 12e3, stamina: 4.3, thrashMinMs: 1100, thrashMaxMs: 1900, thrashPower: 30 }, skipRate: 25 }
};
var toDifficulty = (n) => {
  const v = Math.round(Number(n));
  return v >= 1 && v <= 5 ? v : 1;
};
var FISH_WAIT_MIN = 2e3;
var FISH_WAIT_MAX = 6e3;
var FIGHT_TICK = 50;
var TENSION_START = 30;
var TENSION_MAX = 100;
var TENSION_UP = 32;
var TENSION_DOWN = 55;
var STAMINA_REGEN = 0.15;
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function thrashTimes(spec, seed) {
  const random = seededRandom(seed);
  const times = [];
  let t = 0;
  for (; ; ) {
    t += spec.thrashMinMs + Math.floor(random() * (spec.thrashMaxMs - spec.thrashMinMs));
    if (t >= spec.durationMs) return times;
    times.push(Math.round(t / FIGHT_TICK) * FIGHT_TICK);
  }
}
function startFight(spec) {
  return { tick: 0, tension: TENSION_START, stamina: spec.stamina, thrashed: false, result: "ongoing" };
}
function stepFight(spec, thrashes, s, holding) {
  if (s.result !== "ongoing") return s;
  const dt = FIGHT_TICK / 1e3;
  const tick = s.tick + 1;
  const now = tick * FIGHT_TICK;
  let tension = s.tension + (holding ? TENSION_UP : -TENSION_DOWN) * dt;
  let stamina = holding ? s.stamina - dt : Math.min(spec.stamina, s.stamina + STAMINA_REGEN * dt);
  const thrashed = thrashes.includes(now);
  if (thrashed) tension += spec.thrashPower * (holding ? 1.5 : 1);
  tension = Math.max(0, tension);
  tension = Math.round(tension * 1e3) / 1e3;
  stamina = Math.round(stamina * 1e3) / 1e3;
  let result = "ongoing";
  if (tension >= TENSION_MAX) result = "snapped";
  else if (stamina <= 0) result = "caught";
  else if (now >= spec.durationMs) result = "escaped";
  return { tick, tension: Math.min(TENSION_MAX, tension), stamina: Math.max(0, stamina), thrashed, result };
}
function holdingAt(inputs, tick) {
  const start = tick * FIGHT_TICK;
  let down = false;
  for (const i of inputs) {
    if (i.t > start) break;
    down = i.down;
  }
  return down;
}
function simulateFight(spec, seed, inputs) {
  const sorted = [...inputs].filter((i) => Number.isFinite(i.t) && i.t >= 0).sort((a, b) => a.t - b.t);
  const thrashes = thrashTimes(spec, seed);
  let s = startFight(spec);
  while (s.result === "ongoing") s = stepFight(spec, thrashes, s, holdingAt(sorted, s.tick));
  return s;
}

// src/lib/game/gamble.ts
function diceFaceSkill(face, diceTable) {
  if (!face) return null;
  if (face.locked) return face.skillId;
  return diceTable?.[String(face.face)] ?? face.skillId;
}
var faceBoost = (f) => ({ power: f?.powerRate ?? 100, chance: f?.chanceRate ?? 100 });
var symbolBoost = (spec, sym) => ({
  power: spec.powerRate * (sym?.powerRate ?? 100) / 100,
  chance: spec.chanceRate * (sym?.chanceRate ?? 100) / 100
});
var forSkill = (list, skillId) => (list ?? []).filter((m) => m.skillId === null || m.skillId === skillId);
function diceWeights(skillId, faces, mods) {
  const ms = forSkill(mods?.dice, skillId);
  return faces.map((f) => {
    const pct = ms.filter((m) => m.face === f.face).reduce((s, m) => s + m.percent, 0);
    return { face: f.face, weight: Math.max(0, f.weight * (1 + pct / 100)) };
  });
}
function rollDice(skillId, faces, mods, random) {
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
function symbolCounts(skillId, symbols, mods) {
  const ms = forSkill(mods?.symbols, skillId);
  return symbols.map((s) => ({ id: s.id, count: Math.max(0, s.count + ms.filter((m) => m.symbolId === s.id).reduce((n, m) => n + m.count, 0)) }));
}
function slotSpeed(skillId, speed, mods) {
  const pct = forSkill(mods?.speed, skillId).reduce((s, m) => s + m.percent, 0);
  return Math.max(0.5, speed * (1 + pct / 100));
}
function hashSeed(...parts) {
  let h = 2166136261 >>> 0;
  for (const ch of parts.join("|")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
function reelStrip(seed, skillId, reel, counts) {
  const strip = counts.flatMap((c) => Array.from({ length: c.count }, () => c.id));
  const random = seededRandom(hashSeed(seed, skillId, reel));
  for (let i = strip.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [strip[i], strip[j]] = [strip[j], strip[i]];
  }
  return strip;
}
function reelOffset(seed, turn, actor, reel, length) {
  if (length <= 0) return 0;
  return seededRandom(hashSeed(seed, turn, actor, reel, "offset"))() * length;
}
function reelPosition(offset, speed, t, length) {
  if (length <= 0) return 0;
  const p = (offset + Math.max(0, t) * speed / 1e3) % length;
  return p < 0 ? p + length : p;
}
function validStops(stops, reels) {
  if (!Array.isArray(stops) || stops.length !== reels) return false;
  let prev = 0;
  for (const t of stops) {
    if (typeof t !== "number" || !Number.isFinite(t) || t < prev || t > 6e4) return false;
    prev = t;
  }
  return true;
}
function spinSlot(spec, skillId, ctx, stops, random) {
  const counts = symbolCounts(skillId, spec.symbols, ctx.mods);
  const speed = slotSpeed(skillId, spec.speed, ctx.mods);
  const useStops = validStops(stops, spec.reels);
  return Array.from({ length: spec.reels }, (_, reel) => {
    const strip = reelStrip(ctx.seed, skillId, reel, counts);
    if (strip.length === 0) return -1;
    const i = useStops ? Math.floor(reelPosition(reelOffset(ctx.seed, ctx.turn, ctx.actor, reel, strip.length), speed, stops[reel], strip.length)) : Math.floor(random() * strip.length);
    return strip[Math.min(strip.length - 1, i)];
  });
}
function matchedSymbol(result) {
  return result.length > 0 && result[0] >= 0 && result.every((x) => x === result[0]) ? result[0] : null;
}
function pickMiss(miss, random) {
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
function gambleOutcomes(skillId, spec, mods, diceTable) {
  if (spec.kind === "dice") {
    const ws = diceWeights(skillId, spec.faces, mods);
    const total2 = ws.reduce((s, w) => s + w.weight, 0);
    return spec.faces.map((f, i) => ({
      skillId: diceFaceSkill(f, diceTable),
      p: total2 > 0 ? ws[i].weight / total2 : 1 / spec.faces.length,
      boost: faceBoost(f)
    }));
  }
  const counts = symbolCounts(skillId, spec.symbols, mods);
  const len = counts.reduce((s, c) => s + c.count, 0);
  if (len === 0) return [];
  const hits = spec.symbols.map((s, i) => ({
    skillId: s.skillId,
    p: Math.pow(counts[i].count / len, spec.reels),
    boost: symbolBoost(spec, s)
  }));
  const missP = Math.max(0, 1 - hits.reduce((s, h) => s + h.p, 0));
  const total = spec.miss.reduce((s, m) => s + Math.max(0, m.weight), 0);
  const misses = spec.miss.map((m) => ({
    skillId: m.skillId,
    p: missP * (total > 0 ? Math.max(0, m.weight) / total : 1 / spec.miss.length)
  }));
  return [...hits, ...misses];
}

// src/lib/game/battle.ts
var BATTLE = {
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
  fieldCapacity: 4
};
var DOWN_STATS = ["atk", "def", "int", "spd"];
function itemTargetSide(e) {
  if (e.kind === "recruit_boost") return "enemy";
  return e.target === "all" ? "none" : "ally";
}
function statCurveValue(curve, value) {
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
    return c.min + (c.max - c.min) * (value - c.from) / (c.to - c.from);
  }
  return result;
}
function statusBonusRate(skill, target) {
  return (skill.statusBonus ?? []).reduce((r, b) => target.ailments?.[String(b.statusId)] ? r * Math.max(0, b.percent) / 100 : r, 1);
}
function statusRateOf(actor, target, skill) {
  return statusBonusRate(skill, target) * statusDamageRate(actor.skillMods, skill, target.ailments);
}
var hasCurve = (skill) => (skill.statCurve?.length ?? 0) > 0;
function breakOf(actor, f, kind, id) {
  if (!actor?.breaks?.length || actor.key === f.key || id === null || id === void 0) return 0;
  return actor.breaks.filter((b) => b.kind === kind && (b.id === null || String(b.id) === String(id))).reduce((n, b) => n + b.stages, 0);
}
function typeFactor(s, target, skill, actor) {
  if (skill.typeId === null || skill.typeId === void 0) return 1;
  const t = String(skill.typeId);
  const level = shiftResist(target.typeResist?.[t] ?? "normal", resistShiftOf(s, target) - breakOf(actor, target, "type", skill.typeId), target.resistOver?.type?.[t]);
  const r = s.resistance[level];
  return r && r.effect === "damage" ? r.multiplier : 1;
}
function typeLevelOf(s, target, skill, actor) {
  if (skill.typeId === null || skill.typeId === void 0) return null;
  const t = String(skill.typeId);
  return shiftResist(target.typeResist?.[t] ?? "normal", resistShiftOf(s, target) - breakOf(actor, target, "type", skill.typeId), target.resistOver?.type?.[t]);
}
var typeOverrides = (level) => level === "absorb" || level === "reflect";
function ailmentsOf(s, f, kind) {
  return Object.entries(f.ailments ?? {}).flatMap(([id, a]) => {
    const def = s.statusEffects[id];
    return def && def.effect_type === kind ? [{ id, def, a }] : [];
  });
}
var hasAilment = (s, f, kind) => ailmentsOf(s, f, kind).length > 0;
function resistDownOf(s, f) {
  return Math.min(BATTLE.maxDownStages, ailmentsOf(s, f, "resist_down").reduce((n, x) => n + (x.a.stages ?? 0), 0));
}
function resistUpOf(s, f) {
  return Math.min(BATTLE.maxDownStages, ailmentsOf(s, f, "resist_up").reduce((n, x) => n + (x.a.stages ?? 0), 0));
}
var resistShiftOf = (s, f) => resistUpOf(s, f) - resistDownOf(s, f);
function typeSealOf(s, f, skill) {
  if (skill.typeId == null) return void 0;
  const field = barrierEffects(s, "type_seal").find((e) => e.typeId === skill.typeId);
  if (field) return { def: { name: field.name }, field: true };
  return ailmentsOf(s, f, "type_seal").find((x) => x.def.skillTypeId === skill.typeId);
}
function damageTakenOf(s, f, skill) {
  let rate = f.damageTaken ?? 1;
  for (const d of f.damageTakenBy ?? []) {
    if (matchesAttack(skill, d.elementId, d.typeId)) rate *= d.rate;
  }
  return ailmentsOf(s, f, "damage_taken").filter((x) => matchesAttack(skill, x.def.elementId ?? null, x.def.skillTypeId ?? null)).reduce((r, x) => r * Math.max(0, 1 + (x.def.value ?? 0) / 100), rate);
}
function matchesAttack(skill, elementId, typeId) {
  if (elementId == null && typeId == null) return true;
  if (!skill) return false;
  if (elementId != null && skill.element_id !== elementId) return false;
  if (typeId != null && (skill.typeId ?? null) !== typeId) return false;
  return true;
}
function shieldRateOf(s, f) {
  const sh = f.pattern?.shield;
  if (!sh || sh.percent <= 0 || coresAlive(s, f).length === 0) return 1;
  return Math.max(0, 1 - sh.percent / 100);
}
function coresAlive(s, f) {
  const keys = f.pattern?.shield?.keys ?? [];
  return s.fighters.filter((x) => keys.includes(x.key) && !x.fainted);
}
var shiftResist = (level, n, over = 0) => {
  const m = n < 0 ? Math.min(0, n + Math.max(0, over)) : n;
  return m !== 0 ? stepResist(level, m) : level;
};
function critRateOf(actor, skill, s) {
  const field = s ? barrierEffects(s, "crit").reduce((n, e) => n + (e.value ?? 0), 0) : 0;
  return Math.min(100, Math.max(0, (skill.critRate ?? BATTLE.critRate * 100) + critBonus(actor.skillMods, skill) + field));
}
function hitRateOf(actor, target, skill, s) {
  const evade = skill.category === "attack" && actor.side !== target.side ? target.evasion ?? 0 : 0;
  const field = s ? barrierEffects(s, "accuracy").reduce((n, e) => n + (e.value ?? 0), 0) : 0;
  return Math.min(100, Math.max(0, skill.accuracy + accuracyBonus(actor.skillMods, skill) + field - evade));
}
function hitSpecsFor(actor, skill) {
  const passive = skill.hitsOnly ? null : hitSpecOf(actor.skillMods, skill);
  return [skill.hits, passive].filter((x) => !!x);
}
var TACTICS = {
  balanced: "なんかがんばれ",
  aggressive: "ガンガンいこうぜ",
  careful: "いのちだいじに",
  support: "サポートまかせた",
  weaken: "せんりょくけずれ",
  no_skills: "とくぎつかうな",
  no_mp: "MPつかうな"
};
var CAREFUL_HP_RATE = 0.8;
var AUTO_FAVOR_RATE = 2;
var damageRateOf = (s) => s.damageRate !== void 0 && s.damageRate > 0 ? s.damageRate : 1;
var barrierEffects = (s, kind) => (s.barrier?.effects ?? []).filter((e) => e.kind === kind);
var healReversed = (s) => barrierEffects(s, "reverse_heal").length > 0;
var healAtFoes = (s, skill) => healReversed(s) && skill.category === "heal" && !skill.revive && (skill.target === "ally" || skill.target === "all_allies");
var speedReversed = (s) => barrierEffects(s, "reverse_speed").length > 0;
function maxDamageOf(s) {
  const caps = barrierEffects(s, "damage_cap").map((e) => Math.max(1, Math.floor(e.value ?? BATTLE.maxDamagePerHit)));
  return caps.length ? Math.max(...caps) : BATTLE.maxDamagePerHit;
}
var isChallengeTarget = (s, f) => !!s.challenge && f.side === "enemy";
function speak(s, l, log) {
  l.done = true;
  const f = get(s, l.key);
  log.push(`${f?.name ?? "？"}「${l.text}」`);
  log.fx({ kind: "line", target: l.key, text: l.text });
}
var Recorder = class {
  constructor() {
    this.lines = [];
    this.groups = [];
  }
  push(...messages) {
    return this.lines.push(...messages);
  }
  begin(actor, label) {
    this.groups.push({ actor, label, effects: [] });
  }
  fx(effect) {
    if (this.groups.length === 0) this.begin(null, null);
    this.groups[this.groups.length - 1].effects.push(effect);
  }
};
var FIGHT = {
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
  effects: []
};
var noDowns = () => ({ atk: 0, def: 0, int: 0, spd: 0 });
function createBattle(input) {
  const make = (f) => {
    const hp = Math.min(f.hp ?? f.stats.hp, f.stats.hp);
    return {
      ...f,
      hp,
      mp: Math.min(f.mp ?? f.stats.mp, f.stats.mp),
      fainted: hp <= 0,
      onField: false,
      defending: false,
      downs: noDowns()
    };
  };
  const state = {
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
    ...input.pvp ? { pvp: true } : {},
    ...input.manualReplace?.ally || input.manualReplace?.enemy ? { manualReplace: input.manualReplace } : {},
    ...input.damageRate !== void 0 && input.damageRate !== 1 ? { damageRate: input.damageRate } : {},
    ...input.challengeTurns && input.challengeTurns > 0 ? { challenge: { turns: Math.floor(input.challengeTurns), damage: 0 } } : {}
  };
  const sides = input.pvp ? ["ally", "enemy"] : ["ally"];
  for (const f of state.fighters) if (!sides.includes(f.side)) f.onField = !f.fainted;
  for (const side of sides) {
    let load = 0;
    for (const f of state.fighters.filter((x) => x.side === side).sort((a, b) => a.slot - b.slot)) {
      f.onField = !f.fainted && f.slot <= BATTLE.fieldSize && load + sizeOfFighter(f) <= BATTLE.fieldCapacity;
      if (f.onField) load += sizeOfFighter(f);
    }
    const capacity = Math.min(
      BATTLE.fieldCapacity,
      state.fighters.filter((f) => f.side === side && f.slot <= BATTLE.fieldSize).reduce((sum, f) => sum + sizeOfFighter(f), 0)
    );
    if (side === "ally") state.allyCapacity = capacity;
    else state.enemyCapacity = capacity;
    bringReserve(state, new Recorder(), side);
  }
  state.result = judge(state);
  return state;
}
var fieldOf = (s, side) => s.fighters.filter((f) => f.side === side && f.onField && !f.fainted);
var reservesOf = (s, side = "ally") => side === "enemy" && !s.pvp ? [] : s.fighters.filter((f) => f.side === side && !f.onField && !f.fainted).sort((a, b) => a.slot - b.slot);
var get = (s, key) => s.fighters.find((f) => f.key === key);
function effectiveStat(f, stat) {
  if (stat === "level") return f.level;
  if (stat === "hp") return f.hp;
  if (stat === "mp") return f.mp;
  const isDownStat = DOWN_STATS.includes(stat);
  const down = isDownStat ? f.downs[stat] : 0;
  const up = isDownStat ? f.ups?.[stat]?.stages ?? 0 : 0;
  const buff = isDownStat ? f.buffs?.[stat]?.percent ?? 0 : 0;
  const percent = Math.max(0, 100 + BATTLE.downPercentPerStage * (up - down) + buff);
  return Math.floor(f.stats[stat] * percent / 100);
}
function skillStatValue(f, skill) {
  const p = skill.statRefPercent;
  if ((skill.attack_stat === "hp" || skill.attack_stat === "mp") && p != null && p > 0) {
    return Math.floor(f.stats[skill.attack_stat] * p / 100);
  }
  return effectiveStat(f, skill.attack_stat);
}
function mpCostOf(f, skill) {
  return modifiedMpCost(f.skillMods, skill);
}
function skillOf(s, id) {
  return id === 0 ? FIGHT : s.skills[id];
}
function judge(s) {
  if (s.fighters.filter((f) => f.side === "enemy").every((f) => f.fainted)) return "won";
  if (s.fighters.filter((f) => f.side === "ally").every((f) => f.fainted)) return "lost";
  return null;
}
var sizeOfFighter = (f) => Math.max(1, f.size ?? 1);
function fieldRoom(s, capacity = BATTLE.fieldCapacity, side = "ally") {
  return capacity - fieldOf(s, side).reduce((sum, f) => sum + sizeOfFighter(f), 0);
}
var fieldOrder = (f) => f.pos ?? f.slot;
function fieldPositions(s, side) {
  const list = s.fighters.filter((f) => f.side === side && f.onField).sort((a, b) => fieldOrder(a) - fieldOrder(b));
  const out = /* @__PURE__ */ new Map();
  if (list.length > 0 && list.every((f) => f.pos !== void 0)) {
    for (const f of list) out.set(f.key, f.pos);
    return out;
  }
  let at = 1;
  for (const f of list) {
    out.set(f.key, at);
    at += sizeOfFighter(f);
  }
  return out;
}
function arrangeField(s, side) {
  const list = s.fighters.filter((f) => f.side === side && f.onField);
  if (!list.some((f) => f.pos !== void 0)) return;
  const want = fieldPositions(s, side);
  const cells = { start: 1, cells: BATTLE.fieldCapacity };
  const members = list.map((f) => ({ id: f.key, size: sizeOfFighter(f), slot: f.pos ?? want.get(f.key) ?? 1 })).sort((a, b) => a.slot - b.slot);
  let placed = normalizeLayout(members, [cells]);
  if (placed.some((m) => m.slot === null)) {
    let at = 1;
    placed = members.map((m) => {
      const r = { ...m, slot: at };
      at += m.size;
      return r;
    });
  }
  for (const m of placed) get(s, m.id).pos = m.slot ?? void 0;
}
function checkLineup(s, field, side = "ally") {
  if (side === "enemy" && !s.pvp) throw new Error("入れ替えできません");
  if (!Array.isArray(field) || field.length === 0) throw new Error("場にだれもいなくなります");
  const used = /* @__PURE__ */ new Set();
  const keys = /* @__PURE__ */ new Set();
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
  const onField = fieldOf(s, side);
  return {
    stay: onField.filter((f) => keys.has(f.key)),
    out: onField.filter((f) => !keys.has(f.key)),
    in: field.map((c) => get(s, c.key)).filter((f) => !f.onField)
  };
}
function placeLineup(s, want, side) {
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
function previewLineup(s, field, side = "ally") {
  checkLineup(s, field, side);
  const t = structuredClone(s);
  placeLineup(t, new Map(field.map((c) => [c.key, Number(c.pos)])), side);
  return t;
}
function applyLineup(s, field, side, log) {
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
function bringReserve(s, log, side = "ally") {
  const empty = fieldOf(s, side).length === 0;
  if (!empty && s.manualReplace?.[side]) return;
  const capacity = empty ? BATTLE.fieldCapacity : (side === "ally" ? s.allyCapacity : s.enemyCapacity) ?? BATTLE.fieldCapacity;
  for (; ; ) {
    const room = fieldRoom(s, Math.min(BATTLE.fieldCapacity, capacity), side);
    const next = reservesOf(s, side).find((f) => sizeOfFighter(f) <= room);
    if (!next) return;
    next.onField = true;
    const replaces = [];
    let freed = 0;
    for (const f of s.fighters.filter((x) => x.side === side && x.onField && x.fainted).sort((a, b) => a.slot - b.slot)) {
      if (freed >= sizeOfFighter(next)) break;
      f.onField = false;
      if (next.pos === void 0 && f.pos !== void 0) next.pos = f.pos;
      delete f.pos;
      freed += sizeOfFighter(f);
      replaces.push(f.key);
    }
    arrangeField(s, side);
    log.push(`${next.name} が戦いに加わった！`);
    log.fx({ kind: "enter", target: next.key, ...replaces.length ? { replaces } : {} });
  }
}
function enemyCommands(s, random) {
  return fieldOf(s, "enemy").map((e) => bossCommand(s, e) ?? randomEnemyCommand(s, e, random));
}
function enterPhases(f, log) {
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
      f.pattern = { ...f.pattern, rules: ph.rules ?? f.pattern.rules, smart: ph.smart ?? f.pattern.smart };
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
      f.stats[stat] = Math.max(1, Math.round(f.stats[stat] * (100 + pct) / 100));
      log.push(`${f.name} の${STAT_NAMES[stat]}が${pct > 0 ? "上がった" : "下がった"}！`);
    }
    if (ph.healPercent && ph.healPercent > 0) {
      const amount = Math.min(f.stats.hp - f.hp, Math.round(f.stats.hp * ph.healPercent / 100));
      if (amount > 0) {
        f.hp += amount;
        log.push(`${f.name} の HP が ${amount} 回復した！`);
        log.fx({ kind: "heal", target: f.key, amount, hp: f.hp });
      }
    }
  }
}
function bossCommand(s, e) {
  const p = e.pattern;
  const aim = (skill) => p?.smart ? bestTargetOf(s, e, skill) : void 0;
  if (e.charging) {
    const skill = s.skills[e.charging.skillId];
    if (skill) return { actor: e.key, type: "skill", skillId: skill.id, target: aim(skill), charge: "release" };
  }
  if (!p) return null;
  const lim = p.limit;
  if (lim?.mode === "skill" && lim.skillId && s.turn > lim.turns) {
    const skill = s.skills[lim.skillId];
    if (skill && skill.category !== "passive") {
      const say = !e.timeUp && lim.text?.trim() ? lim.text.trim() : null;
      e.timeUp = true;
      return { actor: e.key, type: "skill", skillId: skill.id, target: aim(skill), ...say ? { say } : {} };
    }
  }
  for (const [i, r] of p.rules.entries()) {
    const skill = s.skills[r.skillId];
    if (!skill || skill.category === "passive") continue;
    const hit = r.when === "turn" ? s.turn >= r.from && (r.every > 0 ? (s.turn - r.from) % r.every === 0 : s.turn === r.from) : !e.patternDone?.includes(i) && e.hp * 100 <= e.stats.hp * r.hpPercent;
    if (!hit) continue;
    if (r.when === "hp") (e.patternDone ??= []).push(i);
    return {
      actor: e.key,
      type: "skill",
      skillId: skill.id,
      target: r.charge ? void 0 : aim(skill),
      ...r.charge ? { charge: "start" } : {},
      ...r.text?.trim() ? { say: r.text.trim() } : {}
    };
  }
  return p.smart ? { ...autoCommand(s, e) ?? { actor: e.key, type: "fight" }, auto: true } : null;
}
function randomEnemyCommand(s, e, random) {
  {
    const usable = hasAilment(s, e, "seal") ? [] : e.skillIds.map((id) => s.skills[id]).filter((sk) => sk && sk.category !== "passive" && mpCostOf(e, sk) <= e.mp && !typeSealOf(s, e, sk) && (!sk.revive || fallenOf(s, e.side).length > 0));
    const pick = [FIGHT, ...usable][Math.floor(random() * (usable.length + 1))];
    const foes = healAtFoes(s, pick) ? fieldOf(s, "ally") : [];
    return pick.id === 0 ? { actor: e.key, type: "fight" } : { actor: e.key, type: "skill", skillId: pick.id, ...foes.length ? { target: foes[Math.floor(random() * foes.length)].key } : {} };
  }
}
function normalizeCommands(s, commands, side = "ally") {
  const result = [];
  let itemUsed = false;
  const switching = /* @__PURE__ */ new Set();
  let room = fieldRoom(s, BATTLE.fieldCapacity, side);
  const lineups = commands.filter((c) => c.type === "lineup");
  if (lineups.length > 1) throw new Error("入れ替えは 1 ターンに 1 回までです");
  const lineup = lineups[0];
  if (lineup) {
    if (commands.some((c) => c.type === "switch")) throw new Error("入れ替えと交代はいっしょに選べません");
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
      const side2 = itemTargetSide(c.effect);
      if (side2 !== "none") {
        const target = c.target ? get(s, c.target) : void 0;
        if (!target || target.side !== side2 || target.fainted || !target.onField) throw new Error("アイテムの対象が不正です");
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
function actionSpeedPercent(s, f, c) {
  const skill = c.type === "skill" ? skillOf(s, c.skillId) : void 0;
  if (skill?.speedMod) return skill.speedMod;
  return f.actionSpeed ?? 0;
}
var priority = (c) => c.type === "switch" || c.type === "defend" ? 0 : c.type === "item" ? 1 : 2;
function runTurn(prev, playerCommands, random = Math.random, opponentCommands) {
  if (prev.result) throw new Error("この戦闘は終わっています");
  const s = structuredClone(prev);
  const log = new Recorder();
  const allyCommands = normalizeCommands(s, playerCommands, "ally");
  const allyCount = allyCommands.length;
  const commands = [
    ...allyCommands,
    ...!s.pvp ? enemyCommands(s, random) : opponentCommands ? normalizeCommands(s, opponentCommands, "enemy") : fieldOf(s, "enemy").map((f) => ({ ...autoCommand(s, f) ?? { actor: f.key, type: "fight" }, auto: true }))
  ];
  const speedRoll = new Map(
    commands.filter((c) => c.type !== "lineup").map((c) => {
      const f = get(s, c.actor);
      const rate = Math.max(0, 1 + actionSpeedPercent(s, f, c) / 100);
      return [c.actor, effectiveStat(f, "spd") * rate * (1 - BATTLE.variance + random() * BATTLE.variance * 2)];
    })
  );
  for (const [side, list] of [["ally", commands.slice(0, allyCount)], ["enemy", commands.slice(allyCount)]]) {
    const c = list.find((x) => x.type === "lineup");
    if (c?.type === "lineup") applyLineup(s, c.field, side, log);
  }
  const ordered = commands.filter((c) => c.type !== "lineup");
  const dir = speedReversed(s) ? -1 : 1;
  ordered.sort((a, b) => priority(a) - priority(b) || dir * (speedRoll.get(b.actor) - speedRoll.get(a.actor)));
  for (const c of ordered) {
    if (s.result) break;
    const actor = get(s, c.actor);
    if (!actor || actor.fainted || !actor.onField) continue;
    const blocked = [...ailmentsOf(s, actor, "paralysis"), ...ailmentsOf(s, actor, "sleep")][0];
    if (blocked) {
      log.begin(actor.key, blocked.def.name);
      log.push(`${actor.name} は ${blocked.def.name}で動けない！`);
      log.fx({ kind: "skip", target: actor.key, reason: blocked.def.name });
      tickOwnTurn(s, actor, "paralysis", log);
      tickOwnTurn(s, actor, "sleep", log);
    } else {
      const tactic = c.tactic && c.tactic in TACTICS ? c.tactic : void 0;
      const fresh = c.auto ? autoCommand(s, tactic ? { ...actor, tactic } : actor) : null;
      const c0 = fresh ? { ...fresh, tactic: c.tactic, auto: true } : c;
      const adjusted = adjustForAilments(s, actor, c0, log, random);
      if (c.type === "skill" && c.charge && adjusted !== c && actor.charging) {
        actor.charging = null;
        log.push(`${actor.name} の溜めた力が消えた！`);
        log.fx({ kind: "charge", target: actor.key, name: null });
      }
      act(s, actor, adjusted, log, random);
      s.result = judge(s);
      const extra = c0.type === "defend" ? 0 : rollCount(actor.multiAction, random) - 1;
      for (let i = 0; i < extra; i++) {
        if (s.result || actor.fainted || !actor.onField) break;
        const auto = autoCommand(s, tactic ? { ...actor, tactic } : actor);
        if (!auto) break;
        act(s, actor, adjustForAilments(s, actor, auto, log, random), log, random, true);
        s.result = judge(s);
      }
    }
    tickOwnTurn(s, actor, "seal", log);
    tickOwnTurn(s, actor, "type_seal", log);
    tickOwnTurn(s, actor, "charm", log);
    if (!s.result && !actor.fainted) {
      for (const x of ailmentsOf(s, actor, "poison")) {
        if (actor.fainted) break;
        const amount = Math.max(1, Math.floor(actor.stats.hp * (x.def.value ?? 0) / 100));
        log.begin(actor.key, x.def.name);
        log.push(`${actor.name} は ${x.def.name}に苦しんでいる！`);
        damage(s, actor, amount, log, {}, random);
      }
      tickOwnTurn(s, actor, "poison", log);
      s.result = judge(s);
    }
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
  if (!s.result && s.challenge && s.turn >= s.challenge.turns) {
    s.result = "won";
    log.push(`${s.challenge.turns} ターンが終わった！ 与えたダメージの合計は ${s.challenge.damage.toLocaleString()}！`);
  }
  let timeUp = false;
  if (!s.result) {
    const boss = s.fighters.find((f) => !f.fainted && f.pattern?.limit?.mode === "lose" && s.turn >= f.pattern.limit.turns);
    if (boss) {
      timeUp = true;
      s.result = "lost";
      log.begin(boss.key, null);
      const text = boss.pattern.limit.text?.trim();
      if (text) {
        log.push(`${boss.name}「${text}」`);
        log.fx({ kind: "line", target: boss.key, text });
      }
      log.push("時間切れ！");
      log.fx({ kind: "time_up", target: boss.key });
    }
  }
  if (s.result === "won" || s.result === "lost") {
    const ending = (s.lines ?? []).filter((l) => l.trigger === s.result && !l.done);
    if (ending.length) log.begin(null, null);
    for (const l of ending) speak(s, l, log);
  }
  if (s.result && s.pvp) log.push("勝負あり！");
  else if (s.result === "won" && !s.challenge) log.push("戦闘に勝利した！");
  else if (s.result === "lost") log.push(timeUp ? "時間内に倒せなかった…" : "パーティは全滅してしまった…");
  s.log.push(log.lines);
  (s.events ??= []).push(log.groups);
  s.turn += 1;
  return s;
}
function adjustForAilments(s, actor, c, log, random) {
  const charm = ailmentsOf(s, actor, "charm")[0];
  if (charm) {
    const own = fieldOf(s, actor.side);
    const target = own.length ? own[Math.floor(random() * own.length)] : actor;
    log.begin(actor.key, charm.def.name);
    log.push(`${actor.name} は ${charm.def.name}されている！`);
    return { actor: actor.key, type: "fight", target: target.key, anyTarget: true };
  }
  const confusion = ailmentsOf(s, actor, "confusion")[0];
  if (confusion) {
    const others = s.fighters.filter((f) => f.onField && !f.fainted && f.key !== actor.key);
    const target = others.length ? others[Math.floor(random() * others.length)] : actor;
    log.begin(actor.key, confusion.def.name);
    log.push(`${actor.name} は ${confusion.def.name}している！`);
    return { actor: actor.key, type: "fight", target: target.key, anyTarget: true };
  }
  if (c.type === "skill" && hasAilment(s, actor, "seal")) {
    const seal = ailmentsOf(s, actor, "seal")[0];
    log.begin(actor.key, seal.def.name);
    log.push(`${actor.name} は ${seal.def.name}されていて特技が使えない！`);
    const t = c.target ? get(s, c.target) : void 0;
    return { actor: actor.key, type: "fight", target: t && t.side !== actor.side ? t.key : void 0 };
  }
  const sk = c.type === "skill" ? s.skills[c.skillId] : void 0;
  const typeSeal = sk ? typeSealOf(s, actor, sk) : void 0;
  if (c.type === "skill" && sk && typeSeal) {
    log.begin(actor.key, typeSeal.def.name);
    log.push(
      typeSeal.field ? `${typeSeal.def.name}で ${actor.name} は ${sk.name} が使えない！` : `${actor.name} は ${typeSeal.def.name}されていて ${sk.name} が使えない！`
    );
    const t = c.target ? get(s, c.target) : void 0;
    return { actor: actor.key, type: "fight", target: t && t.side !== actor.side ? t.key : void 0 };
  }
  return c;
}
function countDownBarrier(s, log) {
  if (!s.barrier) return;
  s.barrier.turns -= 1;
  if (s.barrier.turns > 0) return;
  log.begin(null, null);
  log.push(`${s.barrier.name}の効果が切れた。`);
  log.fx({ kind: "barrier", barrier: null });
  s.barrier = null;
}
function applyBarrier(s, actor, skill, log, random) {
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
    })
  );
  const prev = s.barrier;
  s.barrier = {
    name: skill.name,
    turns,
    effects: parts.map(({ def }) => ({ statusId: def.id, name: def.name, kind: def.barrierKind, value: def.value ?? null, typeId: def.skillTypeId ?? null }))
  };
  if (prev && prev.name !== skill.name) log.push(`${prev.name}が消えた！`);
  log.push(`${skill.name}が張られた！（${turns} ターン）`);
  log.fx({ kind: "barrier", barrier: structuredClone(s.barrier) });
}
function countDownAilments(s, log, random) {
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
function countDownUps(s, log) {
  let begun = false;
  for (const f of s.fighters) {
    for (const stat of DOWN_STATS) {
      const buff = f.buffs?.[stat];
      if (!buff) continue;
      buff.turns -= 1;
      if (buff.turns > 0) continue;
      delete f.buffs[stat];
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
var STAT_NAMES = { atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };
function applyItemTo(s, f, e, log, random) {
  switch (e.kind) {
    case "heal_hp": {
      const amount = e.mode === "percent" ? Math.floor(f.stats.hp * e.amount / 100) : e.amount;
      restoreHp(s, f, Math.max(0, amount), log, {}, random);
      return;
    }
    case "heal_mp": {
      const amount = e.mode === "percent" ? Math.floor(f.stats.mp * e.amount / 100) : e.amount;
      const gained = Math.max(0, Math.min(amount, f.stats.mp - f.mp));
      f.mp += gained;
      log.push(`${f.name} の MP が ${gained} 回復した。`);
      log.fx({ kind: "mp", target: f.key, mp: f.mp, gain: gained });
      return;
    }
    case "stat_up": {
      const ups = f.ups ??= {};
      const cur = ups[e.stat];
      const stages = Math.min(BATTLE.maxUpStages, (cur?.stages ?? 0) + e.stages);
      const turns = Math.max(cur?.turns ?? 0, e.turns);
      ups[e.stat] = { stages, turns };
      log.push(`${f.name} の${STAT_NAMES[e.stat]}が上がった！（${stages} 段階・あと ${turns} ターン）`);
      log.fx({ kind: "up", target: f.key, stat: e.stat, stages, turns });
      return;
    }
    case "cure": {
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
function surrenderBattle(state, side, name) {
  if (state.result) throw new Error("この戦闘はすでに終わっています");
  const s = structuredClone(state);
  s.result = side === "ally" ? "lost" : "won";
  s.log.push([`${name} は降参した…`]);
  (s.events ??= []).push([]);
  s.turn += 1;
  return s;
}
function fleeBattle(state) {
  if (state.result) throw new Error("この戦闘はすでに終わっています");
  const s = structuredClone(state);
  s.result = "fled";
  s.log.push(["パーティは戦闘から逃げ出した…", "探索をあきらめた。"]);
  (s.events ??= []).push([]);
  s.turn += 1;
  return s;
}
function pickTargets(s, actor, target, chosen, random) {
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
      return [...foes, ...friends];
    case "enemy":
    case "ally": {
      const pool = target === "enemy" ? foes : friends;
      const c = chosen ? pool.find((f) => f.key === chosen) : void 0;
      return c ? [c] : pool.length ? [pool[Math.floor(random() * pool.length)]] : [];
    }
  }
}
function act(s, actor, c, log, random, extra = false) {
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
      if (actor.pos !== void 0) w.pos = actor.pos;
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
        const t = c.target ? get(s, c.target) : void 0;
        if (!t || t.fainted) {
          log.push(`${actor.name} は ${name} を使おうとしたが、相手がいなかった。`);
          return;
        }
        (s.itemBoosts[t.key] ??= []).push(e.multiplier);
        log.push(`${actor.name} は ${name} を使った！ ${t.name} が仲間になりやすくなった。`);
        log.fx({ kind: "item", target: t.key });
        return;
      }
      const targets = e.target === "all" ? fieldOf(s, actor.side) : [c.target ? get(s, c.target) : void 0];
      log.push(`${actor.name} は ${name} を使った！`);
      const alive = targets.filter((t) => !!t && !t.fainted);
      if (alive.length === 0) log.push("しかし、効果がなかった。");
      for (const t of alive) applyItemTo(s, t, e, log, random);
      return;
    }
    case "fight":
    case "skill": {
      const skill = c.type === "fight" ? FIGHT : skillOf(s, c.skillId);
      if (!skill) return;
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
      if (skill.gamble) {
        const sub = rollGamble(s, actor, skill, c.type === "skill" ? c.slotStops : void 0, log, random);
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
function rollGamble(s, actor, skill, stops, log, random) {
  const g = skill.gamble;
  const pick = (id) => {
    const sub2 = id ? s.skills[id] : void 0;
    return sub2 && !sub2.gamble && sub2.category !== "passive" ? sub2 : null;
  };
  if (g.kind === "dice") {
    const face = rollDice(skill.id, g.faces, actor.gambleMods, random);
    log.push(`出目は ${face}！`);
    log.fx({ kind: "gamble", target: actor.key, dice: face });
    const f = g.faces.find((x) => x.face === face);
    const sub2 = pick(diceFaceSkill(f, actor.diceTables?.[String(skill.id)]));
    const b2 = faceBoost(f);
    return sub2 ? boostSkill(sub2, b2.power, b2.chance) : null;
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
  const sym = g.symbols.find((x) => x.id === hit);
  log.push(`${sym.name}が揃った！`);
  const sub = pick(sym.skillId);
  const b = symbolBoost(g, sym);
  return sub ? boostSkill(sub, b.power, b.chance) : null;
}
function boostSkill(skill, power, chance) {
  if (power === 100 && chance === 100) return skill;
  const p = power / 100;
  const c = (x) => Math.min(100, x * chance / 100);
  return {
    ...skill,
    power: skill.power * p,
    statCurve: skill.statCurve?.map((pt) => ({ ...pt, min: pt.min * p, max: pt.max * p })) ?? skill.statCurve,
    effects: skill.effects.map((e) => ({ ...e, chance: c(e.chance) })),
    buffs: skill.buffs?.map((b) => ({ ...b, chance: c(b.chance ?? 100) }))
  };
}
function bestTargetOf(s, actor, skill) {
  if (skill.revive) return fallenOf(s, actor.side)[0]?.key;
  if (skill.target !== "enemy" && skill.target !== "ally") return void 0;
  const pool = fieldOf(s, skill.target === "enemy" ? actor.side === "ally" ? "enemy" : "ally" : actor.side);
  if (pool.length === 0) return void 0;
  return pool.reduce((a, b) => sumParts(skillValueParts(s, actor, b, skill)) > sumParts(skillValueParts(s, actor, a, skill)) ? b : a).key;
}
function performSkill(s, actor, skill, c, log, random) {
  const hits = hitSpecsFor(actor, skill).reduce((n, spec) => n * rollCount(spec, random), 1);
  if (hits > 1) log.push(`${hits} 回連続！`);
  const forced = c.anyTarget && c.target ? get(s, c.target) : void 0;
  const outcome = { hit: false, dealt: 0, struck: [] };
  if (skill.revive) {
    const targets = reviveTargets(s, actor, skill, c.target, random);
    if (targets.length === 0) log.push("しかし、倒れた仲間はいない。");
    for (const t of targets) reviveFighter(s, t, skill.revive, log, random, outcome);
  }
  const chosen = c.target ? get(s, c.target) : void 0;
  const aim = chosen && chosen.side !== actor.side && healAtFoes(s, skill) ? skill.target === "ally" ? "enemy" : "all_enemies" : skill.target;
  for (const aimed of skill.revive ? [] : forced && !forced.fainted ? [forced] : pickTargets(s, actor, aim, c.target, random)) {
    if (actor.fainted) break;
    const t = substituteFor(s, actor, aimed, skill, log);
    for (let i = 0; i < hits; i++) {
      if (t.fainted || actor.fainted) break;
      applySkillTo(s, actor, t, skill, log, random, outcome);
    }
  }
  applyBarrier(s, actor, skill, log, random);
  if (skill.drainPercent && outcome.dealt > 0 && !actor.fainted) {
    const amount = Math.floor(outcome.dealt * skill.drainPercent / 100);
    if (amount > 0) restoreHp(s, actor, amount, log, { message: (n) => `${actor.name} は HP を ${n} 吸収した！` }, random);
  }
  const cond = skill.self?.condition ?? "always";
  if (skill.self && (cond === "always" || cond === "hit" === outcome.hit)) applySelfEffects(s, actor, skill.self, log, random);
  runCounters(s, actor, skill, outcome.struck, log, random);
  runRages(s, actor, skill, outcome.struck, log, random);
}
function runRages(s, actor, skill, struck, log, random) {
  if (skill.category !== "attack") return;
  for (const t of [...new Set(struck)]) {
    const rages = t.pattern?.rages ?? [];
    if (!rages.length || t.fainted || !t.onField || t.side === actor.side) continue;
    for (const [i, r] of rages.entries()) {
      const any = r.elementIds.length === 0 && r.typeIds.length === 0;
      const match = any || skill.element_id != null && r.elementIds.includes(skill.element_id) || skill.typeId != null && r.typeIds.includes(skill.typeId);
      if (!match || t.fainted) continue;
      const times = t.rageTimes?.[i] ?? 0;
      if (r.max && times >= r.max) continue;
      const hits = (t.rageHits ??= [])[i] = (t.rageHits[i] ?? 0) + 1;
      if (hits < Math.max(1, r.count)) continue;
      t.rageHits[i] = 0;
      (t.rageTimes ??= [])[i] = times + 1;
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
        t.stats[stat] = Math.max(1, Math.round(t.stats[stat] * (100 + pct) / 100));
        log.push(`${t.name} の${STAT_NAMES[stat]}が${pct > 0 ? "上がった" : "下がった"}！`);
      }
      const counter = r.skillId ? s.skills[r.skillId] : void 0;
      if (!counter || hasAilment(s, t, "paralysis") || hasAilment(s, t, "sleep")) continue;
      log.push(`${t.name} の ${counter.name}！`);
      const single = counter.target === "enemy" && !actor.fainted && actor.onField;
      performSkill(s, t, counter, { actor: t.key, type: "skill", skillId: counter.id, target: single ? actor.key : void 0 }, log, random);
    }
  }
}
function substituteFor(s, actor, aimed, skill, log) {
  const cover = coverOf(s, actor, aimed, skill);
  if (cover === aimed) return aimed;
  log.push(`${cover.name} が ${aimed.name} の身代わりになった！`);
  return cover;
}
function coverOf(s, actor, aimed, skill) {
  if (skill.ignoreSubstitute) return aimed;
  if (skill.category !== "attack" && !(skill.category === "support" && aimed.side !== actor.side)) return aimed;
  if (hasAilment(s, aimed, "substitute")) return aimed;
  return fieldOf(s, aimed.side).find((f) => f !== aimed && f !== actor && hasAilment(s, f, "substitute")) ?? aimed;
}
function applyStatusToSelf(s, f, def, log, random) {
  if (def.effect_type !== "stat_down" || !def.stat) {
    applyAilment(s, f, def, log, random);
    return;
  }
  const before = f.downs[def.stat];
  f.downs[def.stat] = Math.min(BATTLE.maxDownStages, before + (def.stages ?? 1));
  log.fx({ kind: "down", target: f.key, stat: def.stat, stages: f.downs[def.stat], changed: f.downs[def.stat] !== before });
  log.push(f.downs[def.stat] === before ? `${f.name} の ${def.name} はこれ以上効かない。` : `${f.name} に ${def.name}！（${f.downs[def.stat]} 段階）`);
}
function applySelfEffects(s, actor, self, log, random) {
  if (actor.fainted) return;
  for (const eff of self.effects ?? []) {
    const def = s.statusEffects[eff.status_effect_id];
    if (!def || actor.fainted || random() * 100 >= eff.chance) continue;
    applyStatusToSelf(s, actor, def, log, random);
  }
  if (self.buffs?.length) applyBuffList(s, actor, self.buffs, log, random);
  const pct = self.hpPercent ?? 0;
  if (pct > 0 && !actor.fainted) restoreHp(s, actor, Math.max(1, Math.floor(actor.stats.hp * pct / 100)), log, {}, random);
  if (isChallengeTarget(s, actor)) return;
  if (pct < 0 && !actor.fainted) {
    log.push(`${actor.name} は反動を受けた！`);
    damage(s, actor, Math.min(actor.hp, Math.max(1, Math.floor(actor.stats.hp * -pct / 100))), log, {}, random);
  }
  if (self.faint && !actor.fainted) {
    log.push(`${actor.name} は力を使い果たした！`);
    damage(s, actor, actor.hp, log, { unavoidable: true }, random);
  }
}
function applySkillTo(s, actor, target, skill, log, random, outcome = { hit: false, dealt: 0 }) {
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
    let base = attackAmount(s, actor, target, skill) * damageTakenOf(s, target, skill) * shield * statusRateOf(actor, target, skill);
    base *= 1 - BATTLE.amountVariance + random() * BATTLE.amountVariance * 2;
    const crit = random() * 100 < critRateOf(actor, skill, s);
    if (crit) {
      base *= BATTLE.critMultiplier;
      log.push("会心の一撃！");
    }
    if (target.defending) base *= BATTLE.defendMultiplier;
    const tf = typeFactor(s, target, skill, actor);
    if (tf === 0) {
      log.push(`${target.name} には効かない！`);
      log.fx({ kind: "resist", target: target.key });
      return;
    }
    base = Math.max(1, Math.floor(base * tf));
    const el = skill.element_id === null ? null : String(skill.element_id);
    const level = (f) => {
      const t = typeLevelOf(s, f, skill, actor);
      if (typeOverrides(t)) return t;
      return shiftResist(el === null ? "normal" : f.elementResist[el] ?? "normal", resistShiftOf(s, f) - breakOf(actor, f, "element", el), el === null ? 0 : f.resistOver?.element?.[el]);
    };
    let landed = false;
    const noWake = inducesSleep(s, actor, skill);
    applyHit(s, actor, target, "damage", base, level, log, random, (f, r, info) => {
      r = { ...r, amount: Math.min(r.amount, maxDamageOf(s)) };
      if (f.key === target.key && r.type === "hit" && !info.via) landed = true;
      if (r.type === "absorb") {
        restoreHp(s, f, r.amount, log, { absorb: true, message: (n) => `${f.name} は攻撃を吸収して HP が ${n} 回復した！` }, random);
      } else {
        if (f.key !== actor.key) outcome.dealt += Math.min(r.amount, f.hp);
        const bond = f.side !== actor.side ? ailmentsOf(s, f, "destiny_bond")[0] : void 0;
        damage(s, f, r.amount, log, { crit, level: info.level, via: info.via, noWake }, random);
        if (bond && f.fainted) dragDown(s, f, actor, bond.def, log, random);
      }
    });
    if (landed) runStatusTriggers(s, actor, target, skill, log, random);
    if (landed && outcome.struck && !outcome.struck.includes(target)) outcome.struck.push(target);
  }
  for (const eff of skill.effects) {
    const def = s.statusEffects[eff.status_effect_id];
    if (!def || target.fainted || def.effect_type === "barrier") continue;
    if (target.side === actor.side && skill.category !== "attack") {
      const chance2 = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill)));
      if (random() * 100 >= chance2) {
        log.push(`${target.name} には ${def.name} の効果がなかった。`);
        log.fx({ kind: "resist", target: target.key });
        continue;
      }
      applyStatusToSelf(s, target, def, log, random);
      continue;
    }
    const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill))) * typeFactor(s, target, skill, actor);
    const statusLevel = (f) => {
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
        f.downs[def.stat] === before ? `${f.name} の ${def.name} はこれ以上効かない。` : `${f.name} に ${def.name}！（${f.downs[def.stat]} 段階）`
      );
    });
  }
  applyBuffs(s, target, skill, log, random);
}
function statusResistOf(s, f, def, giver) {
  if (def.hasResist === false) return "normal";
  return shiftResist(f.statusResist[String(def.id)] ?? "normal", resistShiftOf(s, f) - breakOf(giver, f, "status", def.id), f.resistOver?.status?.[String(def.id)]);
}
var triggerMatches = (t, skill) => t.typeId === null || t.typeId === (skill.typeId ?? null);
function inducesSleep(s, actor, skill) {
  const sleeps = (id) => s.statusEffects[id]?.effect_type === "sleep";
  return skill.effects.some((e) => sleeps(e.status_effect_id)) || (actor.statusTriggers ?? []).some((t) => t.when === "attack" && triggerMatches(t, skill) && sleeps(t.statusId));
}
function runStatusTriggers(s, actor, target, skill, log, random) {
  for (const t of actor.statusTriggers ?? []) {
    if (t.when === "attack" && triggerMatches(t, skill) && !target.fainted && !actor.fainted) inflictStatus(s, actor, target, t, log, random);
  }
  for (const t of target.statusTriggers ?? []) {
    if (t.when === "counter" && triggerMatches(t, skill) && !actor.fainted) inflictStatus(s, target, actor, t, log, random);
  }
}
function runCounters(s, actor, skill, struck, log, random) {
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
function counterPower(c, skill, random) {
  if (c.mode === "mirror") return Math.max(0, skill.power);
  if (c.mode === "range") {
    const min = Math.min(c.min, c.max);
    return min + Math.floor(random() * (Math.max(c.min, c.max) - min + 1));
  }
  return c.power;
}
function inflictStatus(s, giver, recipient, t, log, random) {
  const def = s.statusEffects[t.statusId];
  if (!def) return;
  const statusLevel = (f) => statusResistOf(s, f, def, giver);
  applyHit(s, giver, recipient, "status", Math.min(100, Math.max(0, t.chance)) / 100, statusLevel, log, random, (f, r) => {
    if (f.fainted) return;
    if (random() >= r.amount) return;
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
function applyBuffs(s, target, skill, log, random) {
  applyBuffList(s, target, skill.buffs ?? [], log, random);
}
function applyBuffList(s, target, list, log, random) {
  for (const b of list) {
    if (target.fainted) return;
    if (random() * 100 >= b.chance) {
      log.push(`${target.name} には効果がなかった。`);
      log.fx({ kind: "resist", target: target.key });
      continue;
    }
    if (b.kind === "stat_up") {
      const buffs = target.buffs ??= {};
      const cur = buffs[b.stat];
      const turns = b.turnsMin + Math.floor(random() * (Math.max(b.turnsMin, b.turnsMax) - b.turnsMin + 1));
      const percent = Math.min(BATTLE.maxBuffPercent, (cur?.percent ?? 0) + b.percent);
      buffs[b.stat] = { percent, turns: Math.max(cur?.turns ?? 0, turns) };
      log.push(
        cur && cur.percent >= BATTLE.maxBuffPercent ? `${target.name} の${STAT_NAMES[b.stat]}はこれ以上上がらない。` : `${target.name} の${STAT_NAMES[b.stat]}が上がった！（+${percent}%・あと ${buffs[b.stat].turns} ターン）`
      );
      log.fx({ kind: "buff", target: target.key, stat: b.stat, percent, turns: buffs[b.stat].turns });
    } else {
      const stats = b.stats ?? [];
      const cured = stats.filter((k) => target.downs[k] > 0);
      for (const k of stats) target.downs[k] = 0;
      const statuses = (b.statuses ?? []).filter((id) => target.ailments?.[String(id)]);
      for (const id of statuses) delete target.ailments[String(id)];
      const names = [...cured.map((k) => `${STAT_NAMES[k]}ダウン`), ...statuses.map((id) => s.statusEffects[String(id)]?.name ?? "状態異常")];
      log.push(names.length ? `${target.name} の${names.join("・")}が治った！` : `${target.name} には治すものがなかった。`);
      log.fx({ kind: "cure", target: target.key, stats, statuses: b.statuses ?? [] });
    }
  }
}
function applyHit(s, actor, target, kind, baseAmount, levelOf, log, random, apply) {
  const toCombatant = (f) => ({ id: f.key, level: levelOf(f) });
  const result = resolveHit({
    kind,
    baseAmount,
    target: toCombatant(target),
    attacker: toCombatant(actor),
    attackerAllies: fieldOf(s, actor.side).filter((f) => f.key !== actor.key).map(toCombatant),
    table: s.resistance,
    random
  });
  for (const step of result.steps.slice(1)) {
    const f = get(s, step.monsterId);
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
  apply(get(s, o.monsterId), { type: o.type, amount: o.amount }, {
    level: last.level,
    via: last.stage === "direct" ? void 0 : last.stage
  });
}
function dragDown(s, holder, killer, def, log, random) {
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
function applyAilment(s, f, def, log, random) {
  if (def.effect_type === "instant_death") {
    if (f.fainted || isChallengeTarget(s, f)) return;
    log.push(`${f.name} は ${def.name}で命を落とした！`);
    f.hp = 0;
    log.fx({ kind: "damage", target: f.key, amount: 0, hp: 0 });
    faint(s, f, log, random);
    return;
  }
  const ailments = f.ailments ??= {};
  const id = String(def.id);
  const cur = ailments[id];
  if (def.effect_type === "doom" && cur) {
    log.push(`${f.name} の ${def.name} は変わらない。`);
    return;
  }
  const min = def.turnsMin ?? 1;
  const turns = def.effect_type === "confusion" ? null : def.effect_type === "doom" ? Math.max(1, Math.trunc(def.value ?? 1)) : min + Math.floor(random() * (Math.max(min, def.turnsMax ?? min) - min + 1));
  const next = {
    name: def.name,
    turns: turns === null ? null : Math.max(cur?.turns ?? 0, turns),
    ...def.effect_type === "resist_down" || def.effect_type === "resist_up" ? { stages: Math.min(BATTLE.maxDownStages, (cur?.stages ?? 0) + (def.value ?? 1)) } : {}
  };
  ailments[id] = next;
  log.push(
    cur ? `${f.name} の ${def.name} が長引いた！` : def.effect_type === "doom" ? `${f.name} に ${def.name}！（あと ${next.turns}）` : `${f.name} は ${def.name} になった！`
  );
  log.fx({ kind: "ailment", target: f.key, statusId: def.id, name: def.name, turns: next.turns, stages: next.stages });
}
function cureAilment(f, id, def, log, text) {
  if (!f.ailments?.[id]) return;
  delete f.ailments[id];
  log.push(`${f.name} は${text ?? `${def?.name ?? "状態異常"}が治った。`}`);
  log.fx({ kind: "ailment_end", target: f.key, statusId: Number(id) });
}
function tickOwnTurn(s, f, kind, log) {
  for (const x of ailmentsOf(s, f, kind)) {
    if (x.a.turns === null) continue;
    x.a.turns -= 1;
    if (x.a.turns <= 0) cureAilment(f, x.id, x.def, log, kind === "sleep" ? "目を覚ました。" : kind === "charm" ? "我に返った。" : void 0);
  }
}
function damage(s, f, amount, log, {
  unavoidable,
  noWake,
  raw,
  ...extra
} = {}, random = Math.random) {
  if (healReversed(s) && !unavoidable && !raw) {
    log.push("結界で反転した！");
    restoreHp(s, f, amount, log, { raw: true }, random);
    return;
  }
  if (isChallengeTarget(s, f)) {
    s.challenge.damage += amount;
    log.push(`${f.name} に ${amount} のダメージ！`);
    log.fx({ kind: "damage", target: f.key, amount, hp: f.hp, ...extra });
    if (!noWake) {
      for (const x of ailmentsOf(s, f, "sleep")) {
        if (random() * 100 < (x.def.chance ?? 0)) cureAilment(f, x.id, x.def, log, "目を覚ました！");
      }
    }
    return;
  }
  const doom = amount >= f.hp && !unavoidable ? ailmentsOf(s, f, "doom")[0] : void 0;
  const endure = amount >= f.hp && !unavoidable && !doom && !f.endured ? endureOf(s, f) : null;
  f.hp = doom || endure ? 1 : Math.max(0, f.hp - amount);
  log.push(`${f.name} に ${amount} のダメージ！`);
  log.fx({ kind: "damage", target: f.key, amount, hp: f.hp, ...extra });
  if (doom) {
    log.push(`${f.name} は ${doom.def.name}で倒れない！`);
    log.fx({ kind: "endure", target: f.key, name: doom.def.name });
  }
  if (endure) triggerEndure(s, f, endure, log, random);
  if (f.hp > 0) {
    for (const l of s.lines ?? []) {
      if (l.key === f.key && l.trigger === "hp" && !l.done && f.hp * 100 <= f.stats.hp * (l.hpPercent ?? 0)) speak(s, l, log);
    }
    enterPhases(f, log);
  }
  if (f.hp > 0 && !noWake) {
    for (const x of ailmentsOf(s, f, "sleep")) {
      if (random() * 100 < (x.def.chance ?? 0)) cureAilment(f, x.id, x.def, log, "目を覚ました！");
    }
  }
  if (f.hp === 0) faint(s, f, log, random);
}
function restoreHp(s, f, amount, log, opts = {}, random = Math.random) {
  if (f.fainted) return;
  if (healReversed(s) && !opts.raw) {
    log.push("結界で反転した！");
    damage(s, f, Math.max(0, Math.floor(amount)), log, { raw: true }, random);
    return;
  }
  const healed = Math.max(0, Math.min(Math.floor(amount), f.stats.hp - f.hp));
  f.hp += healed;
  log.push(opts.message ? opts.message(healed) : `${f.name} の HP が ${healed} 回復した。`);
  log.fx({ kind: "heal", target: f.key, amount: healed, hp: f.hp, ...opts.absorb ? { absorb: true } : {} });
}
function faint(s, f, log, random = Math.random) {
  const guarded = s.fighters.filter((x) => !x.fainted && x.pattern?.shield?.keys.includes(f.key) && coresAlive(s, x).length === 1);
  f.fainted = true;
  log.push(`${f.name} は倒れた！`);
  log.fx({ kind: "faint", target: f.key });
  const announceBreak = () => {
    for (const x of s.fighters) {
      const pct = x.pattern?.shield?.breakPercent ?? 0;
      if (x.fainted || pct <= 0 || !x.pattern.shield.keys.includes(f.key)) continue;
      const amount = Math.max(1, Math.round(x.stats.hp * pct / 100));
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
  const auto = ailmentsOf(s, f, "auto_revive")[0];
  if (auto) {
    const ok = random() * 100 < (auto.def.chance ?? 100);
    delete f.ailments[auto.id];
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
function fallenOf(s, side) {
  return s.fighters.filter((f) => f.side === side && f.fainted).sort((a, b) => a.slot - b.slot);
}
function reviveTargets(s, actor, skill, chosen, random) {
  const fallen = fallenOf(s, actor.side);
  if (skill.target === "all_allies" || skill.target === "everyone") return fallen;
  const c = chosen ? fallen.find((f) => f.key === chosen) : void 0;
  return c ? [c] : fallen.length ? [fallen[Math.floor(random() * fallen.length)]] : [];
}
function reviveFighter(s, f, r, log, random, outcome) {
  if (!f.fainted) return;
  if (random() * 100 >= r.chance) {
    log.push(`しかし、${f.name} は生き返らなかった…`);
    log.fx({ kind: "miss", target: f.key });
    return;
  }
  outcome.hit = true;
  f.fainted = false;
  f.hp = Math.max(1, Math.min(f.stats.hp, Math.floor(f.stats.hp * r.hpPercent / 100)));
  f.defending = false;
  f.charging = null;
  f.downs = noDowns();
  delete f.ups;
  delete f.buffs;
  delete f.ailments;
  log.push(`${f.name} は生き返った！`);
  log.fx({ kind: "revive", target: f.key, hp: f.hp });
}
function endureOf(s, f) {
  const state = ailmentsOf(s, f, "endure")[0];
  if (state) return { def: state.def, ailmentId: state.id };
  const def = f.endure != null ? s.statusEffects[String(f.endure)] : void 0;
  return def && def.effect_type === "endure" ? { def, ailmentId: null } : null;
}
function triggerEndure(s, f, e, log, random) {
  f.endured = true;
  if (e.ailmentId) delete f.ailments[e.ailmentId];
  log.push(`${f.name} は ${e.def.name}で踏みとどまった！`);
  log.fx({ kind: "endure", target: f.key, name: e.def.name });
  if (e.ailmentId) log.fx({ kind: "ailment_end", target: f.key, statusId: Number(e.ailmentId), quiet: true });
  for (const id of e.def.triggerStatusIds ?? []) {
    const def = s.statusEffects[String(id)];
    if (def && def.effect_type !== "endure") applyStatusToSelf(s, f, def, log, random);
  }
  if (e.def.triggerBuffs?.length) applyBuffList(s, f, e.def.triggerBuffs, log, random);
}
function tickDoom(s, f, log, random) {
  if (f.fainted) return;
  for (const x of ailmentsOf(s, f, "doom")) {
    if (x.a.turns === null) continue;
    x.a.turns -= 1;
    if (x.a.turns > 0) {
      log.push(`${f.name} の ${x.def.name}：あと ${x.a.turns}`);
      log.fx({ kind: "ailment", target: f.key, statusId: x.def.id, name: x.def.name, turns: x.a.turns, tick: true });
      continue;
    }
    delete f.ailments[x.id];
    log.fx({ kind: "ailment_end", target: f.key, statusId: x.def.id, quiet: true });
    log.push(`${f.name} の ${x.def.name}が 0 になった…`);
    if (isChallengeTarget(s, f)) return;
    f.hp = 0;
    log.fx({ kind: "damage", target: f.key, amount: 0, hp: 0 });
    faint(s, f, log, random);
    return;
  }
}
function expectedCount(spec) {
  if (!spec) return 1;
  let e = spec.min;
  let p = 1;
  for (let n = spec.min; n < spec.max; n++) {
    p *= spec.chance / 100;
    e += p;
  }
  return e;
}
function resistFactor(s, level) {
  const r = s.resistance[level];
  if (!r) return 1;
  if (r.effect === "absorb") return -r.multiplier;
  if (r.effect === "reflect") return -0.5;
  return r.multiplier;
}
function baseDamage(attackStat, defenseStat, power) {
  const a = Math.max(0, attackStat * power / 100);
  const d = Math.max(0, defenseStat);
  if (a + d <= 0) return 0;
  return a * a / (a + d) * BATTLE.damageScale;
}
function attackAmount(s, actor, target, skill) {
  const raw = hasCurve(skill) ? statCurveValue(skill.statCurve, skillStatValue(actor, skill)) : baseDamage(skillStatValue(actor, skill), effectiveStat(target, skill.defense_stat), skill.power) * damageRateOf(s);
  return Math.max(0, raw) * powerRate(actor.skillMods, skill);
}
function healAmount(s, actor, skill) {
  if (hasCurve(skill)) return Math.max(0, statCurveValue(skill.statCurve, skillStatValue(actor, skill))) * powerRate(actor.skillMods, skill);
  return skillStatValue(actor, skill) * (modifiedPower(actor.skillMods, skill) / 100) * damageRateOf(s);
}
function estimateDamage(s, actor, target, skill) {
  const shield = shieldRateOf(s, target);
  if (shield === 0) return 0;
  let base = attackAmount(s, actor, target, skill) * damageTakenOf(s, target, skill) * shield * statusRateOf(actor, target, skill);
  base = Math.min(maxDamageOf(s), Math.max(1, base));
  if (target.defending) base *= BATTLE.defendMultiplier;
  const t = typeLevelOf(s, target, skill, actor);
  if (typeOverrides(t)) return base * resistFactor(s, t);
  const el = skill.element_id === null ? null : String(skill.element_id);
  const level = el === null ? "normal" : shiftResist(target.elementResist[el] ?? "normal", resistShiftOf(s, target) - breakOf(actor, target, "element", el), target.resistOver?.element?.[el]);
  return base * resistFactor(s, level) * typeFactor(s, target, skill, actor);
}
function skillValueParts(s, actor, aimed, skill) {
  const target = coverOf(s, actor, aimed, skill);
  const foe = target.side !== actor.side;
  const hits = hitSpecsFor(actor, skill).reduce((n, spec) => n * expectedCount(spec), 1);
  const v = { damage: 0, heal: 0, buff: 0, debuff: 0 };
  if (healReversed(s) && (skill.category === "attack" || skill.category === "heal")) {
    const amount = (skill.category === "attack" ? estimateDamage(s, actor, target, skill) : healAmount(s, actor, skill)) * hits;
    if (foe) {
      if (skill.category === "attack") v.damage -= Math.min(amount, target.stats.hp - target.hp);
      else if (isChallengeTarget(s, target)) v.damage += amount;
      else v.damage += Math.min(amount, target.hp) + (amount >= target.hp ? target.stats.hp * 0.5 : 0);
    } else {
      if (skill.category === "attack") v.heal += Math.min(amount, target.stats.hp - target.hp);
      else v.heal -= Math.min(amount, target.hp) * 1.5;
    }
  } else if (skill.category === "attack" && foe) {
    const dmg = estimateDamage(s, actor, target, skill) * hits;
    if (isChallengeTarget(s, target)) v.damage += dmg;
    else v.damage += Math.min(dmg, target.hp) + (dmg >= target.hp ? target.stats.hp * 0.5 : 0);
    if (skill.drainPercent) v.heal += Math.min(Math.min(dmg, target.hp) * skill.drainPercent / 100, actor.stats.hp - actor.hp);
  }
  if (skill.category === "heal" && !foe && !healReversed(s)) {
    const amount = healAmount(s, actor, skill) * hits;
    v.heal += Math.min(amount, target.stats.hp - target.hp);
  }
  if (skill.target === "everyone" && !healReversed(s)) {
    if (skill.category === "attack" && !foe) v.damage -= Math.min(estimateDamage(s, actor, target, skill) * hits, target.hp) * 1.5;
    if (skill.category === "heal" && foe) v.heal -= Math.min(healAmount(s, actor, skill) * hits, target.stats.hp - target.hp);
    if (foe) v.buff -= buffValue(s, target, skill) * hits;
  }
  const fight = Math.max(1, estimateDamage(s, actor, target, FIGHT));
  const turnsLeft = Math.min(5, Math.max(0, target.hp / fight - 1));
  if (foe && turnsLeft > 0) {
    for (const eff of skill.effects) {
      const def = s.statusEffects[eff.status_effect_id];
      if (!def) continue;
      const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill))) / 100;
      const typeLevel = typeLevelOf(s, target, skill, actor);
      const factor = typeLevel === "reflect" ? resistFactor(s, "reflect") : typeLevel === "absorb" ? 0 : resistFactor(s, statusResistOf(s, target, def, actor)) * typeFactor(s, target, skill, actor);
      if (def.effect_type === "stat_down" && def.stat) {
        if (target.downs[def.stat] >= BATTLE.maxDownStages) continue;
        const stages = Math.min(BATTLE.maxDownStages - target.downs[def.stat], (def.stages ?? 1) * Math.min(hits, BATTLE.maxDownStages));
        v.debuff += chance * factor * stages * (BATTLE.downPercentPerStage / 100) * fight * turnsLeft;
        continue;
      }
      const cur = target.ailments?.[String(def.id)];
      if (cur && !stackable(s, target, def)) continue;
      const turns = Math.min(turnsLeft, ((def.turnsMin ?? 1) + (def.turnsMax ?? def.turnsMin ?? 1)) / 2);
      v.debuff += chance * factor * Math.max(0, ailmentWorth(s, target, def, fight, turns));
    }
  }
  if (!foe) {
    v.buff += buffValue(s, target, skill) * hits;
    for (const eff of skill.effects) {
      const def = s.statusEffects[eff.status_effect_id];
      if (!def || def.effect_type === "stat_down" || target.ailments?.[String(def.id)] && !stackable(s, target, def)) continue;
      const chance = Math.min(100, Math.max(0, eff.chance + chanceBonus(actor.skillMods, skill))) / 100;
      const turns = Math.min(3, ((def.turnsMin ?? 1) + (def.turnsMax ?? def.turnsMin ?? 1)) / 2);
      v.buff -= chance * resistFactor(s, statusResistOf(s, target, def)) * ailmentWorth(s, target, def, fight, turns);
    }
    for (const eff of skill.effects) {
      if (s.statusEffects[eff.status_effect_id]?.effect_type === "substitute") v.buff += substituteValue(s, actor, target, eff.chance);
    }
  }
  const acc = hitRateOf(actor, target, skill, s) / 100;
  return { damage: v.damage * acc, heal: v.heal * acc, buff: v.buff * acc, debuff: v.debuff * acc };
}
function stackable(s, target, def) {
  if (def.effect_type === "resist_down") return resistDownOf(s, target) < BATTLE.maxDownStages;
  if (def.effect_type === "resist_up") return resistUpOf(s, target) < BATTLE.maxDownStages;
  return false;
}
function ailmentWorth(s, target, def, fight, turns) {
  if (def.effect_type === "seal" || def.effect_type === "type_seal") {
    return sealLossPerTurn(s, target, def.effect_type === "seal" ? null : def.skillTypeId ?? null) * turns;
  }
  const worth = {
    paralysis: fight * turns,
    sleep: fight * turns * 0.7,
    confusion: fight * 1.5,
    // 魅了: 動けないうえに、相手の味方を攻撃してくれる
    charm: fight * turns * 1.5,
    // 封印・タイプ封印は上の sealLossPerTurn
    seal: 0,
    poison: Math.min(target.hp, target.stats.hp * (def.value ?? 0) / 100 * turns),
    resist_down: fight * turns * 0.2,
    // 相手を倒れにくくもするので、相手にはかけない
    doom: 0,
    endure: 0,
    // 身代わりは相手にかけても意味がない
    substitute: 0,
    // 被ダメージが増えるぶん（減らすものはマイナス＝味方にかけたい）
    damage_taken: fight * turns * (def.value ?? 0) / 100,
    // 耐性アップは、かかった側に良い
    resist_up: -fight * turns * 0.2,
    type_seal: 0,
    // 道連れ: かかった側に良い（もうかかっていれば足さない）
    destiny_bond: target.ailments?.[String(def.id)] ? 0 : -bondWorth(s, target, def),
    // 即死: 残りの HP をまるごと削り、さらに倒すぶん（ダメージチャレンジの的は倒れない）
    instant_death: isChallengeTarget(s, target) ? 0 : target.hp + target.stats.hp * 0.5,
    // 自動蘇生は、かかった側に良い（もうかかっていれば足さない）。倒れたときに生き返るぶんの見込み
    auto_revive: target.ailments?.[String(def.id)] ? 0 : -(target.stats.hp * (def.value ?? 50) / 100) * ((def.chance ?? 100) / 100) * Math.min(1, turns / 3)
  };
  return worth[def.effect_type] ?? 0;
}
function bondWorth(s, holder, def) {
  const foes = fieldOf(s, holder.side === "ally" ? "enemy" : "ally").filter((f) => !isChallengeTarget(s, f));
  if (foes.length === 0) return 0;
  const foeWorth = foes.reduce((n, f) => n + f.hp + f.stats.hp * 0.5, 0) / foes.length;
  const danger = Math.max(0, 1 - holder.hp / Math.max(1, holder.stats.hp));
  return foeWorth * (Math.min(100, Math.max(0, def.chance ?? 100)) / 100) * danger;
}
var valuingSeal = false;
function sealLossPerTurn(s, target, typeId) {
  if (valuingSeal) return 0;
  if (hasAilment(s, target, "seal")) return 0;
  const skills = target.skillIds.map((id) => s.skills[id]).filter((sk) => sk && sk.category !== "passive" && mpCostOf(target, sk) <= target.mp && !typeSealOf(s, target, sk));
  const sealed = skills.filter((sk) => typeId === null || sk.typeId === typeId);
  if (sealed.length === 0) return 0;
  valuingSeal = true;
  try {
    const value = (sk) => Math.max(0, bestUseValue(s, target, sk));
    const kept = [FIGHT, ...skills.filter((sk) => !sealed.includes(sk))].map(value);
    const all = [...kept, ...sealed.map(value)];
    const sum = (xs) => xs.reduce((a, b) => a + b, 0);
    const loss = target.side === "enemy" && !s.pvp ? sum(all) / all.length - sum(kept) / kept.length : Math.max(...all) - Math.max(...kept);
    return Math.max(0, loss);
  } finally {
    valuingSeal = false;
  }
}
function barrierValue(s, actor, skill) {
  const defs = skill.effects.flatMap((e) => {
    const def = s.statusEffects[e.status_effect_id];
    return def?.effect_type === "barrier" && def.barrierKind ? [def] : [];
  });
  if (defs.length === 0) return 0;
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  const turns = Math.min(3, Math.max(...defs.map((d) => ((d.turnsMin ?? 1) + (d.turnsMax ?? d.turnsMin ?? 1)) / 2)));
  const worth = (effects, n) => {
    let v = 0;
    for (const e of effects) {
      if (e.kind === "type_seal" && e.typeId != null) {
        v += foes.reduce((a, f) => a + sealLossPerTurn(s, f, e.typeId), 0) * n;
        v -= friends.reduce((a, f) => a + sealLossPerTurn(s, f, e.typeId), 0) * n;
      }
      if (e.kind === "crit") {
        const gain = (list) => list.reduce((a, f) => a + fightValueOf(s, f) * ((e.value ?? 0) / 100) * (BATTLE.critMultiplier - 1), 0);
        v += (gain(friends) - gain(foes)) * n;
      }
      if (e.kind === "accuracy") {
        const gain = (list) => list.reduce((a, f) => {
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
  const current = s.barrier;
  s.barrier = null;
  try {
    const next = worth(defs.map((d) => ({ kind: d.barrierKind, typeId: d.skillTypeId ?? null, value: d.value ?? null })), turns);
    const prev = current ? worth(current.effects, Math.min(3, current.turns)) : 0;
    return next - prev;
  } finally {
    s.barrier = current;
  }
}
function fightValueOf(s, f) {
  const foes = fieldOf(s, f.side === "ally" ? "enemy" : "ally");
  return foes.length ? Math.max(...foes.map((t) => estimateDamage(s, f, t, FIGHT))) : 0;
}
function bestUseValue(s, actor, skill) {
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  const pool = skill.target === "self" ? [actor] : skill.target === "everyone" ? [...foes, ...friends] : skill.target === "enemy" || skill.target === "all_enemies" ? foes : friends;
  if (pool.length === 0) return 0;
  const values = pool.map((t) => sumParts(skillValueParts(s, actor, t, skill)));
  return skill.target === "enemy" || skill.target === "ally" ? Math.max(...values) : values.reduce((a, b) => a + b, 0);
}
var sumParts = (v) => v.damage + v.heal + v.buff + v.debuff;
var addParts = (a, b) => ({
  damage: a.damage + b.damage,
  heal: a.heal + b.heal,
  buff: a.buff + b.buff,
  debuff: a.debuff + b.debuff
});
function buffValue(s, target, skill) {
  const foe = fieldOf(s, target.side === "ally" ? "enemy" : "ally")[0];
  if (!foe || !skill.buffs?.length) return 0;
  const ref = Math.max(1, estimateDamage(s, target, foe, FIGHT));
  const weight = {
    atk: 1,
    int: 0.8,
    def: Math.max(1, estimateDamage(s, foe, target, FIGHT)) / ref,
    spd: 0.3
  };
  let v = 0;
  for (const b of skill.buffs) {
    if (b.kind === "stat_up") {
      const room = Math.max(0, BATTLE.maxBuffPercent - (target.buffs?.[b.stat]?.percent ?? 0));
      const turns = Math.min(3, (b.turnsMin + b.turnsMax) / 2);
      v += Math.min(b.percent, room) / 100 * ref * weight[b.stat] * turns * (b.chance / 100);
    } else {
      const stages = b.stats.reduce((sum, k) => sum + target.downs[k] * weight[k], 0);
      v += stages * (BATTLE.downPercentPerStage / 100) * ref * 3 * (b.chance / 100);
    }
  }
  return v;
}
function substituteValue(s, caster, target, chance) {
  if (hasAilment(s, target, "substitute") || target.hp < target.stats.hp * 0.5) return 0;
  const foe = fieldOf(s, target.side === "ally" ? "enemy" : "ally")[0];
  if (!foe) return 0;
  const fight = Math.max(1, estimateDamage(s, caster, foe, FIGHT));
  const cover = fieldOf(s, target.side).filter((f) => f !== target).reduce((n, f) => n + (f.hp < f.stats.hp * 0.5 ? 1 : 0.3), 0);
  return fight * cover * (Math.min(100, Math.max(0, chance)) / 100);
}
function selfValue(s, actor, skill, foe) {
  const self = skill.self;
  if (!self || self.condition === "miss") return { gain: 0, cost: 0 };
  const gain = self.buffs?.length ? buffValue(s, actor, { ...skill, buffs: self.buffs }) : 0;
  const pct = self.hpPercent ?? 0;
  let cost = self.faint ? actor.hp * 1.5 : 0;
  if (pct < 0) cost += Math.min(actor.hp, actor.stats.hp * -pct / 100);
  const healGain = pct > 0 ? Math.min(actor.stats.hp * pct / 100, actor.stats.hp - actor.hp) : 0;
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
    const loss = def.effect_type === "stat_down" ? fight * (BATTLE.downPercentPerStage / 100) * (def.stages ?? 1) * 3 : def.effect_type === "paralysis" || def.effect_type === "sleep" ? fight * turns : def.effect_type === "poison" ? actor.stats.hp * (def.value ?? 0) / 100 * turns : def.effect_type === "destiny_bond" ? actor.ailments?.[String(def.id)] ? 0 : -bondWorth(s, actor, def) : def.effect_type === "doom" || def.effect_type === "endure" ? 0 : def.effect_type === "damage_taken" ? (foe ? Math.max(1, estimateDamage(s, foe, actor, FIGHT)) : 0) * turns * ((def.value ?? 0) / 100) : fight * turns * 0.3;
    cost += loss * (eff.chance / 100);
  }
  return { gain: gain + healGain + coverGain, cost };
}
function gambleValueParts(s, actor, skill) {
  const total = { damage: 0, heal: 0, buff: 0, debuff: 0 };
  if (!skill.gamble) return total;
  for (const o of gambleOutcomes(skill.id, skill.gamble, actor.gambleMods, actor.diceTables?.[String(skill.id)])) {
    const base = o.skillId ? s.skills[o.skillId] : void 0;
    if (!base || base.gamble || base.category === "passive" || o.p <= 0) continue;
    const sub = o.boost ? boostSkill(base, o.boost.power, o.boost.chance) : base;
    const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
    const friends = fieldOf(s, actor.side);
    const pool = sub.target === "self" ? [actor] : sub.target === "everyone" ? [...foes, ...friends] : sub.target === "enemy" || sub.target === "all_enemies" ? foes : friends;
    if (pool.length === 0) continue;
    const each = pool.map((t) => skillValueParts(s, actor, t, sub));
    const parts = sub.target === "enemy" || sub.target === "ally" ? each.reduce((a, b) => sumParts(b) > sumParts(a) ? b : a) : each.reduce((a, b) => addParts(a, b), { damage: 0, heal: 0, buff: 0, debuff: 0 });
    total.damage += parts.damage * o.p;
    total.heal += parts.heal * o.p;
    total.buff += parts.buff * o.p;
    total.debuff += parts.debuff * o.p;
  }
  return total;
}
var DEFEND_PSEUDO = { ...FIGHT, id: -1, name: "防御" };
function autoCommand(s, actor) {
  const foes = fieldOf(s, actor.side === "ally" ? "enemy" : "ally");
  const friends = fieldOf(s, actor.side);
  if (foes.length === 0) return null;
  const tactic = actor.tactic ?? "balanced";
  const off = new Set(actor.autoOff ?? []);
  const usable = [
    FIGHT,
    ...(tactic === "no_skills" || hasAilment(s, actor, "seal") ? [] : actor.skillIds).map((id) => s.skills[id]).filter((sk) => sk && sk.category !== "passive" && !off.has(sk.id) && mpCostOf(actor, sk) <= actor.mp && !typeSealOf(s, actor, sk)).filter((sk) => tactic !== "no_mp" || mpCostOf(actor, sk) === 0)
  ];
  const candidates = [];
  for (const skill of usable) {
    const pool2 = skill.target === "self" ? [actor] : skill.target === "everyone" ? [...foes, ...friends] : skill.target === "enemy" || skill.target === "all_enemies" ? foes : friends;
    if (pool2.length === 0) continue;
    const mp = mpCostOf(actor, skill);
    if (skill.revive) {
      const fallen = fallenOf(s, actor.side);
      if (fallen.length === 0) continue;
      const worth = (f) => skill.revive.chance / 100 * f.stats.hp * (1 + skill.revive.hpPercent / 100);
      const parts = (list) => ({ damage: 0, heal: list.reduce((a, f) => a + worth(f), 0), buff: 0, debuff: 0 });
      if (skill.target === "ally") for (const f of fallen) candidates.push({ skill, target: f.key, parts: parts([f]), mp, cost: 0 });
      else candidates.push({ skill, parts: parts(fallen), mp, cost: 0 });
      continue;
    }
    if (skill.gamble) {
      candidates.push({ skill, parts: gambleValueParts(s, actor, skill), mp, cost: 0 });
      continue;
    }
    const self = selfValue(s, actor, skill, foes[0]);
    const field = barrierValue(s, actor, skill);
    const withSelf = (p) => ({
      ...p,
      buff: p.buff + self.gain + Math.min(0, field),
      debuff: p.debuff + Math.max(0, field)
    });
    if (healAtFoes(s, skill) && foes.length) {
      if (skill.target === "ally") {
        for (const t of foes) candidates.push({ skill, target: t.key, parts: withSelf(skillValueParts(s, actor, t, skill)), mp, cost: self.cost });
      } else {
        const parts = foes.reduce((sum, t) => addParts(sum, skillValueParts(s, actor, t, skill)), { damage: 0, heal: 0, buff: 0, debuff: 0 });
        candidates.push({ skill, target: foes[0].key, parts: withSelf(parts), mp, cost: self.cost });
      }
    }
    if (skill.target === "enemy" || skill.target === "ally") {
      for (const t of pool2) candidates.push({ skill, target: t.key, parts: withSelf(skillValueParts(s, actor, t, skill)), mp, cost: self.cost });
    } else {
      const parts = pool2.reduce((sum, t) => addParts(sum, skillValueParts(s, actor, t, skill)), { damage: 0, heal: 0, buff: 0, debuff: 0 });
      candidates.push({ skill, parts: withSelf(parts), mp, cost: self.cost });
    }
  }
  if (candidates.length === 0) return null;
  candidates.unshift({ skill: DEFEND_PSEUDO, parts: { damage: 0, heal: 0, buff: 0, debuff: 0 }, mp: 0, cost: 0 });
  const focus = tactic === "aggressive" ? "damage" : tactic === "support" ? "buff" : tactic === "weaken" ? "debuff" : tactic === "careful" && (friends.some((f) => f.hp < f.stats.hp * CAREFUL_HP_RATE) || fallenOf(s, actor.side).length > 0) ? "heal" : null;
  const focused = focus ? candidates.filter((c) => c.parts[focus] > 0) : [];
  const pool = focused.length ? focused : candidates;
  const favor = new Set(actor.autoFavor ?? []);
  const score = (c) => {
    const gain = focused.length && focus ? c.parts[focus] * 10 + sumParts(c.parts) : sumParts(c.parts);
    return (favor.has(c.skill.id) && gain > 0 ? gain * AUTO_FAVOR_RATE : gain) - c.cost - c.mp * 0.01;
  };
  let best = pool.reduce((a, b) => score(b) > score(a) ? b : a);
  if (best.skill.id === 0) {
    const gainOf = (c) => score(c) + c.cost;
    const blast = pool.filter((c) => c.skill.self?.faint && c.skill.self.condition !== "miss" && gainOf(c) > 0);
    if (blast.length) best = blast.reduce((a, b) => gainOf(b) > gainOf(a) ? b : a);
  }
  if (best.skill === DEFEND_PSEUDO) return { actor: actor.key, type: "defend" };
  return best.skill.id === 0 ? { actor: actor.key, type: "fight", target: best.target } : { actor: actor.key, type: "skill", skillId: best.skill.id, target: best.target };
}
function enemyExp(e, ranks = DEFAULT_RANK_TABLE) {
  return BATTLE.baseExp * Math.pow(BATTLE.expGrowth, e.level - 1) * getRank(e.rank, ranks).exp_rate * e.expMultiplier;
}
function battleExp(s, ranks = DEFAULT_RANK_TABLE) {
  const total = s.fighters.filter((f) => f.side === "enemy").reduce((sum, e) => sum + enemyExp(e, ranks), 0);
  const field = s.fighters.filter((f) => f.side === "ally" && f.onField && !f.fainted && f.monsterId);
  const reserves = s.fighters.filter((f) => f.side === "ally" && !f.onField && !f.fainted && f.monsterId);
  if (field.length === 0) return [];
  const share = Math.floor(total);
  return [
    // パッシブ特技の経験値の倍率は、持っているモンスター本人だけにかかる
    ...field.map((f) => ({ monster_id: f.monsterId, amount: Math.floor(share * (f.expRate ?? 1)) })),
    ...reserves.map((f) => ({ monster_id: f.monsterId, amount: Math.floor(share * BATTLE.standbyExpRate * (f.expRate ?? 1)) }))
  ];
}
function partyState(s) {
  return Object.fromEntries(
    s.fighters.filter((f) => f.side === "ally" && f.monsterId).map((f) => [f.monsterId, { hp: f.hp, mp: f.mp }])
  );
}

// src/lib/game/db.ts
function check(res) {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
function one(res) {
  const data = check(res);
  if (data === null || data === void 0) throw new Error("データが見つかりません");
  return data;
}
function rows(res) {
  return check(res) ?? [];
}

// src/lib/game/skill-defs.ts
function toSkillDefs(r) {
  const symbols = new Map(r.symbols.map((x) => [x.id, x]));
  const rates = (r2) => ({
    ...r2.power_rate != null && Number(r2.power_rate) !== 100 ? { powerRate: Number(r2.power_rate) } : {},
    ...r2.chance_rate != null && Number(r2.chance_rate) !== 100 ? { chanceRate: Number(r2.chance_rate) } : {}
  });
  const gambleOf = (s) => {
    const g = r.gamble.filter((r2) => r2.skill_id === s.id);
    if (s.gamble_kind === "dice") {
      return {
        kind: "dice",
        faces: g.filter((r2) => r2.kind === "face" && r2.face).map((r2) => ({ face: r2.face, weight: Number(r2.weight), skillId: r2.result_skill_id, ...rates(r2), ...r2.locked && r2.result_skill_id ? { locked: true } : {} }))
      };
    }
    if (s.gamble_kind === "slot") {
      return {
        kind: "slot",
        reels: s.slot_reels,
        speed: Number(s.slot_speed),
        powerRate: Number(s.slot_power_rate),
        chanceRate: Number(s.slot_chance_rate),
        symbols: g.filter((r2) => r2.kind === "symbol" && r2.symbol_id && symbols.has(r2.symbol_id)).map((r2) => {
          const sym = symbols.get(r2.symbol_id);
          return { id: sym.id, name: sym.name, label: sym.label, color: sym.color, ...sym.image_path ? { imagePath: sym.image_path } : {}, count: r2.count ?? 1, skillId: r2.result_skill_id, ...rates(r2) };
        }),
        miss: g.filter((r2) => r2.kind === "miss" && r2.result_skill_id).map((r2) => ({ skillId: r2.result_skill_id, weight: Number(r2.weight) }))
      };
    }
    return null;
  };
  return r.skills.map((s) => ({
    id: s.id,
    name: s.name ?? "特技",
    category: s.category,
    attack_stat: s.attack_stat,
    defense_stat: s.defense_stat,
    power: Number(s.power),
    mp_cost: s.mp_cost,
    target: s.target,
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
    revive: s.category === "heal" && s.revive_chance != null && (s.target === "ally" || s.target === "all_allies") ? { chance: Number(s.revive_chance), hpPercent: Number(s.revive_hp_percent) } : null,
    effects: r.effects.filter((e) => e.skill_id === s.id && !e.to_self).map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) })),
    buffs: r.buffs.filter((b) => b.skill_id === s.id && !b.to_self).map(toSkillBuff),
    // 使った本人（自分）への効果
    ...selfEffectsOf(s, r.effects.filter((e) => e.skill_id === s.id && e.to_self), r.buffs.filter((b) => b.skill_id === s.id && b.to_self))
  }));
}
function toStatCurve(v) {
  if (!Array.isArray(v)) return null;
  const curve = v.map((c) => ({ from: Number(c?.from), to: Number(c?.to), min: Number(c?.min), max: Number(c?.max) })).filter((c) => [c.from, c.to, c.min, c.max].every(Number.isFinite) && c.to > c.from);
  return curve.length > 0 ? curve : null;
}
function toStatusBonus(v) {
  if (!Array.isArray(v)) return null;
  const list = v.map((b) => ({ statusId: Number(b?.status_effect_id), percent: Number(b?.percent) })).filter((b) => Number.isInteger(b.statusId) && Number.isFinite(b.percent) && b.percent >= 0);
  return list.length > 0 ? list : null;
}
function toSkillBuff(b) {
  return b.kind === "cure" ? { kind: "cure", stats: b.stats ?? [], statuses: (b.status_ids ?? []).map(Number), chance: Number(b.chance) } : {
    kind: "stat_up",
    stat: b.stat,
    percent: Number(b.percent),
    turnsMin: b.turns_min ?? 1,
    turnsMax: b.turns_max ?? b.turns_min ?? 1,
    chance: Number(b.chance)
  };
}
var toSkillBuffs = (list) => Array.isArray(list) ? list.map(toSkillBuff) : [];
function selfEffectsOf(s, effects, buffs) {
  const hpPercent = s.self_hp_percent === null ? null : Number(s.self_hp_percent);
  if (!s.self_faint && !hpPercent && effects.length === 0 && buffs.length === 0) return {};
  return {
    self: {
      condition: s.self_condition ?? "always",
      faint: s.self_faint,
      hpPercent,
      effects: effects.map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) })),
      buffs: buffs.map(toSkillBuff)
    }
  };
}
function toStatusEffectDef(e) {
  const noResist = e.has_resist === false ? { hasResist: false } : {};
  if (e.effect_type === "stat_down")
    return { id: e.id, name: e.name, effect_type: "stat_down", stat: e.stat, stages: e.stages, ...noResist };
  return {
    ...noResist,
    id: e.id,
    name: e.name,
    effect_type: e.effect_type,
    turnsMin: e.turns_min ?? void 0,
    turnsMax: e.turns_max ?? void 0,
    value: e.value == null ? void 0 : Number(e.value),
    chance: e.chance == null ? void 0 : Number(e.chance),
    ...e.effect_type === "type_seal" ? { skillTypeId: e.skill_type_id ?? null } : {},
    // 被ダメージ増減: 受ける攻撃の属性・タイプ（指定があるときだけ）
    ...e.effect_type === "damage_taken" && e.skill_type_id != null ? { skillTypeId: e.skill_type_id } : {},
    ...e.effect_type === "damage_taken" && e.element_id != null ? { elementId: e.element_id } : {},
    ...e.effect_type === "barrier" ? { barrierKind: e.barrier_kind ?? null, skillTypeId: e.skill_type_id ?? null } : {},
    ...e.effect_type === "endure" ? { triggerStatusIds: e.trigger_status_ids ?? [], triggerBuffs: toSkillBuffs(e.trigger_buffs ?? []) } : {}
  };
}

// src/lib/game/items.ts
function battleItemEffect(row) {
  const value = Number(row.effect_value ?? 0);
  const target = row.effect_target === "all" ? "all" : "one";
  switch (row.effect_type) {
    case "recruit_boost":
      return { kind: "recruit_boost", multiplier: value };
    case "heal_hp":
    case "heal_mp":
      return { kind: row.effect_type, amount: value, mode: row.effect_mode === "percent" ? "percent" : "fixed", target };
    case "stat_up":
      if (!row.effect_stat || !row.effect_stages || !row.effect_turns) return null;
      return { kind: "stat_up", stat: row.effect_stat, stages: row.effect_stages, turns: row.effect_turns, target };
    case "cure":
      return { kind: "cure", target };
    default:
      return null;
  }
}
function healAmount2(max, value, mode) {
  return mode === "percent" ? Math.floor(max * value / 100) : Math.floor(value);
}

// src/lib/game/growth.ts
var GROWTH = {
  /** Lv1→2 の必要経験値の基準 */
  baseExp: 50,
  /** レベルごとの必要経験値の増加率（1.1 = 毎レベル1割増） */
  expGrowth: 1.1,
  /**
   * 図鑑（Monster_Species）の hp〜spd は「Lv50 の値（目標値）」。そこまでの伸び方:
   *   Lv1 の値   = lv1Flat + 目標値 × lv1Rate（目標値より大きくはならない）
   *   共通の伸び = Lv1 から min(目標値, common) まで、レベルに沿ってまっすぐ伸びる（全種族ほぼ同じペース）
   *   上乗せ     = 目標値 − common のぶん。((Lv−1)/49) ^ extraExponent で後半ほど大きく伸びる
   * 序盤は種族の差が小さく、育つほど個性（目標値の差）がはっきりする。
   * 例（攻撃）: 目標 300 → Lv1 9 / Lv10 62 / Lv30 181、目標 1000 → Lv1 20 / Lv10 95 / Lv30 430
   */
  statGrowth: {
    hp: { lv1Flat: 10, lv1Rate: 0.02, common: 400 },
    mp: { lv1Flat: 5, lv1Rate: 0.03, common: 100 },
    atk: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
    def: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
    int: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
    spd: { lv1Flat: 5, lv1Rate: 0.015, common: 300 }
  },
  /** 上乗せ（目標値 − common）の伸び方の指数。大きいほど後半に寄る */
  extraExponent: 2,
  /** 1 レベルごとに必ず伸びる最低量（序盤に伸びないレベルができないように） */
  minGrowthPerLevel: 1,
  /** 基礎ステータスの成長が止まるレベル */
  growthStopLevel: 50,
  /** 成長が止まった後、1レベルごとに得られる LP */
  limitPointsPerLevel: 5,
  /** LP を振るときの最初の消費量 */
  allocationBaseCost: 5,
  /** 何回振るごとに消費量が増えるか */
  allocationCostStepEvery: 10,
  /** 消費量の増え幅 */
  allocationCostStep: 5,
  /** 1回振ったときの上昇量 */
  allocationGain: { hp: 10, mp: 5, atk: 1, def: 1, int: 1, spd: 1 },
  /** 標準のレベル上限 */
  defaultLevelCap: 99
};
function lv1Of(stat, target) {
  const { lv1Flat, lv1Rate } = GROWTH.statGrowth[stat];
  const v = Math.min(Math.floor(lv1Flat + target * lv1Rate), target);
  return stat === "hp" ? Math.max(1, v) : Math.max(0, v);
}
var ARENA_LEVEL = 50;
var STATS2 = ["hp", "mp", "atk", "def", "int", "spd"];
function toBonusMap(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const stat of STATS2) {
    const v = Number(value[stat]);
    if (Number.isFinite(v) && v !== 0) result[stat] = v;
  }
  return result;
}
function statsAt(species, monster, ranks = DEFAULT_RANK_TABLE) {
  const rankRate = growthRateOf(species.rank, ranks);
  const growthBonus = toBonusMap(monster.growth_bonus);
  const statBonus = toBonusMap(monster.stat_bonus);
  const grownLevels = Math.min(monster.level, GROWTH.growthStopLevel) - 1;
  const result = {};
  const t = grownLevels / (GROWTH.growthStopLevel - 1);
  for (const stat of STATS2) {
    const target = species[stat] ?? 0;
    const lv1 = lv1Of(stat, target);
    const commonEnd = Math.max(lv1, Math.min(target, GROWTH.statGrowth[stat].common));
    const total = ((commonEnd - lv1) * t + Math.max(0, target - commonEnd) * Math.pow(t, GROWTH.extraExponent)) * rankRate * (1 + (growthBonus[stat] ?? 0));
    const growth = Math.max(Math.floor(total + 1e-9), GROWTH.minGrowthPerLevel * grownLevels);
    const bonus = monster[`alloc_${stat}`] * GROWTH.allocationGain[stat] + Math.floor(statBonus[stat] ?? 0);
    result[stat] = lv1 + growth + bonus;
  }
  return result;
}

// src/lib/game/size.ts
var PARTY_SIZE_LIMIT = 4;
var sizeOf2 = (species) => Math.max(1, Number(species.size ?? 1));
function applySizeRates(stats, size, rules) {
  const rule = rules instanceof Map ? rules.get(size) : rules.find((r) => r.size === size);
  if (!rule) return stats;
  const result = { ...stats };
  for (const stat of STATS2) {
    result[stat] = Math.max(stat === "hp" ? 1 : 0, Math.floor(stats[stat] * Number(rule[`${stat}_rate`] ?? 1)));
  }
  return result;
}
async function loadSizeRules(supabase) {
  const { data, error } = await supabase.from("Size_Rules").select("*");
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r) => [r.size, { ...r, hp_rate: Number(r.hp_rate), mp_rate: Number(r.mp_rate), atk_rate: Number(r.atk_rate), def_rate: Number(r.def_rate), int_rate: Number(r.int_rate), spd_rate: Number(r.spd_rate) }]));
}
async function placeInBattleIfRoom(supabase, userId, monsterId) {
  const { data, error } = await supabase.from("Player_Monsters").select("id, party_slot, species:Monster_Species(size)").eq("owner_id", userId).not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  const { data: me, error: meError } = await supabase.from("Player_Monsters").select("species:Monster_Species(size)").eq("id", monsterId).single();
  if (meError) throw new Error(meError.message);
  const party = (data ?? []).map((m) => ({ slot: m.party_slot, size: sizeOf2(m.species ?? {}) }));
  const used = new Set(party.map((m) => m.slot));
  const free = [1, 2, 3, 4].find((s) => !used.has(s));
  if (!free || groupSize(party, true) + sizeOf2(me.species ?? {}) > PARTY_SIZE_LIMIT) return;
  const res = await supabase.from("Player_Monsters").update({ party_slot: free }).eq("id", monsterId);
  if (res.error) throw new Error(res.error.message);
}
function groupSize(members, battle) {
  return members.filter((m) => m.slot !== null && m.slot <= 4 === battle).reduce((sum, m) => sum + m.size, 0);
}

// src/lib/game/explore.ts
function pickWeighted(items, random) {
  const total = items.reduce((sum, i) => sum + Number(i.weight), 0);
  if (items.length === 0 || total <= 0) return null;
  let r = random() * total;
  for (const item of items) {
    r -= Number(item.weight);
    if (r < 0) return item;
  }
  return items[items.length - 1];
}
function randomInt(min, max, random) {
  return min + Math.floor(random() * (max - min + 1));
}
function rollSquareEvent(square, random) {
  let r = random() * 100;
  const table = [
    ["monster", Number(square.monster_rate)],
    ["item", Number(square.item_rate)],
    ["chest", Number(square.chest_rate)],
    ["choice", Number(square.choice_rate)]
  ];
  for (const [event, rate] of table) {
    r -= rate;
    if (r < 0) return event;
  }
  return "nothing";
}
function rollEnemies(area, random) {
  const count = randomInt(area.min_enemies, area.max_enemies, random);
  const enemies = [];
  let load = 0;
  for (let i = 0; i < count; i++) {
    const e = pickWeighted(area.encounters.filter((x) => load + sizeOf2(x) <= PARTY_SIZE_LIMIT), random);
    if (!e) break;
    load += sizeOf2(e);
    enemies.push({
      id: `e${i + 1}`,
      species_id: e.species_id,
      level: randomInt(e.min_level, e.max_level, random),
      isBoss: false
    });
  }
  return enemies;
}
function rollHouseEnemies(area, random) {
  const enemies = [];
  let load = 0;
  for (let i = 0; i < PARTY_SIZE_LIMIT; i++) {
    const e = pickWeighted((area.eventEncounters ?? []).filter((x) => load + sizeOf2(x) <= PARTY_SIZE_LIMIT), random);
    if (!e) break;
    load += sizeOf2(e);
    enemies.push({ id: `e${i + 1}`, species_id: e.species_id, level: randomInt(e.min_level, e.max_level, random), isBoss: false });
  }
  return enemies;
}
function rollEventLoot(area, kind, random, routeId = null) {
  return rollEventLootRow(area, kind, random, routeId)?.gain ?? null;
}
function rollEventLootRow(area, kind, random, routeId = null) {
  const row = pickWeighted(
    (area.eventLoot ?? []).filter((l) => l.kind === kind && (kind === "special_chest" || l.route_id === routeId)),
    random
  );
  if (!row) return null;
  return { gain: lootOf(row, random), difficulty: toDifficulty(row.difficulty) };
}
function lootOf(row, random) {
  const quantity = randomInt(row.min_quantity, row.max_quantity, random);
  return row.item_id !== null ? { item_id: row.item_id, quantity } : { currency_code: row.currency_code, quantity };
}
function usableRoutes(area) {
  return area.routes ?? [];
}
function pickRoutes(area, random) {
  const pool = usableRoutes(area);
  const n = Math.min(Math.max(1, area.routeChoices ?? 2), pool.length);
  const order = pool.map((r) => r.id);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(random() * (order.length - i));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chosen = new Set(order.slice(0, n));
  return pool.filter((r) => chosen.has(r.id)).map((r) => ({ id: r.id, name: r.name, description: r.description }));
}
function planRoute(area, route, position, ctx = {}) {
  const random = ctx.random ?? Math.random;
  const at = position + 1;
  const kind = pickWeighted(route.events.filter((e) => Number(e.weight) > 0), random)?.kind ?? null;
  const done = (event, loot) => ({ advance: true, event, loot, encounter: null, finish: null });
  if (kind === "monster_house") {
    const enemies = rollHouseEnemies(area, random);
    if (enemies.length) {
      return {
        advance: false,
        event: { type: "battle_start", position: at, boss: false, enemies, house: true, route: route.name },
        loot: [],
        encounter: { enemies, boss: false, house: true },
        finish: null
      };
    }
  }
  if (kind === "special_chest" || kind === "monster_house") {
    const gain = rollEventLoot(area, "special_chest", random);
    return done(
      { type: "route", position: at, route: route.name, kind: "special_chest", gain: null, found: !!gain },
      gain ? [{ ...gain, source: "chest", special: true }] : []
    );
  }
  if (kind === "fishing") {
    const hooked = rollEventLootRow(area, "fishing", random, route.id);
    if (!hooked) return done({ type: "route", position: at, route: route.name, kind, gain: null }, []);
    const seed = Math.floor(random() * 2 ** 31);
    const waitMs = FISH_WAIT_MIN + Math.floor(random() * (FISH_WAIT_MAX - FISH_WAIT_MIN));
    return {
      advance: false,
      event: { type: "fishing", position: at, route: route.name, difficulty: hooked.difficulty, seed, waitMs },
      loot: [],
      encounter: null,
      fishing: { route: route.name, gain: hooked.gain, difficulty: hooked.difficulty, seed, waitMs },
      finish: null
    };
  }
  if (kind === "gathering") {
    const miss = Number(area.gatheringMissRate) || 0;
    const gain = random() * 100 < miss ? null : rollEventLoot(area, kind, random, route.id);
    return done({ type: "route", position: at, route: route.name, kind, gain }, gain ? [gain] : []);
  }
  return done({ type: "nothing", position: at, route: route.name }, []);
}
function rollLoot(area, source, random) {
  const row = pickWeighted(area.loot.filter((l) => l.source === source), random);
  if (!row) return null;
  const quantity = randomInt(row.min_quantity, row.max_quantity, random);
  return row.item_id !== null ? { item_id: row.item_id, quantity } : { currency_code: row.currency_code, quantity };
}
function encounter(enemies, position, boss) {
  return {
    advance: false,
    event: { type: "battle_start", position, boss, enemies },
    loot: [],
    encounter: { enemies, boss },
    finish: null
  };
}
function planStep(area, position, ctx = {}) {
  const random = ctx.random ?? Math.random;
  const squares = [...area.squares].sort((a, b) => a.position - b.position);
  if (position >= squares.length) {
    let load = 0;
    const enemies = [...area.bosses].sort((a, b) => a.slot - b.slot).filter((b) => {
      if (load + sizeOf2(b) > PARTY_SIZE_LIMIT) return false;
      load += sizeOf2(b);
      return true;
    }).map((b) => ({
      id: `boss${b.slot}`,
      species_id: b.species_id,
      level: b.level,
      isBoss: true,
      ...b.skill_ids?.length ? { skill_ids: b.skill_ids } : {},
      ...b.lines?.length ? { lines: b.lines } : {},
      ...b.pattern ? { pattern: b.pattern } : {}
    }));
    if (enemies.length === 0) {
      return {
        advance: false,
        event: { type: "nothing", position: squares.length + 1 },
        loot: [],
        encounter: null,
        finish: "cleared"
      };
    }
    return encounter(enemies, squares.length + 1, true);
  }
  const square = squares[position];
  const event = rollSquareEvent(square, random);
  switch (event) {
    case "monster": {
      const enemies = rollEnemies(area, random);
      if (enemies.length === 0) break;
      return encounter(enemies, square.position, false);
    }
    case "item":
    case "chest": {
      const source = event === "item" ? "field" : "chest";
      const gain = rollLoot(area, source, random);
      if (source === "chest") {
        return {
          advance: true,
          event: { type: "loot", source, position: square.position, gain: null, found: !!gain },
          loot: gain ? [{ ...gain, source: "chest" }] : [],
          encounter: null,
          finish: null
        };
      }
      return {
        advance: true,
        event: { type: "loot", source, position: square.position, gain },
        loot: gain ? [gain] : [],
        encounter: null,
        finish: null
      };
    }
    case "choice": {
      const routes = pickRoutes(area, random);
      if (!routes.length) break;
      return {
        advance: false,
        event: { type: "choice_offer", position: square.position, routes },
        loot: [],
        encounter: null,
        choice: routes,
        finish: null
      };
    }
  }
  return {
    advance: true,
    event: { type: "nothing", position: square.position },
    loot: [],
    encounter: null,
    finish: null
  };
}

// src/lib/game/recruit.ts
var RECRUIT = {
  /** 同じ種族を持っているときの倍率 */
  ownedMultiplier: 0.5,
  /** 仲間になったときのレベルの上限 */
  maxJoinLevel: 50
};
function recruitProbability(candidate, ownedSpeciesIds, ranks = DEFAULT_RANK_TABLE) {
  if (candidate.isBoss) return 0;
  let p = getRank(candidate.rank, ranks).recruit_rate;
  if (ownedSpeciesIds.has(candidate.speciesId)) p *= RECRUIT.ownedMultiplier;
  for (const m of candidate.itemMultipliers ?? []) p *= m;
  return Math.min(p, 1);
}
function resolveRecruit(candidates, ownedSpeciesIds, options = {}) {
  const random = options.random ?? Math.random;
  const ranks = options.ranks ?? DEFAULT_RANK_TABLE;
  const chances = candidates.map((c) => ({
    id: c.id,
    probability: recruitProbability(c, ownedSpeciesIds, ranks)
  }));
  const hits = candidates.filter((_, i) => random() < chances[i].probability);
  if (hits.length === 0) return { chances, joined: null };
  const probOf = (id) => chances.find((c) => c.id === id).probability;
  const rarityOf = (c) => getRank(c.rank, ranks).recruit_rate;
  const rarest = Math.min(...hits.map(rarityOf));
  const rare = hits.filter((h) => rarityOf(h) === rarest);
  const best = Math.max(...rare.map((h) => probOf(h.id)));
  const pool = rare.filter((h) => probOf(h.id) === best);
  const chosen = pool[Math.floor(random() * pool.length)];
  return {
    chances,
    joined: {
      id: chosen.id,
      speciesId: chosen.speciesId,
      level: Math.min(chosen.level, RECRUIT.maxJoinLevel)
    }
  };
}

// src/lib/game/drops.ts
function rollDrops(enemies, drops, random = Math.random, rate = 1) {
  const out = /* @__PURE__ */ new Map();
  for (const e of enemies) {
    for (const d of drops) {
      if (d.species_id !== e.speciesId) continue;
      if (random() * 100 >= Math.min(100, Number(d.chance) * Math.max(0, rate))) continue;
      const min = Math.max(1, d.min_quantity);
      const max = Math.max(min, d.max_quantity);
      const quantity = min + Math.floor(random() * (max - min + 1));
      const g = out.get(d.item_id) ?? { item_id: d.item_id, quantity: 0, from: [], speciesIds: [], rare: false };
      g.quantity += quantity;
      if (!g.from.includes(e.name)) g.from.push(e.name);
      if (!g.speciesIds.includes(e.speciesId)) g.speciesIds.push(e.speciesId);
      if (d.rarity === "rare") g.rare = true;
      out.set(d.item_id, g);
    }
  }
  return [...out.values()];
}

// src/lib/game/dish.ts
var EFFECT_COLUMNS = "effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance";
async function loadDish(supabase, itemId) {
  if (!itemId) return null;
  const [item, effects] = await Promise.all([
    supabase.from("Items").select("id, name, effect_type, dish_recruit_percent").eq("id", itemId).maybeSingle(),
    supabase.from("Dish_Effects").select(EFFECT_COLUMNS).eq("item_id", itemId).order("sort_order")
  ]);
  if (item.error) throw new Error(item.error.message);
  if (effects.error) throw new Error(effects.error.message);
  if (!item.data || item.data.effect_type !== "dish") return null;
  return {
    id: item.data.id,
    name: item.data.name,
    effects: (effects.data ?? []).map((e) => ({ ...e, skill_id: 0 })),
    recruitPercent: Number(item.data.dish_recruit_percent ?? 0)
  };
}
async function loadExpeditionDish(supabase, expeditionId) {
  if (!expeditionId) return null;
  const { data, error } = await supabase.from("Expeditions").select("dish_item_id").eq("id", expeditionId).maybeSingle();
  if (error) throw new Error(error.message);
  return loadDish(supabase, data?.dish_item_id);
}
var dishRecruitMultiplier = (dish) => dish && dish.recruitPercent > 0 ? 1 + dish.recruitPercent / 100 : 1;

// src/lib/game/battle-server.ts
var NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
async function loadSpeciesData(supabase, speciesIds) {
  const [species, statusRes, elementOverrides, matchups, typeRes] = await Promise.all([
    supabase.from("Monster_Species").select("*").in("id", speciesIds),
    supabase.from("Species_Status_Resistances").select("species_id, status_effect_id, level").in("species_id", speciesIds),
    supabase.from("Species_Element_Resistances").select("species_id, element_id, level").in("species_id", speciesIds),
    supabase.from("Element_Matchups").select("attack_element_id, defense_element_id, level"),
    supabase.from("Species_Type_Resistances").select("species_id, skill_type_id, level").in("species_id", speciesIds)
  ]);
  const byId = new Map(rows(species).map((s) => [s.id, s]));
  const elementResist = (s) => speciesElementResist(s, rows(matchups), rows(elementOverrides));
  const statusResist = (id) => Object.fromEntries(
    rows(statusRes).filter((r) => r.species_id === id).map((r) => [String(r.status_effect_id), r.level])
  );
  const typeResist = (id) => Object.fromEntries(rows(typeRes).filter((r) => r.species_id === id).map((r) => [String(r.skill_type_id), r.level]));
  return { byId, elementResist, statusResist, typeResist };
}
async function loadSkillDefs(supabase, skillIds) {
  if (skillIds.length === 0) return [];
  const [skills, effects, buffs, gambleRows, symbolRows] = await Promise.all([
    supabase.from("Skills").select("*").in("id", skillIds),
    supabase.from("Skill_Effects").select("skill_id, status_effect_id, chance, to_self").in("skill_id", skillIds),
    supabase.from("Skill_Buffs").select("*").in("skill_id", skillIds).order("sort_order"),
    supabase.from("Skill_Gamble").select("skill_id, kind, sort_order, face, symbol_id, count, weight, result_skill_id, power_rate, chance_rate, locked").in("skill_id", skillIds).order("sort_order"),
    supabase.from("Slot_Symbols").select("id, name, label, color, image_path")
  ]);
  return toSkillDefs({
    skills: rows(skills),
    effects: rows(effects),
    buffs: rows(buffs),
    gamble: rows(gambleRows),
    symbols: rows(symbolRows)
  });
}
async function loadSkillDefsWithGamble(supabase, skillIds, extraIds) {
  const first = await loadSkillDefs(supabase, skillIds);
  const have = new Set(first.map((s) => s.id));
  const subIds = [
    .../* @__PURE__ */ new Set([
      ...extraIds,
      ...first.flatMap(
        (s) => !s.gamble ? [] : s.gamble.kind === "dice" ? s.gamble.faces.flatMap((f) => f.skillId ? [f.skillId] : []) : [...s.gamble.symbols.flatMap((x) => x.skillId ? [x.skillId] : []), ...s.gamble.miss.map((m) => m.skillId)]
      )
    ])
  ].filter((id) => !have.has(id));
  return subIds.length ? [...first, ...await loadSkillDefs(supabase, subIds)] : first;
}
function distinguishNames(fighters) {
  const counts = /* @__PURE__ */ new Map();
  for (const f of fighters) counts.set(f.name, (counts.get(f.name) ?? 0) + 1);
  const seen = /* @__PURE__ */ new Map();
  for (const f of fighters) {
    if ((counts.get(f.name) ?? 0) > 1) {
      const n = seen.get(f.name) ?? 0;
      seen.set(f.name, n + 1);
      f.name = `${f.name} ${String.fromCharCode(65 + n)}`;
    }
  }
}
function resistsWithOver(f, passives, allElementIds, allStatusIds, allTypeIds) {
  const el = resolvePassiveResist(f.elementResist, passives, "element_resist", allElementIds);
  const st = resolvePassiveResist(f.statusResist, passives, "status_resist", allStatusIds);
  const ty = resolvePassiveResist(f.typeResist ?? {}, passives, "type_resist", allTypeIds);
  const levels = (r) => Object.fromEntries(Object.entries(r).map(([id, x]) => [id, x.level]));
  const overs = (r) => Object.fromEntries(Object.entries(r).flatMap(([id, x]) => x.over > 0 ? [[id, x.over]] : []));
  const over = { element: overs(el), status: overs(st), type: overs(ty) };
  return {
    elementResist: levels(el),
    statusResist: levels(st),
    typeResist: levels(ty),
    ...Object.values(over).some((o) => Object.keys(o).length) ? { resistOver: over } : {}
  };
}
async function buildFighters(supabase, units) {
  const speciesIds = [...new Set(units.map((u) => u.speciesId))];
  const unitSkillsP = loadUnitSkills(
    supabase,
    units.map((u) => ({ key: u.key, monsterId: u.monster?.id ?? null, speciesId: u.speciesId, skillIds: u.skillIds, equipment: u.equipment }))
  );
  const monsterIds = units.flatMap((u) => u.monster ? [u.monster.id] : []);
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
    monsterIds.length ? supabase.from("Monster_Dice_Tables").select("monster_id, skill_id, face, result_skill_id").in("monster_id", monsterIds) : Promise.resolve({ data: [], error: null })
  ]);
  const sideSkills = (side) => new Set(units.filter((u) => u.side === side).flatMap((u) => unitSkills.get(u.key)?.active ?? []));
  const allySkills = sideSkills("ally");
  const enemySkills = sideSkills("enemy");
  const diceTablesOf = (u) => {
    if (!u.monster) return void 0;
    const own = u.side === "ally" ? allySkills : enemySkills;
    const mine = new Set(unitSkills.get(u.key)?.active ?? []);
    const t = {};
    for (const r of rows(diceRows).filter((r2) => r2.monster_id === u.monster.id && mine.has(r2.skill_id) && own.has(r2.result_skill_id))) {
      (t[String(r.skill_id)] ??= {})[String(r.face)] = r.result_skill_id;
    }
    return Object.keys(t).length ? t : void 0;
  };
  const allStatusIds = rows(statusIdRows).map((r) => r.id);
  const allElementIds = rows(elementIdRows).map((r) => r.id);
  const allTypeIds = rows(typeIdRows).map((r) => r.id);
  const ranks = toRankTable(rows(rankRows));
  return units.map((u) => {
    const s = data.byId.get(u.speciesId);
    const base = statsAt(s, u.monster ? { ...u.monster, level: u.level } : { level: u.level, ...NO_ALLOC }, ranks);
    const f = {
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
      size: sizeOf2(s),
      // 自動で行動するときの作戦とオートスイッチ（プレイヤーのモンスターだけ）
      ...u.monster ? { tactic: u.monster.tactic, autoOff: u.monster.auto_off_skills, autoFavor: u.monster.auto_favor_skills } : {},
      stats: applySizeRates(base, sizeOf2(s), sizeRules),
      hp: u.hp,
      mp: u.mp,
      skillIds: [],
      elementResist: data.elementResist(s),
      statusResist: data.statusResist(s.id),
      typeResist: data.typeResist(s.id)
    };
    const k = unitSkills.get(u.key);
    if (!k) return f;
    const passives = [...k.passives, ...u.extraPassives ?? []];
    return {
      ...f,
      skillIds: k.active,
      stats: applyPassiveStats(f.stats, passives),
      ...resistsWithOver(f, passives, allElementIds, allStatusIds, allTypeIds),
      skillMods: skillModsOf(passives),
      expRate: expRateOf(passives),
      // 仲間になりやすくなる: 料理（extraPassives）は全員に付くので数えない（buildBattle で 1 回だけ掛ける）
      ...recruitRateOf(k.passives) !== 1 ? { recruitRate: recruitRateOf(k.passives) } : {},
      multiAction: multiActionOf(passives),
      evasion: evasionOf(passives),
      actionSpeed: actionSpeedOf(passives),
      damageTaken: damageTakenRateOf(passives),
      ...damageTakenByOf(passives).length ? { damageTakenBy: damageTakenByOf(passives) } : {},
      endure: endureStatusOf(passives),
      statusTriggers: statusTriggersOf(passives),
      breaks: breaksOf(passives),
      counters: countersOf(passives),
      passiveSkillIds: k.passive,
      ...gambleModsOf(passives) ? { gambleMods: gambleModsOf(passives) } : {},
      ...diceTablesOf(u) ? { diceTables: diceTablesOf(u) } : {}
    };
  });
}
async function assembleBattle(supabase, allies, foes, opts) {
  const skillIds = [...new Set([...allies, ...foes].flatMap((f) => [...f.skillIds, ...f.passiveSkillIds ?? []]).concat(opts.extraSkillIds ?? []))];
  const [skills, effects, levels, settings] = await Promise.all([
    loadSkillDefsWithGamble(supabase, skillIds, [...allies, ...foes].flatMap((f) => Object.values(f.diceTables ?? {}).flatMap((t) => Object.values(t)))),
    supabase.from("Status_Effects").select("id, name, effect_type, stat, stages, turns_min, turns_max, value, chance, trigger_status_ids, trigger_buffs, has_resist, skill_type_id, element_id, barrier_kind"),
    supabase.from("Resistance_Levels").select("code, name, multiplier, effect"),
    supabase.from("Battle_Settings").select("damage_rate").maybeSingle()
  ]);
  return createBattle({
    // 設定が読めなければ 1 倍（戦闘は始められるように）
    damageRate: settings.data ? Number(settings.data.damage_rate) : void 0,
    allies,
    enemies: foes,
    skills,
    statusEffects: rows(effects).map((e) => toStatusEffectDef(e)),
    resistance: toResistanceTable(rows(levels)),
    boss: opts.boss,
    pvp: opts.pvp,
    manualReplace: opts.manualReplace,
    challengeTurns: opts.challengeTurns ?? void 0
  });
}
function toBossPattern(p) {
  const rules = toBossRules(p.rules ?? []);
  const phases = (p.phases ?? []).map((ph) => ({
    hpPercent: Math.min(100, Math.max(1, Number(ph.hp_percent ?? 50))),
    name: ph.name?.trim() || null,
    text: ph.text?.trim() || null,
    skillIds: ph.skill_ids ? ph.skill_ids.map(Number) : null,
    rules: ph.rules ? toBossRules(ph.rules) : null,
    smart: ph.smart ?? null,
    cleanse: !!ph.cleanse,
    healPercent: Math.min(100, Math.max(0, Number(ph.heal_percent ?? 0))),
    stats: Object.fromEntries(
      ["atk", "def", "int", "spd"].flatMap((k) => ph.stats?.[k] ? [[k, Math.min(1e3, Math.max(-90, Number(ph.stats[k])))]] : [])
    )
  })).sort((a, b) => b.hpPercent - a.hpPercent);
  const slots = [...new Set((p.shield?.slots ?? []).map(Number).filter((n) => n >= 1 && n <= 4))];
  const percent = Math.min(100, Math.max(0, Number(p.shield?.percent ?? 0)));
  const breakPercent = Math.min(100, Math.max(0, Number(p.shield?.break_percent ?? 0)));
  const shield = p.shield && slots.length && (percent > 0 || breakPercent > 0) ? { percent, breakPercent, keys: slots.map((n) => `boss${n}`) } : null;
  const l = p.limit;
  const limit = l && Number(l.turns) >= 1 && (l.mode === "lose" || l.skill_id) ? { turns: Math.min(99, Math.floor(Number(l.turns))), mode: l.mode, skillId: l.mode === "skill" ? Number(l.skill_id) : null, text: l.text?.trim() || null } : null;
  const ids = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const rages = (p.rages ?? []).flatMap((r) => {
    const stats = Object.fromEntries(
      ["atk", "def", "int", "spd"].flatMap((k) => r.stats?.[k] ? [[k, Math.min(1e3, Math.max(-90, Number(r.stats[k])))]] : [])
    );
    const skillId = r.skill_id ? Number(r.skill_id) : null;
    if (!skillId && Object.keys(stats).length === 0) return [];
    return [
      {
        elementIds: ids(r.element_ids),
        typeIds: ids(r.type_ids),
        count: Math.min(99, Math.max(1, Math.floor(Number(r.count ?? 1)))),
        skillId,
        stats,
        max: Math.min(99, Math.max(0, Math.floor(Number(r.max ?? 0)))),
        text: r.text?.trim() || null
      }
    ];
  });
  return p.smart || rules.length || phases.length || shield || limit || rages.length ? {
    smart: !!p.smart,
    rules,
    ...phases.length ? { phases } : {},
    ...shield ? { shield } : {},
    ...limit ? { limit } : {},
    ...rages.length ? { rages } : {}
  } : null;
}
function toBossRules(list) {
  return list.flatMap((r) => {
    if (!r.skill_id) return [];
    const base = { skillId: Number(r.skill_id), charge: !!r.charge, text: r.text?.trim() || null };
    return r.when === "hp" ? [{ when: "hp", hpPercent: Math.min(100, Math.max(1, Number(r.hp_percent ?? 50))), ...base }] : [{ when: "turn", from: Math.max(1, Math.floor(Number(r.from ?? 1))), every: Math.max(0, Math.floor(Number(r.every ?? 0))), ...base }];
  });
}
async function buildBattle(supabase, userId, enemies, boss, carried, dish = null, challengeTurns = null) {
  const manualP = manualReplaceOf(supabase, userId);
  const party = rows(
    await supabase.from("Player_Monsters").select("*").eq("owner_id", userId).not("party_slot", "is", null).order("party_slot")
  );
  if (!party.some((m) => (m.party_slot ?? 99) <= 4)) {
    throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
  }
  const fighters = await buildFighters(supabase, [
    ...party.map((m) => ({
      key: `a${m.party_slot}`,
      side: "ally",
      slot: m.party_slot,
      speciesId: m.species_id,
      level: m.level,
      monster: m,
      hp: carried[m.id]?.hp,
      mp: carried[m.id]?.mp,
      extraPassives: dish?.effects
    })),
    ...enemies.map((e, i) => ({
      key: e.id,
      side: "enemy",
      slot: i + 1,
      speciesId: e.species_id,
      level: e.level,
      monster: null,
      isBoss: e.isBoss,
      ...e.skill_ids?.length ? { skillIds: e.skill_ids } : {}
    }))
  ]);
  const allies = fighters.filter((f) => f.side === "ally");
  const foes = fighters.filter((f) => f.side === "enemy");
  for (const f of foes) if (!f.isBoss) f.name = `野生の${f.name}`;
  distinguishNames(foes);
  distinguishNames(allies);
  const patterns = new Map(enemies.flatMap((e) => e.pattern ? [[e.id, toBossPattern(e.pattern)]] : []));
  const extraSkillIds = [...patterns.values()].flatMap((p) => [
    ...p?.rules.map((r) => r.skillId) ?? [],
    ...(p?.phases ?? []).flatMap((ph) => [...ph.skillIds ?? [], ...(ph.rules ?? []).map((r) => r.skillId)]),
    ...p?.limit?.skillId ? [p.limit.skillId] : [],
    ...(p?.rages ?? []).flatMap((r) => r.skillId ? [r.skillId] : [])
  ]);
  const state = await assembleBattle(supabase, allies, foes, { boss, manualReplace: { ally: await manualP }, challengeTurns, extraSkillIds });
  const lines = enemies.flatMap(
    (e) => (e.lines ?? []).filter((l) => l.text?.trim() && ["start", "hp", "won", "lost"].includes(l.trigger)).map((l) => ({ key: e.id, trigger: l.trigger, hpPercent: l.trigger === "hp" ? Number(l.hp_percent ?? 50) : null, text: l.text.trim() }))
  );
  if (lines.length) state.lines = lines;
  for (const f of state.fighters) {
    const p = patterns.get(f.key);
    if (p) f.pattern = p;
  }
  const recruitRate = dishRecruitMultiplier(dish) * recruitRateOf(dish?.effects ?? []) * state.fighters.filter((f) => f.side === "ally").reduce((r, f) => r * (f.recruitRate ?? 1), 1);
  if (recruitRate !== 1 && !boss) {
    for (const f of state.fighters) if (f.side === "enemy" && !f.isBoss) state.itemBoosts[f.key] = [recruitRate];
  }
  return state;
}
async function arenaFighters(supabase, ownerId, slots, side) {
  const ids = slots.map((s) => s.monster_id);
  const monsters = ids.length ? rows(await supabase.from("Player_Monsters").select("*").eq("owner_id", ownerId).in("id", ids)) : [];
  const units = slots.map((s) => ({ s, m: monsters.find((m) => m.id === s.monster_id) })).filter((x) => !!x.m).sort((a, b) => a.s.slot - b.s.slot).map(({ s, m }) => ({ key: `${side === "ally" ? "a" : "b"}${s.slot}`, side, slot: s.slot, speciesId: m.species_id, level: ARENA_LEVEL, monster: m }));
  if (!units.some((u) => u.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーが 1 体もいません");
  return buildFighters(supabase, units);
}
async function currentArenaSlots(supabase, ownerId) {
  return rows(await supabase.from("Arena_Party").select("slot, monster_id").eq("owner_id", ownerId).order("slot"));
}
function assembleArena(supabase, allies, foes, manualReplace) {
  const all = [...allies, ...foes];
  distinguishNames(all);
  return assembleBattle(supabase, all.filter((f) => f.side === "ally"), all.filter((f) => f.side === "enemy"), {
    boss: false,
    pvp: true,
    manualReplace
  });
}
async function manualReplaceOf(supabase, userId) {
  const { data } = await supabase.from("profiles").select("manual_replace").eq("id", userId).maybeSingle();
  return !!data?.manual_replace;
}
async function buildArenaBattle(supabase, hostId, guestId) {
  const [host, guest, hostManual, guestManual] = await Promise.all([
    currentArenaSlots(supabase, hostId).then((s) => arenaFighters(supabase, hostId, s, "ally")),
    currentArenaSlots(supabase, guestId).then((s) => arenaFighters(supabase, guestId, s, "enemy")),
    manualReplaceOf(supabase, hostId),
    manualReplaceOf(supabase, guestId)
  ]);
  return assembleArena(supabase, host, guest, { ally: hostManual, enemy: guestManual });
}
async function buildArenaSnapshot(supabase, ownerId, slots) {
  const fighters = await arenaFighters(supabase, ownerId, slots, "enemy");
  const ids = fighters.flatMap((f) => f.monsterId ? [f.monsterId] : []);
  const [monsters, equipped] = ids.length ? await Promise.all([
    supabase.from("Player_Monsters").select("*").eq("owner_id", ownerId).in("id", ids),
    supabase.from("Player_Equipments").select("monster_id, equipment_id, plus").in("monster_id", ids)
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  return fighters.map((f) => {
    const monster = rows(monsters).find((m) => m.id === f.monsterId);
    if (!monster) return f;
    return {
      ...f,
      build: {
        monster,
        skillIds: [...f.skillIds, ...f.passiveSkillIds ?? []],
        equipment: rows(equipped).filter((e) => e.monster_id === f.monsterId).map((e) => ({ equipmentId: e.equipment_id, plus: e.plus }))
      }
    };
  });
}
async function refreshArenaSnapshot(supabase, snapshot) {
  const units = snapshot.flatMap(
    (f) => f.build ? [
      {
        key: f.key,
        side: "enemy",
        slot: f.slot,
        speciesId: f.build.monster.species_id,
        level: f.level,
        monster: f.build.monster,
        skillIds: f.build.skillIds,
        equipment: f.build.equipment
      }
    ] : []
  );
  const rebuilt = units.length ? await buildFighters(supabase, units) : [];
  return snapshot.map((f) => {
    const old = { ...f };
    delete old.build;
    return rebuilt.find((r) => r.key === f.key) ?? old;
  });
}
async function buildArenaGhostBattle(supabase, hostId, snapshot) {
  const [host, refreshed] = await Promise.all([
    currentArenaSlots(supabase, hostId).then((s) => arenaFighters(supabase, hostId, s, "ally")),
    refreshArenaSnapshot(supabase, snapshot)
  ]);
  const foes = refreshed.map((f) => ({ ...f, side: "enemy" }));
  return assembleArena(supabase, host, foes, { ally: await manualReplaceOf(supabase, hostId) });
}
async function submitBattleTurn(supabase, userId, battleId, commands, random = Math.random) {
  const battle = one(
    await supabase.from("Battles").select("id, owner_id, status, turn, state, expedition_id").eq("id", battleId).single()
  );
  if (battle.owner_id !== userId) throw new Error("戦闘が見つかりません");
  if (battle.status !== "active") throw new Error("この戦闘はすでに終わっています");
  const state = battle.state;
  let itemId = null;
  const safe = [];
  for (const c of commands) {
    if (c.type !== "item") {
      safe.push(c);
      continue;
    }
    const item = check(
      await supabase.from("Items").select("id, name, usable_in_battle, effect_type, effect_value, effect_mode, effect_target, effect_stat, effect_stages, effect_turns").eq("id", c.itemId).maybeSingle()
    );
    const effect = item?.usable_in_battle ? battleItemEffect(item) : null;
    if (!item || !effect) throw new Error("このアイテムは戦闘では使えません");
    const owned = check(
      await supabase.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", item.id).maybeSingle()
    );
    if (!owned || owned.quantity < 1) throw new Error("アイテムを持っていません");
    if (effect.kind === "recruit_boost" && state.boss) throw new Error("ボスには使えません");
    itemId = item.id;
    safe.push({ actor: c.actor, type: "item", itemId: item.id, itemName: item.name, effect, target: c.target });
  }
  const next = runTurn(state, safe, random);
  if (!next.result) {
    check(
      await supabase.rpc("commit_battle_turn", {
        p_battle_id: battleId,
        p_expected_turn: battle.turn,
        p_state: next,
        p_item_id: itemId
      })
    );
    return { state: next, finished: false, details: {} };
  }
  return finishExpeditionBattle(supabase, userId, battle, next, itemId, random);
}
async function finishExpeditionBattle(supabase, userId, battle, next, itemId, random) {
  const battleId = battle.id;
  const enemies = next.fighters.filter((f) => f.side === "enemy");
  let recruit = null;
  let exp = [];
  if (next.result === "won") {
    const ranks = toRankTable(rows(await supabase.from("Ranks").select("code, exp_rate, recruit_rate")));
    const boost = Number(
      one(await supabase.from("Expeditions").select("exp_multiplier").eq("id", battle.expedition_id).single()).exp_multiplier
    );
    exp = battleExp(next, ranks).map((e) => ({ ...e, amount: Math.floor(e.amount * (boost > 0 ? boost : 1)) }));
    if (!next.boss) {
      const owned = rows(
        await supabase.from("Player_Monsters").select("species_id").eq("owner_id", userId).in("species_id", enemies.map((e) => e.speciesId))
      );
      const r = resolveRecruit(
        enemies.map((e) => ({
          id: e.key,
          speciesId: e.speciesId,
          rank: e.rank,
          level: e.level,
          isBoss: e.isBoss,
          itemMultipliers: next.itemBoosts[e.key] ?? []
        })),
        new Set(owned.map((m) => m.species_id)),
        { ranks, random }
      );
      if (r.joined) recruit = { species_id: r.joined.speciesId, level: r.joined.level };
    }
  }
  let drops = [];
  if (next.result === "won" && !next.challenge) {
    const speciesIds = [...new Set(enemies.map((e) => e.speciesId))];
    const table = rows(
      await supabase.from("Species_Drops").select("species_id, item_id, chance, min_quantity, max_quantity, rarity").in("species_id", speciesIds).order("sort_order")
    );
    const rate = table.length ? await partyDropRate(supabase, userId, (await loadExpeditionDish(supabase, battle.expedition_id))?.effects) : 1;
    const got = rollDrops(enemies.map((e) => ({ speciesId: e.speciesId, name: e.name })), table, random, rate);
    if (got.length) {
      const items = rows(await supabase.from("Items").select("id, name, image_path").in("id", got.map((g) => g.item_id)));
      drops = got.map((g) => {
        const it = items.find((x) => x.id === g.item_id);
        return { ...g, name: it?.name ?? "アイテム", image_path: it?.image_path ?? null };
      });
    }
  }
  const expRow = one(
    await supabase.from("Expeditions").select("position, area_id").eq("id", battle.expedition_id).single()
  );
  const position = expRow.position;
  let houseChest = next.result === "won" && next.house ? await rollHouseChest(supabase, expRow.area_id, random) : null;
  if (houseChest && "currency_code" in houseChest && houseChest.currency_code === "perica") {
    const rate = await partyPericaRate(supabase, userId, (await loadExpeditionDish(supabase, battle.expedition_id))?.effects);
    houseChest = { ...houseChest, quantity: Math.max(1, Math.floor(houseChest.quantity * rate)) };
  }
  const details = check(
    await supabase.rpc("commit_battle_turn", {
      p_battle_id: battleId,
      p_expected_turn: battle.turn,
      p_state: next,
      p_item_id: itemId,
      p_result: next.result ?? void 0,
      p_exp: exp,
      p_party_state: partyState(next),
      p_recruit: recruit,
      p_event: {
        type: "battle_end",
        position: position + 1,
        boss: next.boss,
        outcome: next.result === "won" ? "win" : "lose",
        recruited: recruit,
        ...houseChest ? { houseChest: true } : {},
        ...drops.length ? { drops: drops.map((d) => ({ item_id: d.item_id, quantity: d.quantity })) } : {}
      },
      p_loot: drops.map((d) => ({ item_id: d.item_id, quantity: d.quantity })),
      p_boss: next.boss,
      // ボスに勝ってクリアしたときのクリア報酬に、パッシブ特技のペリーカの倍率をかける
      p_currency_multiplier: next.result === "won" && next.boss ? await partyPericaRate(supabase, userId, (await loadExpeditionDish(supabase, battle.expedition_id))?.effects) : 1
    })
  );
  if (houseChest) {
    check(
      await supabase.from("Treasure_Chests").insert({
        owner_id: userId,
        expedition_id: battle.expedition_id,
        area_id: expRow.area_id,
        item_id: "item_id" in houseChest ? houseChest.item_id : null,
        currency_code: "currency_code" in houseChest ? houseChest.currency_code : null,
        quantity: houseChest.quantity,
        special: true
      })
    );
  }
  if (drops.length) {
    check(
      await supabase.from("Player_Drop_Records").upsert(
        drops.flatMap((d) => d.speciesIds.map((species_id) => ({ owner_id: userId, species_id, item_id: d.item_id }))),
        { onConflict: "owner_id,species_id,item_id", ignoreDuplicates: true }
      )
    );
  }
  let challenge = null;
  if (next.challenge) {
    const area = one(await supabase.from("Expeditions").select("area_id").eq("id", battle.expedition_id).single()).area_id;
    const party = next.fighters.filter((f) => f.side === "ally" && f.monsterId).sort((a, b) => a.slot - b.slot).map((f) => ({ name: f.name, species_id: f.speciesId, level: f.level, image_path: f.imagePath ?? null }));
    challenge = check(
      await supabase.rpc("record_challenge_score", {
        p_owner_id: userId,
        p_area_id: area,
        p_damage: next.challenge.damage,
        p_party: party
      })
    );
  }
  return { state: next, finished: true, details: { ...details, exp, recruit, challenge, houseChest: !!houseChest, drops } };
}
async function rollHouseChest(supabase, areaId, random) {
  const loot = rows(
    await supabase.from("Area_Event_Loot").select("kind, item_id, currency_code, weight, min_quantity, max_quantity").eq("area_id", areaId).eq("kind", "special_chest")
  );
  return rollEventLoot({ eventLoot: loot }, "special_chest", random);
}
async function winExpeditionBattle(supabase, userId, battleId, random = Math.random) {
  const battle = one(
    await supabase.from("Battles").select("id, owner_id, status, turn, state, expedition_id").eq("id", battleId).single()
  );
  if (battle.owner_id !== userId) throw new Error("戦闘が見つかりません");
  if (battle.status !== "active") throw new Error("この戦闘はすでに終わっています");
  const state = battle.state;
  const next = {
    ...state,
    result: "won",
    fighters: state.fighters.map((f) => f.side === "enemy" ? { ...f, hp: 0, fainted: true } : f)
  };
  return finishExpeditionBattle(supabase, userId, battle, next, null, random);
}
async function fleeFromBattle(supabase, userId, battleId) {
  const battle = one(
    await supabase.from("Battles").select("id, owner_id, status, turn, state, expedition_id").eq("id", battleId).single()
  );
  if (battle.owner_id !== userId) throw new Error("戦闘が見つかりません");
  if (battle.status !== "active") throw new Error("この戦闘はすでに終わっています");
  const expedition = one(
    await supabase.from("Expeditions").select("position, area:Areas(is_tutorial)").eq("id", battle.expedition_id).single()
  );
  if (expedition.area?.is_tutorial) throw new Error("チュートリアルの戦闘からは逃げられません");
  const next = fleeBattle(battle.state);
  const details = check(
    await supabase.rpc("commit_battle_turn", {
      p_battle_id: battleId,
      p_expected_turn: battle.turn,
      p_state: next,
      p_result: "fled",
      p_event: {
        type: "battle_end",
        position: expedition.position + 1,
        boss: next.boss,
        outcome: "flee",
        recruited: null
      },
      p_boss: next.boss
    })
  );
  return { state: next, finished: true, details: { ...details, exp: [], recruit: null } };
}

// src/lib/game/expedition.ts
async function loadAreaConfig(supabase, areaId) {
  const [areaRow, squares, encounters, loot, bosses, routes, eventEncounters, eventLoot] = await Promise.all([
    supabase.from("Areas").select("id, min_enemies, max_enemies, is_active, is_tutorial, challenge_turns, route_choices, fishing_miss_rate, gathering_miss_rate").eq("id", areaId).single(),
    supabase.from("Area_Squares").select("position, monster_rate, item_rate, chest_rate, choice_rate").eq("area_id", areaId),
    supabase.from("Area_Encounters").select("species_id, weight, min_level, max_level, species:Monster_Species(size)").eq("area_id", areaId),
    supabase.from("Area_Loot").select("source, item_id, currency_code, weight, min_quantity, max_quantity").eq("area_id", areaId),
    supabase.from("Area_Bosses").select("slot, species_id, level, skill_ids, lines, pattern, species:Monster_Species(size)").eq("area_id", areaId),
    supabase.from("Area_Routes").select("id, name, description, events").eq("area_id", areaId).order("sort_order"),
    supabase.from("Area_Event_Encounters").select("species_id, weight, min_level, max_level, species:Monster_Species(size)").eq("area_id", areaId),
    supabase.from("Area_Event_Loot").select("kind, route_id, item_id, currency_code, weight, min_quantity, max_quantity, difficulty").eq("area_id", areaId)
  ]);
  const area = one(areaRow);
  if (!area.is_active && !area.is_tutorial) throw new Error("このエリアは現在探索できません");
  return {
    id: area.id,
    isTutorial: area.is_tutorial,
    challengeTurns: area.challenge_turns,
    min_enemies: area.min_enemies,
    max_enemies: area.max_enemies,
    squares: rows(squares),
    encounters: rows(encounters).map(({ species, ...e }) => ({ ...e, size: species?.size ?? null })),
    loot: rows(loot),
    routes: rows(routes).map((r) => ({ ...r, events: Array.isArray(r.events) ? r.events : [] })),
    routeChoices: area.route_choices,
    eventEncounters: rows(eventEncounters).map(({ species, ...e }) => ({ ...e, size: species?.size ?? null })),
    eventLoot: rows(eventLoot),
    fishingMissRate: Number(area.fishing_miss_rate),
    gatheringMissRate: Number(area.gathering_miss_rate),
    bosses: rows(bosses).map(({ species, lines, pattern, ...b }) => ({
      ...b,
      size: species?.size ?? null,
      lines: Array.isArray(lines) ? lines : null,
      pattern: pattern && typeof pattern === "object" && !Array.isArray(pattern) ? pattern : null
    }))
  };
}
async function startExpedition(supabase, userId, areaId) {
  const active = check(
    await supabase.from("Expeditions").select("id, area_id").eq("owner_id", userId).eq("status", "exploring").maybeSingle()
  );
  if (active) return { expeditionId: active.id, resumed: true };
  const area = await loadAreaConfig(supabase, areaId);
  if (area.isTutorial) throw new Error("このエリアはチュートリアル専用です");
  const id = check(await supabase.rpc("create_expedition", { p_owner_id: userId, p_area_id: areaId }));
  return { expeditionId: id, resumed: false };
}
async function loadExpedition(supabase, userId, expeditionId) {
  const exp = one(
    await supabase.from("Expeditions").select("id, owner_id, area_id, status, position, battle_id, party_state, dish_item_id, pending_choice").eq("id", expeditionId).single()
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中です");
  return exp;
}
function pendingOf(exp) {
  const p = exp.pending_choice;
  return p && p.at === exp.position && Array.isArray(p.routes) ? p : null;
}
function offerOf(area, pending) {
  return pending.routes.flatMap((id) => {
    const r = (area.routes ?? []).find((x) => x.id === id);
    return r ? [{ id: r.id, name: r.name, description: r.description }] : [];
  });
}
async function advanceExpedition(supabase, userId, expeditionId, options = {}) {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  const area = await loadAreaConfig(supabase, exp.area_id);
  const fishing = await loadFishing(supabase, exp);
  if (fishing) {
    const elapsed = Date.now() - fishing.issuedAt;
    if (!fishing.hookedAt && elapsed < fishing.waitMs) {
      return {
        event: {
          type: "fishing",
          position: exp.position + 1,
          route: fishing.route,
          difficulty: fishing.difficulty,
          seed: fishing.seed,
          waitMs: fishing.waitMs - elapsed
        },
        finish: null,
        position: exp.position,
        totalSquares: area.squares.length,
        battleId: null
      };
    }
    return resolveFishing(supabase, userId, exp, area, fishing, fishing.hookedAt ? "escaped" : "late");
  }
  const pending = pendingOf(exp);
  if (pending) {
    const routes = offerOf(area, pending);
    if (routes.length) {
      return {
        event: { type: "choice_offer", position: exp.position + 1, routes },
        finish: null,
        position: exp.position,
        totalSquares: area.squares.length,
        battleId: null
      };
    }
  }
  const plan = planStep(area, exp.position, { random: options.random });
  if (plan.choice) {
    const saved = { at: exp.position, routes: plan.choice.map((r) => r.id) };
    const { data, error } = await supabase.from("Expeditions").update({ pending_choice: saved }).eq("id", expeditionId).eq("status", "exploring").eq("position", exp.position).is("battle_id", null).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("探索の状態が変わっています。もう一度読み込んでください");
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId: null };
  }
  if (plan.encounter && area.isTutorial) {
    const profile = one(await supabase.from("profiles").select("starter_chosen").eq("id", userId).single());
    if (!profile.starter_chosen) {
      return {
        event: { type: "need_starter", position: exp.position + 1 },
        finish: null,
        position: exp.position,
        totalSquares: area.squares.length,
        battleId: null
      };
    }
  }
  return executePlan(supabase, userId, exp, area, plan);
}
async function chooseRoute(supabase, userId, expeditionId, routeId, options = {}) {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  const pending = pendingOf(exp);
  if (!pending) throw new Error("いまは道を選べません");
  if (!pending.routes.includes(routeId)) throw new Error("その道は選べません");
  const area = await loadAreaConfig(supabase, exp.area_id);
  const route = (area.routes ?? []).find((r) => r.id === routeId);
  if (!route) throw new Error("その道は選べません");
  const plan = planRoute(area, route, exp.position, { random: options.random });
  if (plan.fishing) {
    const data = { ...plan.fishing, issuedAt: Date.now(), hookedAt: null };
    check(await supabase.from("Expedition_Fishing").upsert({ expedition_id: expeditionId, at: exp.position, data }));
    check(await supabase.from("Expeditions").update({ pending_choice: null }).eq("id", expeditionId));
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId: null };
  }
  const result = await executePlan(supabase, userId, exp, area, plan);
  check(await supabase.from("Expeditions").update({ pending_choice: null }).eq("id", expeditionId));
  return result;
}
var FISH_EARLY_TOLERANCE = 250;
var FISH_LATE_TOLERANCE = 5e3;
async function loadFishing(supabase, exp) {
  const row = check(await supabase.from("Expedition_Fishing").select("at, data").eq("expedition_id", exp.id).maybeSingle());
  if (!row || row.at !== exp.position) return null;
  const d = row.data;
  return { ...d, difficulty: toDifficulty(d.difficulty) };
}
async function resolveFishing(supabase, userId, exp, area, fishing, fail) {
  const plan = {
    advance: true,
    event: {
      type: "route",
      position: exp.position + 1,
      route: fishing.route,
      kind: "fishing",
      gain: fail ? null : fishing.gain,
      ...fail ? { fail } : {}
    },
    loot: fail ? [] : [fishing.gain],
    encounter: null,
    finish: null
  };
  const result = await executePlan(supabase, userId, exp, area, plan);
  check(await supabase.from("Expedition_Fishing").delete().eq("expedition_id", exp.id));
  return result;
}
async function loadFishingFor(supabase, userId, expeditionId) {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  const fishing = await loadFishing(supabase, exp);
  if (!fishing) throw new Error("いまは釣りをしていません");
  return { exp, fishing };
}
async function hookFish(supabase, userId, expeditionId, reactionMs) {
  const { exp, fishing } = await loadFishingFor(supabase, userId, expeditionId);
  if (fishing.hookedAt) throw new Error("もう合わせています");
  const area = await loadAreaConfig(supabase, exp.area_id);
  const level = FISH_LEVELS[fishing.difficulty];
  const elapsed = Date.now() - fishing.issuedAt;
  const reaction = Number.isFinite(reactionMs) ? reactionMs : Infinity;
  let fail = null;
  if (reaction < 0 || elapsed < fishing.waitMs + Math.max(0, reaction) - FISH_EARLY_TOLERANCE) fail = "early";
  else if (reaction > level.hookMs || elapsed > fishing.waitMs + level.hookMs + FISH_LATE_TOLERANCE) fail = "late";
  if (fail || !level.fight) return { fight: false, result: await resolveFishing(supabase, userId, exp, area, fishing, fail) };
  const data = { ...fishing, hookedAt: Date.now() };
  check(await supabase.from("Expedition_Fishing").update({ data }).eq("expedition_id", exp.id));
  return { fight: true };
}
async function fightFish(supabase, userId, expeditionId, inputs) {
  const { exp, fishing } = await loadFishingFor(supabase, userId, expeditionId);
  const spec = FISH_LEVELS[fishing.difficulty].fight;
  if (!fishing.hookedAt || !spec) throw new Error("ファイト中ではありません");
  if (!Array.isArray(inputs) || inputs.length > 2e3) throw new Error("記録が不正です");
  const clean = inputs.map((i) => ({ t: Number(i?.t), down: !!i?.down })).filter((i) => Number.isFinite(i.t));
  const sim = simulateFight(spec, fishing.seed, clean);
  const endMs = sim.tick * FIGHT_TICK;
  if (Date.now() - fishing.hookedAt < endMs - 500) throw new Error("記録が早すぎます。もう一度送ってください");
  const area = await loadAreaConfig(supabase, exp.area_id);
  return resolveFishing(supabase, userId, exp, area, fishing, sim.result === "caught" ? null : sim.result === "snapped" ? "snapped" : "escaped");
}
async function autoFish(supabase, userId, expeditionId, random) {
  const { exp, fishing } = await loadFishingFor(supabase, userId, expeditionId);
  const area = await loadAreaConfig(supabase, exp.area_id);
  const ok = random() * 100 < FISH_LEVELS[fishing.difficulty].skipRate;
  return resolveFishing(supabase, userId, exp, area, fishing, ok ? null : "escaped");
}
async function executePlan(supabase, userId, exp, area, plan) {
  const expeditionId = exp.id;
  const dish = plan.encounter || plan.loot.length ? await loadDish(supabase, exp.dish_item_id) : null;
  if (plan.encounter) {
    const state = await buildBattle(
      supabase,
      userId,
      plan.encounter.enemies,
      plan.encounter.boss,
      exp.party_state,
      dish,
      plan.encounter.boss ? area.challengeTurns : null
    );
    if (plan.encounter.house) state.house = true;
    const battleId = check(
      await supabase.rpc("begin_expedition_battle", {
        p_expedition_id: expeditionId,
        p_expected_position: exp.position,
        p_state: state,
        p_event: plan.event
      })
    );
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId, battleState: state };
  }
  const hasCurrency = plan.loot.some((l) => "currency_code" in l);
  const rate = hasCurrency ? await partyPericaRate(supabase, userId, dish?.effects) : 1;
  const loot = plan.loot.map(
    (l) => "currency_code" in l && l.currency_code === "perica" ? { ...l, quantity: Math.max(1, Math.floor(l.quantity * rate)) } : l
  );
  check(
    await supabase.rpc("commit_expedition_step", {
      p_expedition_id: expeditionId,
      p_expected_position: exp.position,
      p_advance: plan.advance,
      p_event: plan.event,
      p_loot: loot,
      p_recruit: null,
      p_finish: plan.finish
    })
  );
  return {
    event: plan.event,
    finish: plan.finish,
    position: exp.position + (plan.advance ? 1 : 0),
    totalSquares: area.squares.length,
    battleId: null
  };
}
async function retreatExpedition(supabase, userId, expeditionId) {
  const exp = one(
    await supabase.from("Expeditions").select("owner_id, status, position, battle_id").eq("id", expeditionId).single()
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中は引き返せません");
  check(
    await supabase.rpc("commit_expedition_step", {
      p_expedition_id: expeditionId,
      p_expected_position: exp.position,
      p_advance: false,
      p_event: { type: "retreat", position: exp.position },
      p_loot: [],
      p_recruit: null,
      p_finish: "retreated"
    })
  );
}
async function skipExpedition(supabase, userId, areaId, options = {}) {
  const random = options.random ?? Math.random;
  const active = check(
    await supabase.from("Expeditions").select("id, area_id, skipped, battle_id").eq("owner_id", userId).eq("status", "exploring").maybeSingle()
  );
  if (active && (!active.skipped || active.area_id !== areaId)) {
    throw new Error("探索中です。いまの探索を終えてからスキップしてください");
  }
  let expeditionId;
  if (active) {
    expeditionId = active.id;
  } else {
    const area = await loadAreaConfig(supabase, areaId);
    if (area.isTutorial) throw new Error("このエリアはチュートリアル専用です");
    if (area.challengeTurns) throw new Error("ダメージチャレンジはスキップできません");
    const { count } = await supabase.from("Player_Monsters").select("id", { count: "exact", head: true }).eq("owner_id", userId).gte("party_slot", 1).lte("party_slot", 4);
    if (!count) throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
    expeditionId = check(await supabase.rpc("create_skip_expedition", { p_owner_id: userId, p_area_id: areaId }));
  }
  const prev = one(await supabase.from("Expeditions").select("skip_result").eq("id", expeditionId).single()).skip_result;
  const result = prev ?? { battles: 0, exp: [], recruited: [], loot: [], clear: null };
  const save = async () => check(await supabase.from("Expeditions").update({ skip_result: result }).eq("id", expeditionId));
  const win = async (battleId) => {
    const r = await winExpeditionBattle(supabase, userId, battleId, random);
    const d = r.details;
    result.battles++;
    for (const e of d.exp ?? []) {
      const levels = d.levels_gained?.[e.monster_id] ?? 0;
      const row = result.exp.find((x) => x.monster_id === e.monster_id);
      if (row) {
        row.amount += e.amount;
        row.levels += levels;
      } else {
        const name = r.state.fighters.find((f) => f.monsterId === e.monster_id)?.name ?? "？";
        result.exp.push({ monster_id: e.monster_id, name, amount: e.amount, levels });
      }
    }
    if (d.recruit) result.recruited.push({ ...d.recruit, in_storage: !!d.recruited_in_storage });
    if (d.clear_currency_code) result.clear = { currency_code: d.clear_currency_code, amount: Number(d.clear_amount ?? 0) };
    await save();
    return r.state.boss;
  };
  if (active?.battle_id) await win(active.battle_id);
  for (let guard = 0; guard < 1e3; guard++) {
    const exp = one(await supabase.from("Expeditions").select("status").eq("id", expeditionId).single());
    if (exp.status !== "exploring") break;
    let step = await advanceExpedition(supabase, userId, expeditionId, { random });
    if (step.event.type === "choice_offer") {
      const routes = step.event.routes;
      step = await chooseRoute(supabase, userId, expeditionId, routes[Math.floor(random() * routes.length)].id, { random });
    }
    if (step.event.type === "fishing") step = await autoFish(supabase, userId, expeditionId, random);
    if (step.battleId) await win(step.battleId);
  }
  const loot = rows(
    await supabase.from("Expedition_Loot").select("item_id, currency_code, quantity").eq("expedition_id", expeditionId)
  );
  const sum = /* @__PURE__ */ new Map();
  for (const l of loot) {
    const key = l.item_id != null ? `i${l.item_id}` : `c${l.currency_code}`;
    const cur = sum.get(key);
    if (cur) cur.quantity += Number(l.quantity);
    else sum.set(key, l.item_id != null ? { item_id: l.item_id, quantity: Number(l.quantity) } : { currency_code: l.currency_code, quantity: Number(l.quantity) });
  }
  result.loot = [...sum.values()];
  await save();
  return { expeditionId, result };
}

// src/lib/game/explore-items.ts
async function loadExpedition2(supabase, userId, expeditionId) {
  const exp = one(
    await supabase.from("Expeditions").select("id, owner_id, status, battle_id, party_state, exp_multiplier").eq("id", expeditionId).single()
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  return exp;
}
async function loadMembers(supabase, userId, state) {
  const party = rows(
    await supabase.from("Player_Monsters").select("*, species:Monster_Species(*)").eq("owner_id", userId).not("party_slot", "is", null).order("party_slot")
  );
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id }))
  );
  const [sizeRules, rankRows] = await Promise.all([
    loadSizeRules(supabase),
    supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate")
  ]);
  const ranks = toRankTable(rows(rankRows));
  return party.flatMap((m) => {
    if (!m.species) return [];
    const sized = applySizeRates(statsAt(m.species, m, ranks), sizeOf2(m.species), sizeRules);
    const max = applyPassiveStats(sized, units.get(m.id)?.passives ?? []);
    const cur = state[m.id];
    return [
      {
        monsterId: m.id,
        name: m.nickname ?? m.species.name,
        slot: m.party_slot,
        imagePath: m.species.image_path,
        hp: Math.min(cur?.hp ?? max.hp, max.hp),
        maxHp: max.hp,
        mp: Math.min(cur?.mp ?? max.mp, max.mp),
        maxMp: max.mp
      }
    ];
  });
}
async function exploreParty(supabase, userId, expeditionId) {
  const exp = await loadExpedition2(supabase, userId, expeditionId);
  return {
    members: await loadMembers(supabase, userId, exp.party_state ?? {}),
    expMultiplier: Number(exp.exp_multiplier)
  };
}
async function applyExploreItem(supabase, userId, expeditionId, itemId, monsterId) {
  const exp = await loadExpedition2(supabase, userId, expeditionId);
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中は、戦闘のコマンドからアイテムを使ってください");
  const item = check(
    await supabase.from("Items").select("id, name, usable_in_explore, effect_type, effect_value, effect_mode, effect_target").eq("id", itemId).maybeSingle()
  );
  if (!item || !item.usable_in_explore) throw new Error("このアイテムは探索中には使えません");
  const value = Number(item.effect_value ?? 0);
  if (item.effect_type === "exp_boost") {
    if (Number(exp.exp_multiplier) > 1) throw new Error("経験値アップはすでに効いています");
    check(
      await supabase.rpc("apply_expedition_item", {
        p_owner_id: userId,
        p_expedition_id: expeditionId,
        p_item_id: item.id,
        p_exp_multiplier: value
      })
    );
    const party2 = await exploreParty(supabase, userId, expeditionId);
    return { ...party2, message: `${item.name} を使った！ この探索の間、経験値が ${value} 倍になる。` };
  }
  if (item.effect_type !== "heal_hp" && item.effect_type !== "heal_mp") throw new Error("このアイテムは探索中には使えません");
  const key = item.effect_type === "heal_hp" ? "hp" : "mp";
  const state = { ...exp.party_state ?? {} };
  const members = await loadMembers(supabase, userId, state);
  const targets = item.effect_target === "all" ? members.filter((m) => m.hp > 0) : members.filter((m) => m.monsterId === monsterId);
  if (item.effect_target !== "all") {
    const t = targets[0];
    if (!t) throw new Error("使う相手を選んでください");
    if (t.hp <= 0) throw new Error(`${t.name} は倒れているので使えません`);
  }
  if (targets.length === 0) throw new Error("使える相手がいません");
  const lines = [];
  for (const m of targets) {
    const max = key === "hp" ? m.maxHp : m.maxMp;
    const now = key === "hp" ? m.hp : m.mp;
    const gained = Math.max(0, Math.min(healAmount2(max, value, item.effect_mode), max - now));
    state[m.monsterId] = { hp: m.hp, mp: m.mp, [key]: now + gained };
    lines.push(`${m.name} の ${key.toUpperCase()} が ${gained} 回復した。`);
  }
  check(
    await supabase.rpc("apply_expedition_item", {
      p_owner_id: userId,
      p_expedition_id: expeditionId,
      p_item_id: item.id,
      p_party_state: state
    })
  );
  const party = await exploreParty(supabase, userId, expeditionId);
  return { ...party, message: `${item.name} を使った！ ${lines.join(" ")}` };
}

// src/lib/game/names.ts
var STAT_LABELS = {
  hp: "HP",
  mp: "MP",
  atk: "攻撃",
  def: "防御",
  int: "賢さ",
  spd: "素早さ"
};
var SKILL_STAT_LABELS = { ...STAT_LABELS, level: "レベル" };
function skillStatText(k) {
  if (k.category !== "attack" && k.category !== "heal" || !k.attack_stat) return null;
  const label = SKILL_STAT_LABELS[k.attack_stat] ?? k.attack_stat;
  const p = k.stat_ref_percent == null ? null : Number(k.stat_ref_percent);
  if (k.attack_stat === "hp" || k.attack_stat === "mp") return p != null && p > 0 ? `参照: 最大${label}の${p}%` : `参照: 今の${label}`;
  return `参照: ${label}`;
}

// src/lib/game/fusion.ts
var FUSION = {
  minParentLevel: 10,
  /** 成長ボーナスの割合 */
  growthBonusRate: 0.2,
  /** 成長ボーナスの対象を比べるステータス（HP・MP は除く） */
  growthBonusStats: ["atk", "def", "int", "spd"],
  /** LP で上げた分のうち、子に足す割合 */
  limitPointBonusRate: 0.3
};
var rankIndex = (r) => r === null ? -1 : RANKS.indexOf(r);
function fusionCandidates(a, b, allSpecies, recipes, rankRules, quadRecipes = []) {
  const ia = rankIndex(a.species.rank);
  const ib = rankIndex(b.species.rank);
  if (ia < 0 || ib < 0) return [];
  const lower = Math.max(ia, ib);
  const elements = /* @__PURE__ */ new Set([a.species.element_id, b.species.element_id]);
  const result = /* @__PURE__ */ new Map();
  const add = (s, kind) => {
    if (!result.has(s.id)) result.set(s.id, { speciesId: s.id, kind });
  };
  for (const p of [a.species, b.species]) {
    const s = allSpecies.find((x) => x.id === p.id);
    if (s) add(s, "normal");
  }
  const selectable = (s) => s.fusion_selectable || s.id === a.species.id || s.id === b.species.id;
  for (const s of allSpecies) {
    if (selectable(s) && elements.has(s.element_id) && rankIndex(s.rank) === lower) add(s, "normal");
  }
  const rule = rankRules.find((r) => r.code === a.species.rank);
  if (ia === ib && lower > 0 && rule?.fusion_rankup_level_sum && a.level + b.level >= rule.fusion_rankup_level_sum) {
    for (const s of allSpecies) {
      if (selectable(s) && elements.has(s.element_id) && rankIndex(s.rank) === lower - 1) add(s, "rankup");
    }
  }
  const pair = [a.species.id, b.species.id].sort((x, y) => x - y).join("-");
  for (const r of recipes) {
    if ([r.parent_a_species_id, r.parent_b_species_id].sort((x, y) => x - y).join("-") === pair) {
      const s = allSpecies.find((x) => x.id === r.child_species_id);
      if (s) result.set(s.id, { speciesId: s.id, kind: "recipe" });
    }
  }
  const pa = parentsKey(a);
  const pb = parentsKey(b);
  if (pa && pb) {
    const mine = [pa, pb].sort().join("|");
    for (const r of quadRecipes) {
      const key = [pairKey(r.a1_species_id, r.a2_species_id), pairKey(r.b1_species_id, r.b2_species_id)].sort().join("|");
      if (key !== mine) continue;
      const s = allSpecies.find((x) => x.id === r.child_species_id);
      if (s) result.set(s.id, { speciesId: s.id, kind: "quad" });
    }
  }
  return [...result.values()];
}
var pairKey = (x, y) => `${Math.min(x, y)}-${Math.max(x, y)}`;
function usedRecipeIds(a, b, childSpeciesId, recipes, quadRecipes) {
  const pair = pairKey(a.species.id, b.species.id);
  const recipeIds = recipes.filter((r) => r.child_species_id === childSpeciesId && pairKey(r.parent_a_species_id, r.parent_b_species_id) === pair).map((r) => r.id);
  const pa = parentsKey(a);
  const pb = parentsKey(b);
  const mine = pa && pb ? [pa, pb].sort().join("|") : null;
  const quadIds = mine ? quadRecipes.filter(
    (r) => r.child_species_id === childSpeciesId && [pairKey(r.a1_species_id, r.a2_species_id), pairKey(r.b1_species_id, r.b2_species_id)].sort().join("|") === mine
  ).map((r) => r.id) : [];
  return { recipeIds, quadIds };
}
var parentsKey = (p) => p.parent_a_species_id != null && p.parent_b_species_id != null ? pairKey(p.parent_a_species_id, p.parent_b_species_id) : null;
function checkParents(a, b) {
  if (a.id === b.id) return "同じモンスターどうしは合成できません";
  if (a.locked || b.locked) return "ロックしているモンスターは合成に使えません（モンスターの詳細でロックを外してください）";
  if (a.level < FUSION.minParentLevel || b.level < FUSION.minParentLevel) {
    return `合成できるのは Lv${FUSION.minParentLevel} 以上のモンスターです`;
  }
  return null;
}
function fusionBonuses(a, b) {
  const sa = statsAt(a.species, a);
  const sb = statsAt(b.species, b);
  let bestStat = FUSION.growthBonusStats[0];
  let best = -Infinity;
  for (const stat of FUSION.growthBonusStats) {
    const total = sa[stat] + sb[stat];
    if (total > best) {
      best = total;
      bestStat = stat;
    }
  }
  const stat_bonus = {};
  for (const stat of STATS2) {
    const gained = (a[`alloc_${stat}`] + b[`alloc_${stat}`]) * GROWTH.allocationGain[stat];
    const v = Math.floor(gained * FUSION.limitPointBonusRate);
    if (v > 0) stat_bonus[stat] = v;
  }
  return { growth_bonus: { [bestStat]: FUSION.growthBonusRate }, stat_bonus, bestStat };
}
function checkSkillChoice(chosen, a, b, slotCost, slots, childDefaults = []) {
  const allowed = /* @__PURE__ */ new Set([...a.skillIds, ...b.skillIds, ...childDefaults]);
  if (new Set(chosen).size !== chosen.length) return "同じ特技を 2 つは選べません";
  if (chosen.some((id) => !allowed.has(id))) return "両親も生まれる子も持っていない特技は選べません";
  const used = chosen.reduce((sum, id) => sum + slotCost(id), 0);
  if (used > slots) return `特技の枠が足りません（使用 ${used} / 枠 ${slots}）`;
  return null;
}

// src/lib/game/fusion-server.ts
var SPECIES_COLUMNS = "id, name, rank, element_id, fusion_selectable, hp, mp, atk, def, int, spd, size";
async function loadParents(supabase, userId, ids) {
  const monsters = rows(
    await supabase.from("Player_Monsters").select(`*, species:Monster_Species(${SPECIES_COLUMNS})`).eq("owner_id", userId).in("id", ids)
  );
  const skillRows = rows(
    await supabase.from("Monster_Skills").select("monster_id, slot, skill_id").in("monster_id", ids).order("slot")
  );
  const speciesSkills = rows(
    await supabase.from("Species_Skills").select("species_id, slot, skill_id").in("species_id", monsters.map((m) => m.species_id)).order("slot")
  );
  const toParent = (id) => {
    const m = monsters.find((x) => x.id === id);
    if (!m || !m.species) throw new Error("モンスターが見つかりません");
    const own = skillRows.filter((r) => r.monster_id === id).map((r) => r.skill_id);
    return {
      ...m,
      species: m.species,
      skillIds: own.length ? own : speciesSkills.filter((r) => r.species_id === m.species_id).map((r) => r.skill_id)
    };
  };
  return [toParent(ids[0]), toParent(ids[1])];
}
async function loadRules(supabase) {
  const [species, recipes, quad, ranks, sizes] = await Promise.all([
    supabase.from("Monster_Species").select(SPECIES_COLUMNS),
    supabase.from("Fusion_Recipes").select("id, parent_a_species_id, parent_b_species_id, child_species_id"),
    supabase.from("Fusion_Quad_Recipes").select("id, a1_species_id, a2_species_id, b1_species_id, b2_species_id, child_species_id"),
    supabase.from("Ranks").select("code, fusion_rankup_level_sum, fusion_item_id, fusion_item_quantity, exp_rate, recruit_rate, growth_rate, item:Items!Ranks_fusion_item_id_fkey(name)"),
    supabase.from("Size_Rules").select("size, skill_slots")
  ]);
  return { species: rows(species), recipes: rows(recipes), quad: rows(quad), ranks: rows(ranks), sizes: rows(sizes) };
}
var slotsFor = (size, sizes) => sizes.find((s) => s.size === size)?.skill_slots ?? 5;
async function previewFusion(supabase, userId, a, b) {
  const [pa, pb] = await loadParents(supabase, userId, [a, b]);
  const rules = await loadRules(supabase);
  const err = checkParents(pa, pb);
  const bonus = fusionBonuses(pa, pb);
  const skillIds = [.../* @__PURE__ */ new Set([...pa.skillIds, ...pb.skillIds])];
  const owned = rows(await supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", userId));
  const rankTable = toRankTable(rules.ranks);
  const sizeRules = await loadSizeRules(supabase);
  const noAlloc = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
  const statsOf = (sp, level) => applySizeRates(
    statsAt(sp, { level, ...noAlloc, growth_bonus: bonus.growth_bonus, stat_bonus: bonus.stat_bonus }, rankTable),
    sizeOf2(sp),
    sizeRules
  );
  const candidates = err ? [] : fusionCandidates(pa, pb, rules.species, rules.recipes, rules.ranks, rules.quad).map((c) => {
    const s = rules.species.find((x) => x.id === c.speciesId);
    const rank = rules.ranks.find((r) => r.code === s.rank);
    return {
      speciesId: s.id,
      name: s.name,
      rank: s.rank,
      elementId: s.element_id,
      kind: c.kind,
      skillSlots: slotsFor(s.size, rules.sizes),
      stats: { lv1: statsOf(s, 1), lv50: statsOf(s, 50) },
      defaultSkillIds: [],
      cost: rank?.fusion_item_id ? {
        itemId: rank.fusion_item_id,
        itemName: rank.item?.name ?? "アイテム",
        quantity: rank.fusion_item_quantity,
        owned: owned.find((o) => o.item_id === rank.fusion_item_id)?.quantity ?? 0
      } : null
    };
  });
  if (candidates.length) {
    const defaults = rows(
      await supabase.from("Species_Skills").select("species_id, slot, skill_id").in("species_id", candidates.map((c) => c.speciesId)).order("slot")
    );
    for (const c of candidates) c.defaultSkillIds = defaults.filter((d) => d.species_id === c.speciesId).map((d) => d.skill_id);
  }
  const passiveSkillIds = [.../* @__PURE__ */ new Set([...skillIds, ...candidates.flatMap((c) => c.defaultSkillIds)])];
  const skills = passiveSkillIds.length ? rows(await supabase.from("Skills").select("id, name, slot_cost, description, category, mp_cost, attack_stat, stat_ref_percent, skill_type_id, type:Skill_Types(name), element:Elements(name)").in("id", passiveSkillIds)) : [];
  const passiveRows = passiveSkillIds.length ? rows(await supabase.from("Skill_Passives").select("*").in("skill_id", passiveSkillIds).order("sort_order")) : [];
  const skillPassives = {};
  for (const r of passiveRows) (skillPassives[r.skill_id] ??= []).push(r);
  return {
    skillPassives,
    error: err ?? (candidates.length === 0 ? "この 2 体の組み合わせで生まれるモンスターがいません" : null),
    candidates,
    skills: passiveSkillIds.map((id) => skills.find((s) => s.id === id)).filter((s) => !!s).map((s) => ({
      id: s.id,
      name: s.name ?? "特技",
      slotCost: s.slot_cost,
      fromParents: skillIds.includes(s.id),
      description: s.description ?? null,
      statText: skillStatText(s),
      typeName: s.type?.name ?? null,
      elementName: s.element?.name ?? null,
      passive: s.category === "passive",
      mpCost: s.mp_cost
    })),
    bonus: { bestStat: bonus.bestStat, growthRate: bonus.growth_bonus[bonus.bestStat] ?? 0, statBonus: bonus.stat_bonus }
  };
}
async function performFusion(supabase, userId, a, b, childSpeciesId, skillIds) {
  const preview = await previewFusion(supabase, userId, a, b);
  if (preview.error) throw new Error(preview.error);
  const child = preview.candidates.find((c) => c.speciesId === childSpeciesId);
  if (!child) throw new Error("そのモンスターは、この 2 体からは生まれません");
  const [pa, pb] = await loadParents(supabase, userId, [a, b]);
  const cost = (id) => preview.skills.find((s) => s.id === id)?.slotCost ?? 1;
  const skillErr = checkSkillChoice(skillIds, pa, pb, cost, child.skillSlots, child.defaultSkillIds);
  if (skillErr) throw new Error(skillErr);
  if (child.cost && child.cost.owned < child.cost.quantity) {
    throw new Error(`${child.cost.itemName} が足りません（必要 ${child.cost.quantity}、所持 ${child.cost.owned}）`);
  }
  const bonus = fusionBonuses(pa, pb);
  const result = check(
    await supabase.rpc("fuse_monsters", {
      p_owner_id: userId,
      p_parent_a: a,
      p_parent_b: b,
      p_child_species_id: childSpeciesId,
      p_skill_ids: skillIds,
      p_growth_bonus: bonus.growth_bonus,
      p_stat_bonus: bonus.stat_bonus,
      p_item_id: child.cost?.itemId,
      p_item_quantity: child.cost?.quantity ?? 1
    })
  );
  const row = result?.[0];
  if (!row) throw new Error("合成に失敗しました");
  if (child.kind === "recipe" || child.kind === "quad") {
    const rules = await loadRules(supabase);
    const used = usedRecipeIds(pa, pb, childSpeciesId, rules.recipes, rules.quad);
    if (used.recipeIds.length) {
      check(
        await supabase.from("Player_Fusion_Recipes").upsert(used.recipeIds.map((recipe_id) => ({ owner_id: userId, recipe_id })), { ignoreDuplicates: true })
      );
    }
    if (used.quadIds.length) {
      check(
        await supabase.from("Player_Fusion_Quad_Recipes").upsert(used.quadIds.map((recipe_id) => ({ owner_id: userId, recipe_id })), { ignoreDuplicates: true })
      );
    }
  }
  return { monsterId: row.monster_id, inStorage: row.in_storage };
}
var SEARCH_PAIR_LIMIT = 100;
async function searchFusion(supabase, userId) {
  const [monsters, rules, dex, knownRecipes, knownQuads, extra] = await Promise.all([
    supabase.from("Player_Monsters").select(`*, species:Monster_Species(${SPECIES_COLUMNS})`).eq("owner_id", userId),
    loadRules(supabase),
    supabase.from("Player_Dex").select("species_id").eq("owner_id", userId),
    supabase.from("Player_Fusion_Recipes").select("recipe_id").eq("owner_id", userId),
    supabase.from("Player_Fusion_Quad_Recipes").select("recipe_id").eq("owner_id", userId),
    supabase.from("Monster_Species").select("id, image_path")
  ]);
  const parents = rows(monsters).filter((m) => m.species && m.level >= FUSION.minParentLevel && !m.locked).map((m) => ({ ...m, species: m.species, skillIds: [] }));
  const found = /* @__PURE__ */ new Map();
  for (let i = 0; i < parents.length; i++) {
    for (let j = i + 1; j < parents.length; j++) {
      const a = parents[i];
      const b = parents[j];
      for (const c of fusionCandidates(a, b, rules.species, rules.recipes, rules.ranks, rules.quad)) {
        const list = found.get(c.speciesId) ?? [];
        list.push({ a: a.id, b: b.id, kind: c.kind, sum: a.level + b.level });
        found.set(c.speciesId, list);
      }
    }
  }
  const seen = new Set(rows(dex).map((d) => d.species_id));
  const known = new Set(rows(knownRecipes).map((r) => r.recipe_id));
  const knownQ = new Set(rows(knownQuads).map((r) => r.recipe_id));
  const image = new Map(rows(extra).map((s) => [s.id, s.image_path]));
  const byId = new Map(rules.species.map((s) => [s.id, s]));
  const parentOf = (ok, id) => {
    const s = byId.get(id);
    return { name: ok ? s?.name ?? "？？？" : null, rank: s?.rank ?? null, elementId: s?.element_id ?? null };
  };
  return {
    species: rules.species.filter((s) => found.has(s.id) || seen.has(s.id)).sort((x, y) => x.id - y.id).map((s) => {
      const pairs = (found.get(s.id) ?? []).sort((x, y) => x.sum - y.sum);
      return {
        id: s.id,
        name: s.name,
        rank: s.rank,
        elementId: s.element_id,
        size: sizeOf2(s),
        imagePath: image.get(s.id) ?? null,
        pairs: pairs.slice(0, SEARCH_PAIR_LIMIT).map(({ a, b, kind }) => ({ a, b, kind })),
        pairTotal: pairs.length,
        hints: {
          normal: s.fusion_selectable,
          recipes: rules.recipes.filter((r) => r.child_species_id === s.id).map((r) => [parentOf(known.has(r.id), r.parent_a_species_id), parentOf(known.has(r.id), r.parent_b_species_id)]),
          quads: rules.quad.filter((r) => r.child_species_id === s.id).map((r) => [
            [parentOf(knownQ.has(r.id), r.a1_species_id), parentOf(knownQ.has(r.id), r.a2_species_id)],
            [parentOf(knownQ.has(r.id), r.b1_species_id), parentOf(knownQ.has(r.id), r.b2_species_id)]
          ])
        }
      };
    }),
    rankupSums: Object.fromEntries(rules.ranks.map((r) => [r.code, r.fusion_rankup_level_sum]))
  };
}

// src/lib/game/tutorial.ts
async function getTutorialStatus(supabase, userId) {
  const p = one(
    await supabase.from("profiles").select("tutorial_state, starter_chosen").eq("id", userId).single()
  );
  return { state: p.tutorial_state, starterChosen: p.starter_chosen };
}
async function setState(supabase, userId, state) {
  check(await supabase.from("profiles").update({ tutorial_state: state }).eq("id", userId));
}
async function findTutorialArea(supabase) {
  return check(await supabase.from("Areas").select("id").eq("is_tutorial", true).maybeSingle());
}
async function startTutorial(supabase, userId) {
  const status = await getTutorialStatus(supabase, userId);
  if (status.state !== "pending") throw new Error("チュートリアルはすでに遊んでいます");
  const area = await findTutorialArea(supabase);
  if (!area) {
    await setState(supabase, userId, "skipped");
    return null;
  }
  const exp = one(
    await supabase.from("Expeditions").insert({ owner_id: userId, area_id: area.id }).select("id").single()
  );
  await setState(supabase, userId, "in_progress");
  return exp.id;
}
async function skipTutorial(supabase, userId) {
  const status = await getTutorialStatus(supabase, userId);
  if (status.state !== "pending") throw new Error("チュートリアルはすでに遊んでいます");
  await setState(supabase, userId, "skipped");
}
async function chooseStarter(supabase, userId, speciesId) {
  const status = await getTutorialStatus(supabase, userId);
  if (status.starterChosen) throw new Error("最初のモンスターはすでに選んでいます");
  if (status.state === "pending") throw new Error("先にチュートリアルを遊ぶかどうか選んでください");
  const option = check(
    await supabase.from("Starter_Options").select("species_id, level").eq("species_id", speciesId).maybeSingle()
  );
  if (!option) throw new Error("そのモンスターは選べません");
  const { data: claimed, error } = await supabase.from("profiles").update({ starter_chosen: true }).eq("id", userId).eq("starter_chosen", false).select("id");
  if (error) throw new Error(error.message);
  if (!claimed?.length) throw new Error("最初のモンスターはすでに選んでいます");
  const res = await supabase.rpc("grant_monster", {
    p_owner_id: userId,
    p_species_id: option.species_id,
    p_level: option.level,
    p_source: "starter"
  });
  if (res.error) {
    await supabase.from("profiles").update({ starter_chosen: false }).eq("id", userId);
    throw new Error(res.error.message);
  }
  const granted = res.data;
  const monsterId = granted?.[0]?.monster_id;
  if (monsterId) {
    await placeInBattleIfRoom(supabase, userId, monsterId);
  }
  return monsterId;
}
async function completeTutorialIfEnded(supabase, userId, expeditionId) {
  const exp = check(
    await supabase.from("Expeditions").select("status, area:Areas(is_tutorial)").eq("id", expeditionId).maybeSingle()
  );
  if (!exp?.area?.is_tutorial || exp.status === "exploring") return;
  const status = await getTutorialStatus(supabase, userId);
  if (status.state === "in_progress") await setState(supabase, userId, "completed");
}

// src/lib/game/arena-server.ts
var ARENA = {
  turnSeconds: 60,
  maxTimeouts: 3,
  /** 相手を待つ部屋の有効時間（分） */
  waitMinutes: 30,
  codeLength: 6
};
var CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
var newCode = () => Array.from({ length: ARENA.codeLength }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
var deadline = () => new Date(Date.now() + ARENA.turnSeconds * 1e3).toISOString();
async function displayName(supabase, userId) {
  const { data } = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  return data?.display_name || "名無しのトレーナー";
}
async function loadMatch(supabase, matchId, userId) {
  const match = check(await supabase.from("Arena_Matches").select("*").eq("id", matchId).maybeSingle());
  if (!match || match.host_id !== userId && match.guest_id !== userId) throw new Error("対戦が見つかりません");
  return { match, side: match.host_id === userId ? "host" : "guest" };
}
async function arenaCurrent(supabase, userId) {
  const list = rows(
    await supabase.from("Arena_Matches").select("id, status, code").or(`host_id.eq.${userId},guest_id.eq.${userId}`).in("status", ["waiting", "active"]).order("created_at", { ascending: false })
  );
  return { match: list[0] ?? null };
}
async function arenaCreate(supabase, userId) {
  const party = rows(await supabase.from("Arena_Party").select("slot").eq("owner_id", userId));
  if (!party.some((r) => r.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーを登録してください");
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active")
  );
  if (active.length) throw new Error("対戦中の試合があります");
  check(await supabase.from("Arena_Matches").update({ status: "cancelled", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("host_id", userId).eq("status", "waiting"));
  const name = await displayName(supabase, userId);
  for (let i = 0; i < 5; i++) {
    const res = await supabase.from("Arena_Matches").insert({ code: newCode(), host_id: userId, host_name: name }).select("id, code").single();
    if (!res.error) return { matchId: res.data.id, code: res.data.code };
    if (!res.error.message.includes("duplicate")) throw new Error(res.error.message);
  }
  throw new Error("対戦コードを作れませんでした。もう一度お試しください");
}
async function arenaCancel(supabase, userId, matchId) {
  check(
    await supabase.from("Arena_Matches").update({ status: "cancelled", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", matchId).eq("host_id", userId).eq("status", "waiting")
  );
  return {};
}
async function arenaJoin(supabase, userId, code) {
  const normalized = code.trim().toUpperCase();
  const match = check(
    await supabase.from("Arena_Matches").select("*").eq("code", normalized).eq("status", "waiting").maybeSingle()
  );
  if (!match) throw new Error("その対戦コードの部屋が見つかりません");
  if (match.host_id === userId) throw new Error("自分の部屋には参加できません");
  if (Date.now() - new Date(match.created_at).getTime() > ARENA.waitMinutes * 60 * 1e3) {
    await arenaCancel(supabase, match.host_id, match.id);
    throw new Error("その部屋は時間切れで閉じられました");
  }
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active")
  );
  if (active.length) throw new Error("対戦中の試合があります");
  const state = await buildArenaBattle(supabase, match.host_id, userId);
  const name = await displayName(supabase, userId);
  const updated = rows(
    await supabase.from("Arena_Matches").update({
      guest_id: userId,
      guest_name: name,
      status: "active",
      state,
      turn: state.turn,
      turn_deadline: deadline(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).eq("id", match.id).eq("status", "waiting").select("id")
  );
  if (!updated.length) throw new Error("その部屋はもう始まっています");
  return { matchId: match.id };
}
async function arenaCommand(supabase, userId, matchId, turn, commands) {
  const { match, side } = await loadMatch(supabase, matchId, userId);
  if (match.status !== "active" || !match.state) throw new Error("この対戦は終わっています");
  if (match.turn !== turn) throw new Error("ターンがずれています。画面を読み直してください");
  const state = match.state;
  if (match.mode === "ghost") {
    const next = runTurn(state, commands);
    if (next.result) {
      await finish(supabase, match, next, next.result === "won" ? match.host_id : match.opponent_id, "ko");
      return {};
    }
    check(
      await supabase.from("Arena_Matches").update({ state: next, turn: next.turn, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", matchId).eq("turn", turn).eq("status", "active")
    );
    return {};
  }
  normalizeCommands(state, commands, side === "host" ? "ally" : "enemy");
  check(
    await supabase.from("Arena_Commands").upsert({ match_id: matchId, side, turn, commands }, { onConflict: "match_id,side" })
  );
  check(
    await supabase.from("Arena_Matches").update(side === "host" ? { host_ready: true, host_timeouts: 0 } : { guest_ready: true, guest_timeouts: 0 }).eq("id", matchId).eq("turn", turn)
  );
  await resolveIfReady(supabase, matchId, turn, false);
  return {};
}
async function arenaTick(supabase, userId, matchId) {
  const { match } = await loadMatch(supabase, matchId, userId);
  if (match.status === "active" && match.turn_deadline && new Date(match.turn_deadline).getTime() <= Date.now()) {
    await resolveIfReady(supabase, matchId, match.turn, true);
  }
  return {};
}
async function arenaSurrender(supabase, userId, matchId) {
  const { match, side } = await loadMatch(supabase, matchId, userId);
  if (match.status !== "active" || !match.state) throw new Error("この対戦は終わっています");
  const name = (side === "host" ? match.host_name : match.guest_name) ?? "相手";
  const next = surrenderBattle(match.state, side === "host" ? "ally" : "enemy", name);
  await finish(supabase, match, next, side === "host" ? match.guest_id ?? match.opponent_id : match.host_id, "surrender");
  return {};
}
async function finish(supabase, match, state, winnerId, reason) {
  check(
    await supabase.from("Arena_Matches").update({
      status: "finished",
      state,
      turn: state.turn,
      winner_id: winnerId,
      end_reason: reason,
      host_ready: false,
      guest_ready: false,
      turn_deadline: null,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).eq("id", match.id).eq("status", "active")
  );
  check(await supabase.from("Arena_Commands").delete().eq("match_id", match.id));
  check(await supabase.rpc("arena_settle", { p_match_id: match.id }));
}
async function resolveIfReady(supabase, matchId, turn, timeout) {
  const match = one(await supabase.from("Arena_Matches").select("*").eq("id", matchId).single());
  if (match.status !== "active" || match.turn !== turn || !match.state) return;
  if (!timeout && !(match.host_ready && match.guest_ready)) return;
  const cmds = rows(await supabase.from("Arena_Commands").select("side, turn, commands").eq("match_id", matchId).eq("turn", turn));
  const of = (side) => cmds.find((c) => c.side === side)?.commands ?? [];
  const state = match.state;
  const hostTimeouts = !match.host_ready ? match.host_timeouts + 1 : 0;
  const guestTimeouts = !match.guest_ready ? match.guest_timeouts + 1 : 0;
  if (timeout && (hostTimeouts >= ARENA.maxTimeouts || guestTimeouts >= ARENA.maxTimeouts)) {
    const loser = hostTimeouts >= ARENA.maxTimeouts ? "host" : "guest";
    const name = (loser === "host" ? match.host_name : match.guest_name) ?? "相手";
    const next2 = structuredClone(state);
    next2.result = loser === "host" ? "lost" : "won";
    next2.log.push([`${name} は時間切れが続いたため、負けになった。`]);
    (next2.events ??= []).push([]);
    next2.turn += 1;
    await finish(supabase, match, next2, loser === "host" ? match.guest_id : match.host_id, "timeout");
    return;
  }
  let next;
  try {
    next = runTurn(state, of("host"), Math.random, of("guest"));
  } catch {
    next = runTurn(state, [], Math.random, []);
  }
  if (next.result) {
    const winner = next.result === "won" ? match.host_id : match.guest_id;
    await finish(supabase, match, next, winner, "ko");
    return;
  }
  const updated = rows(
    await supabase.from("Arena_Matches").update({
      state: next,
      turn: next.turn,
      host_ready: false,
      guest_ready: false,
      host_timeouts: timeout ? hostTimeouts : 0,
      guest_timeouts: timeout ? guestTimeouts : 0,
      turn_deadline: deadline(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    }).eq("id", matchId).eq("turn", turn).eq("status", "active").select("id")
  );
  if (updated.length) check(await supabase.from("Arena_Commands").delete().eq("match_id", matchId).lte("turn", turn));
}
var ARENA_SAVED_LIMIT = 10;
async function previewOf(supabase, ownerId, slots) {
  const ids = slots.map((s) => s.monster_id);
  if (!ids.length) return [];
  const [monsters, equipped] = await Promise.all([
    supabase.from("Player_Monsters").select("id, nickname, species:Monster_Species(name, rank, image_path, size)").eq("owner_id", ownerId).in("id", ids).then(rows),
    supabase.from("Player_Equipments").select("monster_id, plus, equipment:Equipments(name, image_path, growth_per_level, effects:Equipment_Effects(*))").eq("owner_id", ownerId).in("monster_id", ids).then(rows)
  ]);
  const equipmentOf = (monsterId) => {
    const e = equipped.find((x) => x.monster_id === monsterId);
    if (!e?.equipment) return null;
    const growth = Number(e.equipment.growth_per_level);
    return {
      name: e.equipment.name,
      plus: e.plus,
      imagePath: e.equipment.image_path,
      effects: [...e.equipment.effects ?? []].sort((a, b) => a.sort_order - b.sort_order).map((x) => scaleEquipmentEffect({ ...x, skill_id: 0 }, e.plus, growth))
    };
  };
  return slots.map((s) => ({ s, m: monsters.find((m) => m.id === s.monster_id) })).filter((x) => x.m?.species).sort((a, b) => a.s.slot - b.s.slot).map(({ s, m }) => ({
    slot: s.slot,
    name: m.nickname ?? m.species.name,
    speciesName: m.species.name,
    rank: m.species.rank,
    imagePath: m.species.image_path,
    size: Math.max(1, m.species.size ?? 1),
    equipment: equipmentOf(m.id)
  }));
}
async function publishValues(supabase, ownerId, slots) {
  const snapshot = await buildArenaSnapshot(supabase, ownerId, slots);
  return {
    listed: true,
    snapshot,
    preview: await previewOf(supabase, ownerId, slots),
    listed_at: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function arenaSaveParty(supabase, userId, partyId, name) {
  const trimmed = name.trim().slice(0, 30);
  const slots = rows(await supabase.from("Arena_Party").select("slot, monster_id").eq("owner_id", userId).order("slot"));
  if (!slots.some((s) => s.slot <= 4)) throw new Error("バトルメンバーを登録してから保存してください");
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (partyId === null) {
    if (!trimmed) throw new Error("名前を入れてください");
    const count = rows(await supabase.from("Arena_Saved_Parties").select("id").eq("owner_id", userId)).length;
    if (count >= ARENA_SAVED_LIMIT) throw new Error(`保存できるのは ${ARENA_SAVED_LIMIT} 件までです（いらないものを削除してください）`);
    const r = one(await supabase.from("Arena_Saved_Parties").insert({ owner_id: userId, name: trimmed, slots }).select("id").single());
    return { partyId: r.id };
  }
  const saved = check(await supabase.from("Arena_Saved_Parties").select("id, listed").eq("id", partyId).eq("owner_id", userId).maybeSingle());
  if (!saved) throw new Error("保存したパーティが見つかりません");
  check(
    await supabase.from("Arena_Saved_Parties").update({
      ...trimmed ? { name: trimmed } : {},
      slots,
      updated_at: now,
      ...saved.listed ? await publishValues(supabase, userId, slots) : {}
    }).eq("id", partyId)
  );
  return { partyId };
}
async function arenaPublish(supabase, userId, partyId, listed) {
  const saved = check(await supabase.from("Arena_Saved_Parties").select("id, slots").eq("id", partyId).eq("owner_id", userId).maybeSingle());
  if (!saved) throw new Error("保存したパーティが見つかりません");
  const values = listed ? await publishValues(supabase, userId, saved.slots) : { listed: false, snapshot: null, preview: null, listed_at: null };
  check(await supabase.from("Arena_Saved_Parties").update(values).eq("id", partyId));
  return {};
}
var ARENA_LIST_LIMIT = 50;
async function arenaList(supabase, userId) {
  const listed = rows(
    await supabase.from("Arena_Saved_Parties").select("id, owner_id, name, preview, listed_at").eq("listed", true).neq("owner_id", userId).order("listed_at", { ascending: false }).limit(ARENA_LIST_LIMIT)
  );
  if (!listed.length) return { entries: [] };
  const profiles = rows(await supabase.from("profiles").select("id, display_name").in("id", [...new Set(listed.map((l) => l.owner_id))]));
  const names = new Map(profiles.map((p) => [p.id, p.display_name]));
  return {
    entries: listed.map((l) => ({
      partyId: l.id,
      ownerId: l.owner_id,
      name: names.get(l.owner_id) || "名無しのトレーナー",
      partyName: l.name,
      listedAt: l.listed_at,
      // 一覧では装備は使わない（詳細で見せる）
      party: (l.preview ?? []).map(({ equipment: _equipment, ...m }) => m)
    }))
  };
}
async function arenaPartyDetail(supabase, partyId) {
  const party = check(
    await supabase.from("Arena_Saved_Parties").select("id, owner_id, name, listed, snapshot, preview, listed_at").eq("id", partyId).maybeSingle()
  );
  if (!party?.listed || !party.snapshot) throw new Error("そのパーティは公開されていません");
  const raw = party.snapshot;
  const snapshot = await refreshArenaSnapshot(supabase, raw);
  const preview = party.preview ?? [];
  const eqIds = [...new Set(raw.flatMap((f) => (f.build?.equipment ?? []).map((e) => e.equipmentId)))];
  const eqDefs = eqIds.length ? rows(await supabase.from("Equipments").select("id, name, image_path, growth_per_level, effects:Equipment_Effects(*)").in("id", eqIds)) : [];
  const currentEquipment = (slot) => {
    const build = raw.find((f) => f.slot === slot)?.build;
    if (!build) return void 0;
    const held = build.equipment[0];
    const def = held && eqDefs.find((d) => d.id === held.equipmentId);
    if (!held || !def) return null;
    return {
      name: def.name,
      plus: held.plus,
      imagePath: def.image_path,
      effects: [...def.effects ?? []].sort((x, y) => x.sort_order - y.sort_order).map((x) => scaleEquipmentEffect({ ...x, skill_id: 0 }, held.plus, Number(def.growth_per_level)))
    };
  };
  const members = snapshot.map((f) => {
    const p = preview.find((x) => x.slot === f.slot);
    return {
      slot: f.slot,
      name: p?.name ?? f.name,
      speciesName: p?.speciesName ?? f.name,
      rank: p?.rank ?? f.rank,
      imagePath: p?.imagePath ?? f.imagePath ?? null,
      size: p?.size ?? f.size ?? 1,
      equipment: currentEquipment(f.slot) ?? (p ? p.equipment : void 0),
      level: f.level,
      stats: f.stats,
      skillIds: f.skillIds ?? [],
      passiveSkillIds: f.passiveSkillIds ?? [],
      skillMods: f.skillMods ?? [],
      tactic: f.tactic ?? null,
      elementResist: f.elementResist ?? {},
      statusResist: f.statusResist ?? {},
      typeResist: f.typeResist ?? {},
      multiAction: f.multiAction ?? null,
      evasion: f.evasion ?? 0,
      actionSpeed: f.actionSpeed ?? 0,
      damageTaken: f.damageTaken ?? 1,
      damageTakenBy: f.damageTakenBy ?? [],
      endure: f.endure ?? null,
      statusTriggers: f.statusTriggers ?? [],
      counters: f.counters ?? []
    };
  }).sort((a, b) => a.slot - b.slot);
  return { partyName: party.name, ownerName: await displayName(supabase, party.owner_id), listedAt: party.listed_at, members };
}
async function arenaChallenge(supabase, userId, partyId) {
  const party = check(
    await supabase.from("Arena_Saved_Parties").select("id, owner_id, name, listed, snapshot").eq("id", partyId).maybeSingle()
  );
  if (!party?.listed || !party.snapshot) throw new Error("そのパーティは公開されていません");
  if (party.owner_id === userId) throw new Error("自分のパーティには挑戦できません");
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active")
  );
  if (active.length) throw new Error("対戦中の試合があります");
  const mine = rows(await supabase.from("Arena_Party").select("slot").eq("owner_id", userId));
  if (!mine.some((r) => r.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーを登録してください");
  const state = await buildArenaGhostBattle(supabase, userId, party.snapshot);
  const [hostName, opponentName] = await Promise.all([displayName(supabase, userId), displayName(supabase, party.owner_id)]);
  const res = one(
    await supabase.from("Arena_Matches").insert({
      mode: "ghost",
      host_id: userId,
      host_name: hostName,
      guest_name: `${opponentName}「${party.name}」`,
      opponent_id: party.owner_id,
      opponent_party_id: party.id,
      status: "active",
      state,
      turn: state.turn
    }).select("id").single()
  );
  return { matchId: res.id };
}

// src/edge/handlers.ts
var str = (v, name) => {
  if (typeof v !== "string" || !v) throw new Error(`${name} が不正です`);
  return v;
};
var int = (v, name) => {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${name} が不正です`);
  return v;
};
async function handleGameAction(admin, userId, action, args, options = {}) {
  switch (action) {
    case "skip_expedition":
      return skipExpedition(admin, userId, int(args.areaId, "areaId"));
    case "start_expedition": {
      const { count, error } = await admin.from("Player_Monsters").select("id", { count: "exact", head: true }).eq("owner_id", userId).gte("party_slot", 1).lte("party_slot", 4);
      if (error) throw new Error(error.message);
      if (!count) throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
      return startExpedition(admin, userId, int(args.areaId, "areaId"));
    }
    case "advance": {
      const expeditionId = str(args.expeditionId, "expeditionId");
      const result = await advanceExpedition(admin, userId, expeditionId);
      if (result.finish) await completeTutorialIfEnded(admin, userId, expeditionId);
      return result;
    }
    case "choose_route":
      return chooseRoute(admin, userId, str(args.expeditionId, "expeditionId"), int(args.routeId, "routeId"));
    case "fish_hook":
      return hookFish(admin, userId, str(args.expeditionId, "expeditionId"), Number(args.reactionMs));
    case "fish_fight":
      if (!Array.isArray(args.inputs)) throw new Error("inputs が不正です");
      return fightFish(admin, userId, str(args.expeditionId, "expeditionId"), args.inputs);
    case "retreat": {
      const expeditionId = str(args.expeditionId, "expeditionId");
      await retreatExpedition(admin, userId, expeditionId);
      await completeTutorialIfEnded(admin, userId, expeditionId);
      return {};
    }
    case "battle_turn": {
      const battleId = str(args.battleId, "battleId");
      if (!Array.isArray(args.commands)) throw new Error("commands が不正です");
      const result = await submitBattleTurn(admin, userId, battleId, args.commands);
      if (result.finished) {
        const b = one(await admin.from("Battles").select("expedition_id").eq("id", battleId).single());
        await completeTutorialIfEnded(admin, userId, b.expedition_id);
      }
      return result;
    }
    case "flee":
      return fleeFromBattle(admin, userId, str(args.battleId, "battleId"));
    case "explore_party":
      return exploreParty(admin, userId, str(args.expeditionId, "expeditionId"));
    case "explore_use_item":
      return applyExploreItem(
        admin,
        userId,
        str(args.expeditionId, "expeditionId"),
        int(args.itemId, "itemId"),
        typeof args.monsterId === "string" ? args.monsterId : null
      );
    case "fusion_search":
      return searchFusion(admin, userId);
    case "fusion_preview":
      return previewFusion(admin, userId, str(args.a, "a"), str(args.b, "b"));
    case "fusion_perform": {
      if (!Array.isArray(args.skillIds) || !args.skillIds.every((x) => Number.isInteger(x))) throw new Error("skillIds が不正です");
      return performFusion(
        admin,
        userId,
        str(args.a, "a"),
        str(args.b, "b"),
        int(args.childSpeciesId, "childSpeciesId"),
        args.skillIds
      );
    }
    case "tutorial_start":
      return { expeditionId: await startTutorial(admin, userId) };
    case "tutorial_skip":
      await skipTutorial(admin, userId);
      return {};
    case "choose_starter":
      return { monsterId: await chooseStarter(admin, userId, int(args.speciesId, "speciesId")) };
    case "arena_current":
      return arenaCurrent(admin, userId);
    case "arena_create":
      return arenaCreate(admin, userId);
    case "arena_cancel":
      return arenaCancel(admin, userId, str(args.matchId, "matchId"));
    case "arena_join":
      return arenaJoin(admin, userId, str(args.code, "code"));
    case "arena_command":
      if (!Array.isArray(args.commands)) throw new Error("commands が不正です");
      return arenaCommand(admin, userId, str(args.matchId, "matchId"), int(args.turn, "turn"), args.commands);
    case "arena_tick":
      return arenaTick(admin, userId, str(args.matchId, "matchId"));
    case "arena_surrender":
      return arenaSurrender(admin, userId, str(args.matchId, "matchId"));
    case "arena_list":
      return arenaList(admin, userId);
    case "arena_party_detail":
      return arenaPartyDetail(admin, int(args.partyId, "partyId"));
    case "arena_challenge":
      return arenaChallenge(admin, userId, int(args.partyId, "partyId"));
    case "arena_save_party":
      return arenaSaveParty(admin, userId, args.partyId === null || args.partyId === void 0 ? null : int(args.partyId, "partyId"), typeof args.name === "string" ? args.name : "");
    case "arena_publish":
      return arenaPublish(admin, userId, int(args.partyId, "partyId"), args.listed === true);
    case "dev_grant_monster":
    case "dev_grant_perica":
    case "dev_grant_items":
      if (!options.allowDev) throw new Error("開発用の機能は使えません");
      return devAction(admin, userId, action);
    default:
      throw new Error(`不明な操作です: ${action}`);
  }
}
async function devAction(admin, userId, action) {
  if (action === "dev_grant_perica") {
    check(await admin.rpc("grant_currency", { p_owner_id: userId, p_currency_code: "perica", p_amount: 1e3 }));
    return {};
  }
  if (action === "dev_grant_items") {
    for (const eq of rows(await admin.from("Equipments").select("id"))) {
      check(await admin.rpc("grant_equipment", { p_owner_id: userId, p_equipment_id: eq.id, p_plus: 0 }));
    }
    for (const item of rows(await admin.from("Items").select("id"))) {
      check(await admin.rpc("grant_item", { p_owner_id: userId, p_item_id: item.id, p_quantity: 5 }));
    }
    return {};
  }
  const species = rows(await admin.from("Monster_Species").select("id"));
  if (!species.length) throw new Error("図鑑（Monster_Species）にモンスターがいません");
  const pick = species[Math.floor(Math.random() * species.length)];
  const granted = check(
    await admin.rpc("grant_monster", { p_owner_id: userId, p_species_id: pick.id, p_level: 1, p_source: "dev" })
  )?.[0];
  if (granted && !granted.in_storage) await placeInBattleIfRoom(admin, userId, granted.monster_id);
  return {};
}

// src/edge/game.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // 事前確認（OPTIONS）の結果をブラウザに覚えてもらい、毎回の往復を減らす（ブラウザごとの上限まで）
  "Access-Control-Max-Age": "86400"
};
function envKey(legacy, keys) {
  const v = Deno.env.get(legacy);
  if (v) return v;
  try {
    const all = JSON.parse(Deno.env.get(keys) ?? "{}");
    return all.default ?? Object.values(all)[0];
  } catch {
    return void 0;
  }
}
var authClient = null;
function authOf(url, anonKey) {
  authClient ??= createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return authClient;
}
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST で呼んでください" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = envKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");
  const serviceKey = envKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
  if (!url || !anonKey || !serviceKey) return json({ error: "サーバーの設定が足りません" }, 500);
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "ログインしてください" }, 401);
  const [claims, body] = await Promise.all([
    authOf(url, anonKey).auth.getClaims(token),
    req.json().then(
      (b) => b,
      () => null
    )
  ]);
  const userId = claims.error ? null : claims.data?.claims.sub;
  if (!userId) return json({ error: "ログインしてください" }, 401);
  if (!body) return json({ error: "リクエストが不正です" }, 400);
  if (typeof body.action !== "string") return json({ error: "action がありません" }, 400);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const result = await handleGameAction(admin, userId, body.action, body.args ?? {}, {
      allowDev: Deno.env.get("ALLOW_DEV_ACTIONS") === "true"
    });
    return json({ result: result ?? {} });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) });
  }
});
