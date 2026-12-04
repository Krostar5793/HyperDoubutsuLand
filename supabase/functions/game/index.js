// このファイルは npm run edge:build で作られます。直接編集しないでください（元は src/edge/）

// src/edge/game.ts
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

// src/lib/game/passives.ts
var num = (v) => Number(v ?? 0);
var STATS = ["hp", "mp", "atk", "def", "int", "spd"];
function applyPassiveStats(stats, passives) {
  const result = { ...stats };
  for (const stat of STATS) {
    const rows2 = passives.filter((p) => p.effect_type === "stat" && p.stat === stat);
    if (rows2.length === 0) continue;
    const pct = rows2.filter((p) => p.mode === "percent").reduce((s, p) => s + num(p.value), 0);
    const fixed = rows2.filter((p) => p.mode !== "percent").reduce((s, p) => s + num(p.value), 0);
    result[stat] = Math.max(stat === "hp" ? 1 : 0, Math.floor(stats[stat] * (100 + pct) / 100 + fixed));
  }
  return result;
}
var STRENGTH = ["weak", "normal", "resist", "adapt", "immune", "absorb", "reflect"];
function applyPassiveResist(base, passives, kind, allStatusIds = []) {
  const overrides = {};
  for (const p of passives) {
    if (p.effect_type !== kind || !p.level) continue;
    const id = String(kind === "element_resist" ? p.element_id : p.status_effect_id);
    const level = p.level;
    const cur = overrides[id];
    if (!cur || STRENGTH.indexOf(level) > STRENGTH.indexOf(cur)) overrides[id] = level;
  }
  const result = { ...base, ...overrides };
  if (kind === "status_resist") return applyStatusResistSteps(result, passives, allStatusIds);
  return result;
}
var LADDER = ["weak", "normal", "resist", "adapt", "immune"];
function applyStatusResistSteps(base, passives, allStatusIds = []) {
  const steps = passives.filter((p) => p.effect_type === "status_resist_step" && num(p.value) !== 0);
  if (steps.length === 0) return base;
  const total = /* @__PURE__ */ new Map();
  for (const p of steps) {
    const ids = p.status_effect_id !== null ? [p.status_effect_id] : allStatusIds;
    for (const id of ids) total.set(String(id), (total.get(String(id)) ?? 0) + Math.trunc(num(p.value)));
  }
  const result = { ...base };
  for (const [id, n] of total) result[id] = stepResist(base[id] ?? "normal", n);
  return result;
}
function stepResist(level, n) {
  if (level === "reflect" || level === "absorb") {
    if (n >= 0) return level;
    level = "immune";
  }
  const i = LADDER.indexOf(level) + n;
  return LADDER[Math.max(0, Math.min(LADDER.length - 1, i))];
}
function skillModsOf(passives) {
  const kinds = { skill_mp: "mp", skill_power: "power", skill_chance: "chance" };
  return passives.filter((p) => p.effect_type in kinds).map((p) => ({
    kind: kinds[p.effect_type],
    mode: p.mode === "fixed" ? "fixed" : "percent",
    value: num(p.value),
    ...p.target_skill_id !== null ? { skillId: p.target_skill_id } : {},
    ...p.target_element_id !== null ? { elementId: p.target_element_id } : {},
    ...p.target_category !== null ? { category: p.target_category } : {}
  }));
}
function modMatches(mod, skill) {
  if (skill.id === 0) return false;
  if (mod.skillId !== void 0) return mod.skillId === skill.id;
  if (mod.elementId !== void 0) return mod.elementId === skill.element_id;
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
function chanceBonus(mods, skill) {
  return (mods ?? []).filter((m) => m.kind === "chance" && modMatches(m, skill)).reduce((s, m) => s + m.value, 0);
}
function expRateOf(passives) {
  return Math.max(0, 1 + passives.filter((p) => p.effect_type === "exp_rate").reduce((s, p) => s + num(p.value), 0) / 100);
}
function pericaRateOf(passives) {
  return Math.max(0, 1 + passives.filter((p) => p.effect_type === "perica_rate").reduce((s, p) => s + num(p.value), 0) / 100);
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
    const mine = (own.data ?? []).filter((r) => u.monsterId && r.monster_id === u.monsterId).map((r) => r.skill_id);
    return mine.length ? mine : (species.data ?? []).filter((r) => r.species_id === u.speciesId).map((r) => r.skill_id);
  };
  const allIds = [...new Set(units.flatMap(idsOf))];
  const [skills, passives] = await Promise.all([
    allIds.length ? supabase.from("Skills").select("id, category").in("id", allIds) : Promise.resolve({ data: [], error: null }),
    allIds.length ? supabase.from("Skill_Passives").select("skill_id, effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category").in("skill_id", allIds).order("sort_order") : Promise.resolve({ data: [], error: null })
  ]);
  if (skills.error) throw new Error(skills.error.message);
  if (passives.error) throw new Error(passives.error.message);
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
          passives: (passives.data ?? []).filter((p) => passive.includes(p.skill_id))
        }
      ];
    })
  );
}
async function partyPericaRate(supabase, userId) {
  const { data: party, error } = await supabase.from("Player_Monsters").select("id, species_id, party_slot").eq("owner_id", userId).not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  if (!party?.length) return 1;
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id }))
  );
  return pericaRateOf([...units.values()].flatMap((u) => u.passives));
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
  SS: { code: "SS", exp_rate: 2, recruit_rate: 1e-3 },
  S: { code: "S", exp_rate: 1.8, recruit_rate: 5e-3 },
  A: { code: "A", exp_rate: 1.6, recruit_rate: 0.01 },
  B: { code: "B", exp_rate: 1.4, recruit_rate: 0.02 },
  C: { code: "C", exp_rate: 1.2, recruit_rate: 0.05 },
  D: { code: "D", exp_rate: 1, recruit_rate: 0.1 },
  E: { code: "E", exp_rate: 0.8, recruit_rate: 0.2 }
};
function toRankTable(rows2) {
  const table = { ...DEFAULT_RANK_TABLE };
  for (const row of rows2) {
    table[row.code] = {
      ...row,
      exp_rate: Number(row.exp_rate),
      recruit_rate: Number(row.recruit_rate)
    };
  }
  return table;
}
function getRank(rank, table = DEFAULT_RANK_TABLE) {
  if (rank === null || !(rank in table)) {
    throw new Error(`ランクが未設定または不正です: ${rank}`);
  }
  return table[rank];
}

// src/lib/game/battle.ts
var BATTLE = {
  critRate: 0.05,
  critMultiplier: 1.5,
  defendMultiplier: 0.5,
  /** ダメージ・回復量・素早さの揺れ（0.25 なら ±25%） */
  variance: 0.25,
  /** 1 段階で下がる割合（%）。ステータスアップも 1 段階でこの割合だけ上がる */
  downPercentPerStage: 20,
  maxDownStages: 4,
  maxUpStages: 4,
  /**
   * 経験値: 敵 1 体あたり baseExp × expGrowth^(Lv-1) × ランク係数 × 種族の倍率。
   * 必要経験値（1 レベルごとに 1.1 倍）とほぼ同じ割合で増えるので、
   * 近いレベルの敵と戦えば、Lv1 桁は 1〜2 回、Lv30 で 2〜3 回、Lv50 で 4 回前後でレベルが上がる
   */
  baseExp: 25,
  expGrowth: 1.08,
  /** スタンバイ（場に出ていない生存者）が受け取る割合 */
  standbyExpRate: 0.5,
  fieldSize: 4
};
var DOWN_STATS = ["atk", "def", "int", "spd"];
function itemTargetSide(e) {
  if (e.kind === "recruit_boost") return "enemy";
  return e.target === "all" ? "none" : "ally";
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
    events: []
  };
  for (const f of state.fighters) {
    f.onField = !f.fainted && (f.side === "enemy" || f.slot <= BATTLE.fieldSize);
  }
  const fallen = state.fighters.filter((f) => f.side === "ally" && f.slot <= BATTLE.fieldSize && f.fainted).length;
  for (let i = 0; i < fallen; i++) bringReserve(state, new Recorder());
  state.result = judge(state);
  return state;
}
var fieldOf = (s, side) => s.fighters.filter((f) => f.side === side && f.onField && !f.fainted);
var reservesOf = (s) => s.fighters.filter((f) => f.side === "ally" && !f.onField && !f.fainted).sort((a, b) => a.slot - b.slot);
var get = (s, key) => s.fighters.find((f) => f.key === key);
function effectiveStat(f, stat) {
  if (stat === "hp") return f.hp;
  if (stat === "mp") return f.mp;
  const isDownStat = DOWN_STATS.includes(stat);
  const down = isDownStat ? f.downs[stat] : 0;
  const up = isDownStat ? f.ups?.[stat]?.stages ?? 0 : 0;
  const percent = Math.max(0, 100 + BATTLE.downPercentPerStage * (up - down));
  return Math.floor(f.stats[stat] * percent / 100);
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
function bringReserve(s, log) {
  const next = reservesOf(s)[0];
  if (!next) return;
  next.onField = true;
  log.push(`${next.name} が戦いに加わった！`);
  log.fx({ kind: "enter", target: next.key });
}
function enemyCommands(s, random) {
  return fieldOf(s, "enemy").map((e) => {
    const usable = e.skillIds.map((id) => s.skills[id]).filter((sk) => sk && sk.category !== "passive" && mpCostOf(e, sk) <= e.mp);
    const pick = [FIGHT, ...usable][Math.floor(random() * (usable.length + 1))];
    return pick.id === 0 ? { actor: e.key, type: "fight" } : { actor: e.key, type: "skill", skillId: pick.id };
  });
}
function normalizeCommands(s, commands) {
  const result = [];
  let itemUsed = false;
  const switching = /* @__PURE__ */ new Set();
  for (const ally of fieldOf(s, "ally")) {
    const c = commands.find((x) => x.actor === ally.key);
    if (!c) {
      result.push({ actor: ally.key, type: "fight" });
      continue;
    }
    if (c.type === "skill") {
      const sk = s.skills[c.skillId];
      if (!sk || !ally.skillIds.includes(c.skillId)) throw new Error("その特技は使えません");
    } else if (c.type === "item") {
      if (itemUsed) throw new Error("アイテムは 1 ターンに 1 回までです");
      if (!c.effect) throw new Error("アイテムの効果がわかりません");
      const side = itemTargetSide(c.effect);
      if (side !== "none") {
        const target = c.target ? get(s, c.target) : void 0;
        if (!target || target.side !== side || target.fainted || !target.onField) throw new Error("アイテムの対象が不正です");
      }
      itemUsed = true;
    } else if (c.type === "switch") {
      const w = get(s, c.with);
      if (!w || w.side !== "ally" || w.onField || w.fainted || switching.has(w.key)) {
        throw new Error("交代できる相手ではありません");
      }
      switching.add(w.key);
    }
    result.push(c);
  }
  return result;
}
var priority = (c) => c.type === "switch" || c.type === "defend" ? 0 : c.type === "item" ? 1 : 2;
function runTurn(prev, playerCommands, random = Math.random) {
  if (prev.result) throw new Error("この戦闘は終わっています");
  const s = structuredClone(prev);
  const log = new Recorder();
  const commands = [...normalizeCommands(s, playerCommands), ...enemyCommands(s, random)];
  const speedRoll = new Map(
    commands.map((c) => [c.actor, effectiveStat(get(s, c.actor), "spd") * (1 - BATTLE.variance + random() * BATTLE.variance * 2)])
  );
  commands.sort((a, b) => priority(a) - priority(b) || speedRoll.get(b.actor) - speedRoll.get(a.actor));
  for (const c of commands) {
    if (s.result) break;
    const actor = get(s, c.actor);
    if (!actor || actor.fainted || !actor.onField) continue;
    act(s, actor, c, log, random);
    s.result = judge(s);
  }
  for (const f of s.fighters) f.defending = false;
  if (!s.result) countDownUps(s, log);
  if (s.result === "won") log.push("戦闘に勝利した！");
  if (s.result === "lost") log.push("パーティは全滅してしまった…");
  s.log.push(log.lines);
  (s.events ??= []).push(log.groups);
  s.turn += 1;
  return s;
}
function countDownUps(s, log) {
  let begun = false;
  for (const f of s.fighters) {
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
function applyItemTo(f, e, log) {
  switch (e.kind) {
    case "heal_hp": {
      const amount = e.mode === "percent" ? Math.floor(f.stats.hp * e.amount / 100) : e.amount;
      const healed = Math.max(0, Math.min(amount, f.stats.hp - f.hp));
      f.hp += healed;
      log.push(`${f.name} の HP が ${healed} 回復した。`);
      log.fx({ kind: "heal", target: f.key, amount: healed, hp: f.hp });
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
      const had = DOWN_STATS.some((k) => f.downs[k] > 0);
      f.downs = noDowns();
      log.push(had ? `${f.name} のステータスダウンが治った！` : `${f.name} には治すものがなかった。`);
      log.fx({ kind: "cure", target: f.key });
      return;
    }
  }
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
    case "enemy":
    case "ally": {
      const pool = target === "enemy" ? foes : friends;
      const c = chosen ? pool.find((f) => f.key === chosen) : void 0;
      return c ? [c] : pool.length ? [pool[Math.floor(random() * pool.length)]] : [];
    }
  }
}
function act(s, actor, c, log, random) {
  switch (c.type) {
    case "defend":
      actor.defending = true;
      log.begin(actor.key, "防御");
      log.push(`${actor.name} は身を守っている。`);
      log.fx({ kind: "defend", target: actor.key });
      return;
    case "switch": {
      const w = get(s, c.with);
      if (!w || w.fainted || w.onField) return;
      actor.onField = false;
      w.onField = true;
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
      for (const t of alive) applyItemTo(t, e, log);
      return;
    }
    case "fight":
    case "skill": {
      const skill = c.type === "fight" ? FIGHT : skillOf(s, c.skillId);
      if (!skill) return;
      log.begin(actor.key, skill.id === 0 ? "攻撃" : skill.name);
      const mpCost = mpCostOf(actor, skill);
      if (mpCost > actor.mp) {
        log.push(`${actor.name} は ${skill.name} を使おうとしたが、MP が足りない！`);
        log.fx({ kind: "nomp", target: actor.key });
        return;
      }
      actor.mp -= mpCost;
      if (mpCost > 0) log.fx({ kind: "mp", target: actor.key, mp: actor.mp });
      log.push(skill.id === 0 ? `${actor.name} の攻撃！` : `${actor.name} の ${skill.name}！`);
      for (const t of pickTargets(s, actor, skill.target, c.target, random)) {
        if (t.fainted) continue;
        applySkillTo(s, actor, t, skill, log, random);
      }
    }
  }
}
function applySkillTo(s, actor, target, skill, log, random) {
  if (random() * 100 >= skill.accuracy) {
    log.push(`${target.name} には当たらなかった。`);
    log.fx({ kind: "miss", target: target.key });
    return;
  }
  if (skill.category === "heal") {
    const amount = Math.max(
      1,
      Math.floor(effectiveStat(actor, skill.attack_stat) * (modifiedPower(actor.skillMods, skill) / 100) * (1 - BATTLE.variance + random() * BATTLE.variance * 2))
    );
    const healed = Math.min(amount, target.stats.hp - target.hp);
    target.hp += healed;
    log.push(`${target.name} の HP が ${healed} 回復した。`);
    log.fx({ kind: "heal", target: target.key, amount: healed, hp: target.hp });
  }
  if (skill.category === "attack") {
    let base = effectiveStat(actor, skill.attack_stat) * modifiedPower(actor.skillMods, skill) / 100 - effectiveStat(target, skill.defense_stat) / 2;
    base *= 1 - BATTLE.variance + random() * BATTLE.variance * 2;
    const crit = random() < BATTLE.critRate;
    if (crit) {
      base *= BATTLE.critMultiplier;
      log.push("会心の一撃！");
    }
    if (target.defending) base *= BATTLE.defendMultiplier;
    base = Math.max(1, Math.floor(base));
    const el = skill.element_id === null ? null : String(skill.element_id);
    const level = (f) => el === null ? "normal" : f.elementResist[el] ?? "normal";
    applyHit(s, actor, target, "damage", base, level, log, random, (f, r, info) => {
      if (r.type === "absorb") {
        const healed = Math.min(r.amount, f.stats.hp - f.hp);
        f.hp += healed;
        log.push(`${f.name} は攻撃を吸収して HP が ${healed} 回復した！`);
        log.fx({ kind: "heal", target: f.key, amount: healed, hp: f.hp, absorb: true });
      } else {
        damage(s, f, r.amount, log, { crit, level: info.level, via: info.via });
      }
    });
  }
  for (const eff of skill.effects) {
    const def = s.statusEffects[eff.status_effect_id];
    if (!def || target.fainted) continue;
    const id = String(def.id);
    const chance = Math.min(100, eff.chance + chanceBonus(actor.skillMods, skill));
    applyHit(s, actor, target, "status", chance / 100, (f) => f.statusResist[id] ?? "normal", log, random, (f, r) => {
      if (random() >= r.amount) {
        log.push(`${f.name} には ${def.name} の効果がなかった。`);
        log.fx({ kind: "resist", target: f.key });
        return;
      }
      const before = f.downs[def.stat];
      f.downs[def.stat] = Math.min(BATTLE.maxDownStages, before + def.stages);
      log.fx({ kind: "down", target: f.key, stat: def.stat, stages: f.downs[def.stat], changed: f.downs[def.stat] !== before });
      log.push(
        f.downs[def.stat] === before ? `${f.name} の ${def.name} はこれ以上効かない。` : `${f.name} に ${def.name}！（${f.downs[def.stat]} 段階）`
      );
    });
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
function damage(s, f, amount, log, extra = {}) {
  f.hp = Math.max(0, f.hp - amount);
  log.push(`${f.name} に ${amount} のダメージ！`);
  log.fx({ kind: "damage", target: f.key, amount, hp: f.hp, ...extra });
  if (f.hp === 0) {
    f.fainted = true;
    f.onField = false;
    log.push(`${f.name} は倒れた！`);
    log.fx({ kind: "faint", target: f.key });
    if (f.side === "ally") bringReserve(s, log);
  }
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
function healAmount(max, value, mode) {
  return mode === "percent" ? Math.floor(max * value / 100) : Math.floor(value);
}

// src/lib/game/growth.ts
var GROWTH = {
  /** Lv1→2 の必要経験値の基準 */
  baseExp: 50,
  /** レベルごとの必要経験値の増加率（1.1 = 毎レベル1割増） */
  expGrowth: 1.1,
  /**
   * Lv50 までに増える量 = (flat + 図鑑の初期値 × rate) × 49。途中の伸び方は curveExponent で決まる
   * Lv50 の目安: HP 初期値10〜50 → 約500〜1000 / MP 10〜50 → 100〜500 /
   *             その他 5〜30 → 約200〜500（atk〜spd の合計は 588 + 初期値合計 × 11.8）
   */
  statGrowth: {
    hp: { flat: 8, rate: 0.23 },
    mp: { flat: 0, rate: 0.184 },
    atk: { flat: 3, rate: 0.22 },
    def: { flat: 3, rate: 0.22 },
    int: { flat: 3, rate: 0.22 },
    spd: { flat: 3, rate: 0.22 }
  },
  /**
   * 成長カーブの指数。Lv50 までの成長量（上の flat + rate × 49 レベル分）を、
   * (上がったレベル数 / 49) ^ curveExponent の割合で配分する。
   * 1 なら毎レベル同じだけ伸びる。1 より大きいほど序盤の伸びがなだらかになり、Lv50 の値は変わらない
   */
  curveExponent: 1.3,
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
function statsAt(species, monster) {
  const growthBonus = toBonusMap(monster.growth_bonus);
  const statBonus = toBonusMap(monster.stat_bonus);
  const grownLevels = Math.min(monster.level, GROWTH.growthStopLevel) - 1;
  const result = {};
  for (const stat of STATS2) {
    const base = species[stat] ?? 0;
    const { flat, rate } = GROWTH.statGrowth[stat];
    const span = GROWTH.growthStopLevel - 1;
    const total = (flat + base * rate) * span * (1 + (growthBonus[stat] ?? 0));
    const curved = Math.floor(total * Math.pow(grownLevels / span, GROWTH.curveExponent));
    const growth = Math.max(curved, GROWTH.minGrowthPerLevel * grownLevels);
    const bonus = monster[`alloc_${stat}`] * GROWTH.allocationGain[stat] + Math.floor(statBonus[stat] ?? 0);
    result[stat] = base + growth + bonus;
  }
  return result;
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
  const chances = candidates.map((c) => ({
    id: c.id,
    probability: recruitProbability(c, ownedSpeciesIds, options.ranks)
  }));
  const hits = candidates.filter((_, i) => random() < chances[i].probability);
  if (hits.length === 0) return { chances, joined: null };
  const probOf = (id) => chances.find((c) => c.id === id).probability;
  const lowest = Math.min(...hits.map((h) => probOf(h.id)));
  const pool = hits.filter((h) => probOf(h.id) === lowest);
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

// src/lib/game/battle-server.ts
var NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
async function loadSpeciesData(supabase, speciesIds) {
  const [species, statusRes, elementOverrides, matchups] = await Promise.all([
    supabase.from("Monster_Species").select("*").in("id", speciesIds),
    supabase.from("Species_Status_Resistances").select("species_id, status_effect_id, level").in("species_id", speciesIds),
    supabase.from("Species_Element_Resistances").select("species_id, element_id, level").in("species_id", speciesIds),
    supabase.from("Element_Matchups").select("attack_element_id, defense_element_id, level")
  ]);
  const byId = new Map(rows(species).map((s) => [s.id, s]));
  const elementResist = (s) => {
    const r = {};
    for (const m of rows(matchups)) {
      if (s.element_id !== null && m.defense_element_id === s.element_id) {
        r[String(m.attack_element_id)] = m.level;
      }
    }
    for (const o of rows(elementOverrides)) {
      if (o.species_id === s.id) r[String(o.element_id)] = o.level;
    }
    return r;
  };
  const statusResist = (id) => Object.fromEntries(
    rows(statusRes).filter((r) => r.species_id === id).map((r) => [String(r.status_effect_id), r.level])
  );
  return { byId, elementResist, statusResist };
}
async function loadSkillDefs(supabase, skillIds) {
  if (skillIds.length === 0) return [];
  const [skills, effects] = await Promise.all([
    supabase.from("Skills").select("*").in("id", skillIds),
    supabase.from("Skill_Effects").select("skill_id, status_effect_id, chance").in("skill_id", skillIds)
  ]);
  return rows(skills).map((s) => ({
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
    effects: rows(effects).filter((e) => e.skill_id === s.id).map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) }))
  }));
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
async function buildBattle(supabase, userId, enemies, boss, carried) {
  const party = rows(
    await supabase.from("Player_Monsters").select("*").eq("owner_id", userId).not("party_slot", "is", null).order("party_slot")
  );
  if (!party.some((m) => (m.party_slot ?? 99) <= 4)) {
    throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
  }
  const speciesIds = [.../* @__PURE__ */ new Set([...party.map((m) => m.species_id), ...enemies.map((e) => e.species_id)])];
  const [data, statusIdRows] = await Promise.all([
    loadSpeciesData(supabase, speciesIds),
    supabase.from("Status_Effects").select("id")
  ]);
  const allStatusIds = rows(statusIdRows).map((r) => r.id);
  const unitSkills = await loadUnitSkills(supabase, [
    ...party.map((m) => ({ key: `a${m.party_slot}`, monsterId: m.id, speciesId: m.species_id })),
    ...enemies.map((e) => ({ key: e.id, monsterId: null, speciesId: e.species_id }))
  ]);
  const withPassives = (f) => {
    const u = unitSkills.get(f.key);
    if (!u) return f;
    return {
      ...f,
      skillIds: u.active,
      stats: applyPassiveStats(f.stats, u.passives),
      elementResist: applyPassiveResist(f.elementResist, u.passives, "element_resist"),
      statusResist: applyPassiveResist(f.statusResist, u.passives, "status_resist", allStatusIds),
      skillMods: skillModsOf(u.passives),
      expRate: expRateOf(u.passives),
      passiveSkillIds: u.passive
    };
  };
  const allies = party.map((m) => {
    const s = data.byId.get(m.species_id);
    return withPassives({
      key: `a${m.party_slot}`,
      side: "ally",
      name: m.nickname ?? s.name,
      speciesId: s.id,
      monsterId: m.id,
      imagePath: s.image_path,
      level: m.level,
      rank: s.rank,
      expMultiplier: Number(s.exp_multiplier),
      isBoss: false,
      slot: m.party_slot,
      stats: statsAt(s, m),
      hp: carried[m.id]?.hp,
      mp: carried[m.id]?.mp,
      skillIds: [],
      elementResist: data.elementResist(s),
      statusResist: data.statusResist(s.id)
    });
  });
  const foes = enemies.map((e, i) => {
    const s = data.byId.get(e.species_id);
    return withPassives({
      key: e.id,
      side: "enemy",
      name: s.name,
      speciesId: s.id,
      monsterId: null,
      imagePath: s.image_path,
      level: e.level,
      rank: s.rank,
      expMultiplier: Number(s.exp_multiplier),
      isBoss: e.isBoss,
      slot: i + 1,
      stats: statsAt(s, { level: e.level, ...NO_ALLOC }),
      skillIds: [],
      elementResist: data.elementResist(s),
      statusResist: data.statusResist(s.id)
    });
  });
  for (const f of foes) if (!f.isBoss) f.name = `野生の${f.name}`;
  distinguishNames(foes);
  distinguishNames(allies);
  const skillIds = [...new Set([...allies, ...foes].flatMap((f) => [...f.skillIds, ...f.passiveSkillIds ?? []]))];
  const [skills, effects, levels] = await Promise.all([
    loadSkillDefs(supabase, skillIds),
    supabase.from("Status_Effects").select("id, name, effect_type, stat, stages"),
    supabase.from("Resistance_Levels").select("code, name, multiplier, effect")
  ]);
  return createBattle({
    allies,
    enemies: foes,
    skills,
    statusEffects: rows(effects).filter((e) => e.stat).map((e) => ({ id: e.id, name: e.name, effect_type: "stat_down", stat: e.stat, stages: e.stages })),
    resistance: toResistanceTable(rows(levels)),
    boss
  });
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
  const position = one(
    await supabase.from("Expeditions").select("position").eq("id", battle.expedition_id).single()
  ).position;
  const details = check(
    await supabase.rpc("commit_battle_turn", {
      p_battle_id: battleId,
      p_expected_turn: battle.turn,
      p_state: next,
      p_item_id: itemId,
      p_result: next.result,
      p_exp: exp,
      p_party_state: partyState(next),
      p_recruit: recruit,
      p_event: {
        type: "battle_end",
        position: position + 1,
        boss: next.boss,
        outcome: next.result === "won" ? "win" : "lose",
        recruited: recruit
      },
      p_boss: next.boss,
      // ボスに勝ってクリアしたときのクリア報酬に、パッシブ特技のペリーカの倍率をかける
      p_currency_multiplier: next.result === "won" && next.boss ? await partyPericaRate(supabase, userId) : 1
    })
  );
  return { state: next, finished: true, details: { ...details, exp, recruit } };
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
  for (let i = 0; i < count; i++) {
    const e = pickWeighted(area.encounters, random);
    if (!e) break;
    enemies.push({
      id: `e${i + 1}`,
      species_id: e.species_id,
      level: randomInt(e.min_level, e.max_level, random),
      isBoss: false
    });
  }
  return enemies;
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
    const enemies = [...area.bosses].sort((a, b) => a.slot - b.slot).map((b) => ({ id: `boss${b.slot}`, species_id: b.species_id, level: b.level, isBoss: true }));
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
    case "choice":
      return {
        advance: true,
        event: { type: "choice", position: square.position },
        loot: [],
        encounter: null,
        finish: null
      };
  }
  return {
    advance: true,
    event: { type: "nothing", position: square.position },
    loot: [],
    encounter: null,
    finish: null
  };
}

// src/lib/game/expedition.ts
async function loadAreaConfig(supabase, areaId) {
  const area = one(
    await supabase.from("Areas").select("id, min_enemies, max_enemies, is_active, is_tutorial").eq("id", areaId).single()
  );
  if (!area.is_active && !area.is_tutorial) throw new Error("このエリアは現在探索できません");
  const [squares, encounters, loot, bosses] = await Promise.all([
    supabase.from("Area_Squares").select("position, monster_rate, item_rate, chest_rate, choice_rate").eq("area_id", areaId),
    supabase.from("Area_Encounters").select("species_id, weight, min_level, max_level").eq("area_id", areaId),
    supabase.from("Area_Loot").select("source, item_id, currency_code, weight, min_quantity, max_quantity").eq("area_id", areaId),
    supabase.from("Area_Bosses").select("slot, species_id, level").eq("area_id", areaId)
  ]);
  return {
    id: area.id,
    isTutorial: area.is_tutorial,
    min_enemies: area.min_enemies,
    max_enemies: area.max_enemies,
    squares: rows(squares),
    encounters: rows(encounters),
    loot: rows(loot),
    bosses: rows(bosses)
  };
}
async function startExpedition(supabase, userId, areaId) {
  const active = check(
    await supabase.from("Expeditions").select("id, area_id").eq("owner_id", userId).eq("status", "exploring").maybeSingle()
  );
  if (active) return { expeditionId: active.id, resumed: true };
  const area = await loadAreaConfig(supabase, areaId);
  if (area.isTutorial) throw new Error("このエリアはチュートリアル専用です");
  const row = one(
    await supabase.from("Expeditions").insert({ owner_id: userId, area_id: areaId }).select("id").single()
  );
  return { expeditionId: row.id, resumed: false };
}
async function advanceExpedition(supabase, userId, expeditionId, options = {}) {
  const exp = one(
    await supabase.from("Expeditions").select("id, owner_id, area_id, status, position, battle_id, party_state").eq("id", expeditionId).single()
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中です");
  const area = await loadAreaConfig(supabase, exp.area_id);
  const plan = planStep(area, exp.position, { random: options.random });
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
  if (plan.encounter) {
    const state = await buildBattle(
      supabase,
      userId,
      plan.encounter.enemies,
      plan.encounter.boss,
      exp.party_state
    );
    const battleId = check(
      await supabase.rpc("begin_expedition_battle", {
        p_expedition_id: expeditionId,
        p_expected_position: exp.position,
        p_state: state,
        p_event: plan.event
      })
    );
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId };
  }
  const hasCurrency = plan.loot.some((l) => "currency_code" in l);
  const rate = hasCurrency ? await partyPericaRate(supabase, userId) : 1;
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

// src/lib/game/explore-items.ts
async function loadExpedition(supabase, userId, expeditionId) {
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
  return party.flatMap((m) => {
    if (!m.species) return [];
    const max = applyPassiveStats(statsAt(m.species, m), units.get(m.id)?.passives ?? []);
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
  const exp = await loadExpedition(supabase, userId, expeditionId);
  return {
    members: await loadMembers(supabase, userId, exp.party_state ?? {}),
    expMultiplier: Number(exp.exp_multiplier)
  };
}
async function applyExploreItem(supabase, userId, expeditionId, itemId, monsterId) {
  const exp = await loadExpedition(supabase, userId, expeditionId);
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
    const gained = Math.max(0, Math.min(healAmount(max, value, item.effect_mode), max - now));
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
function fusionCandidates(a, b, allSpecies, recipes, rankRules) {
  const ia = rankIndex(a.species.rank);
  const ib = rankIndex(b.species.rank);
  if (ia < 0 || ib < 0) return [];
  const lower = Math.max(ia, ib);
  const elements = /* @__PURE__ */ new Set([a.species.element_id, b.species.element_id]);
  const result = /* @__PURE__ */ new Map();
  const add = (s, kind) => {
    if (!result.has(s.id)) result.set(s.id, { speciesId: s.id, kind });
  };
  for (const s of allSpecies) {
    if (s.fusion_selectable && elements.has(s.element_id) && rankIndex(s.rank) === lower) add(s, "normal");
  }
  const rule = rankRules.find((r) => r.code === a.species.rank);
  if (ia === ib && lower > 0 && rule?.fusion_rankup_level_sum && a.level + b.level >= rule.fusion_rankup_level_sum) {
    for (const s of allSpecies) {
      if (s.fusion_selectable && elements.has(s.element_id) && rankIndex(s.rank) === lower - 1) add(s, "rankup");
    }
  }
  const pair = [a.species.id, b.species.id].sort((x, y) => x - y).join("-");
  for (const r of recipes) {
    if ([r.parent_a_species_id, r.parent_b_species_id].sort((x, y) => x - y).join("-") === pair) {
      const s = allSpecies.find((x) => x.id === r.child_species_id);
      if (s) result.set(s.id, { speciesId: s.id, kind: "recipe" });
    }
  }
  return [...result.values()];
}
function checkParents(a, b) {
  if (a.id === b.id) return "同じモンスターどうしは合成できません";
  if (a.level < FUSION.minParentLevel || b.level < FUSION.minParentLevel) {
    return `合成できるのは Lv${FUSION.minParentLevel} 以上のモンスターです`;
  }
  return null;
}
function fusionBonuses(a, b) {
  let bestStat = FUSION.growthBonusStats[0];
  let best = -Infinity;
  for (const p of [a, b]) {
    const s = statsAt(p.species, p);
    for (const stat of FUSION.growthBonusStats) {
      if (s[stat] > best) {
        best = s[stat];
        bestStat = stat;
      }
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
function checkSkillChoice(chosen, a, b, slotCost, slots) {
  const allowed = /* @__PURE__ */ new Set([...a.skillIds, ...b.skillIds]);
  if (new Set(chosen).size !== chosen.length) return "同じ特技を 2 つは選べません";
  if (chosen.some((id) => !allowed.has(id))) return "両親が持っていない特技は選べません";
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
  const [species, recipes, ranks, sizes] = await Promise.all([
    supabase.from("Monster_Species").select(SPECIES_COLUMNS),
    supabase.from("Fusion_Recipes").select("parent_a_species_id, parent_b_species_id, child_species_id"),
    supabase.from("Ranks").select("code, fusion_rankup_level_sum, fusion_item_id, fusion_item_quantity, item:Items(name)"),
    supabase.from("Size_Rules").select("size, skill_slots")
  ]);
  return { species: rows(species), recipes: rows(recipes), ranks: rows(ranks), sizes: rows(sizes) };
}
var slotsFor = (size, sizes) => sizes.find((s) => s.size === size)?.skill_slots ?? 5;
async function previewFusion(supabase, userId, a, b) {
  const [pa, pb] = await loadParents(supabase, userId, [a, b]);
  const rules = await loadRules(supabase);
  const err = checkParents(pa, pb);
  const bonus = fusionBonuses(pa, pb);
  const skillIds = [.../* @__PURE__ */ new Set([...pa.skillIds, ...pb.skillIds])];
  const skills = skillIds.length ? rows(await supabase.from("Skills").select("id, name, slot_cost").in("id", skillIds)) : [];
  const owned = rows(await supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", userId));
  const candidates = err ? [] : fusionCandidates(pa, pb, rules.species, rules.recipes, rules.ranks).map((c) => {
    const s = rules.species.find((x) => x.id === c.speciesId);
    const rank = rules.ranks.find((r) => r.code === s.rank);
    return {
      speciesId: s.id,
      name: s.name,
      rank: s.rank,
      elementId: s.element_id,
      kind: c.kind,
      skillSlots: slotsFor(s.size, rules.sizes),
      cost: rank?.fusion_item_id ? {
        itemId: rank.fusion_item_id,
        itemName: rank.item?.name ?? "アイテム",
        quantity: rank.fusion_item_quantity,
        owned: owned.find((o) => o.item_id === rank.fusion_item_id)?.quantity ?? 0
      } : null
    };
  });
  return {
    error: err ?? (candidates.length === 0 ? "この 2 体の組み合わせで生まれるモンスターがいません" : null),
    candidates,
    skills: skillIds.map((id) => skills.find((s) => s.id === id)).filter((s) => !!s).map((s) => ({ id: s.id, name: s.name ?? "特技", slotCost: s.slot_cost })),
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
  const skillErr = checkSkillChoice(skillIds, pa, pb, cost, child.skillSlots);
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
  return { monsterId: row.monster_id, inStorage: row.in_storage };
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
    const party = rows(
      await supabase.from("Player_Monsters").select("party_slot").eq("owner_id", userId).not("party_slot", "is", null)
    );
    const used = new Set(party.map((m) => m.party_slot));
    const free = [1, 2, 3, 4].find((s) => !used.has(s));
    if (free) check(await supabase.from("Player_Monsters").update({ party_slot: free }).eq("id", monsterId));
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
  if (granted && !granted.in_storage) {
    const party = rows(
      await admin.from("Player_Monsters").select("party_slot").eq("owner_id", userId).not("party_slot", "is", null)
    );
    const used = new Set(party.map((m) => m.party_slot));
    const free = [1, 2, 3, 4].find((s) => !used.has(s));
    if (free) check(await admin.from("Player_Monsters").update({ party_slot: free }).eq("id", granted.monster_id));
  }
  return {};
}

// src/edge/game.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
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
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user) return json({ error: "ログインしてください" }, 401);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "リクエストが不正です" }, 400);
  }
  if (typeof body.action !== "string") return json({ error: "action がありません" }, 400);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const result = await handleGameAction(admin, data.user.id, body.action, body.args ?? {}, {
      allowDev: Deno.env.get("ALLOW_DEV_ACTIONS") === "true"
    });
    return json({ result: result ?? {} });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) });
  }
});
