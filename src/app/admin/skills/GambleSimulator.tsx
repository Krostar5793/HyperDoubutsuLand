"use client";

import { useEffect, useMemo, useState } from "react";
import { NumberInput } from "@/components/NumberInput";
import { SlotMachine } from "@/components/battle/SlotMachine";
import { createBattle, runTurn, type BattleState, type Command, type FighterInput, type SkillDef, type StatusEffectDef } from "@/lib/game/battle";
import type { Stats } from "@/lib/game/growth";
import { gambleModsOf, type PassiveRow } from "@/lib/game/passives";
import { faceBoost, symbolBoost, type GambleSpec } from "@/lib/game/gamble";
import { toSkillDefs, toStatusEffectDef, type SkillRows } from "@/lib/game/skill-defs";
import { createClient } from "@/lib/supabase/client";
import type { EditorSkill } from "./SkillEditor";
import type { SlotSymbolRow } from "./GambleEditor";

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const STAT_KEYS: [keyof Stats, string][] = [
  ["hp", "HP"],
  ["mp", "MP"],
  ["atk", "攻撃"],
  ["def", "防御"],
  ["int", "賢さ"],
  ["spd", "素早さ"],
];
/** シミュレーター用の特技 id（保存していない特技） */
const DRAFT_ID = -1;
/** 敵と仲間が使う「何もしない」特技 */
const WAIT: SkillDef = {
  id: -2, name: "様子を見る", category: "support", attack_stat: "atk", defense_stat: "def", power: 0, mp_cost: 0, target: "self", accuracy: 100, element_id: null, effects: [],
};

/** エディタの特技 → DB の行の形（保存前の内容で試すため） */
function toRows(list: EditorSkill[], symbols: SlotSymbolRow[]): SkillRows {
  return {
    skills: list.map((k) => ({ ...k, id: k.id ?? DRAFT_ID }) as unknown as SkillRows["skills"][number]),
    effects: list.flatMap((k) => k.effects.map((e) => ({ skill_id: k.id ?? DRAFT_ID, status_effect_id: e.status_effect_id, chance: e.chance, to_self: !!e.to_self }))),
    buffs: list.flatMap((k) => k.buffs.map((b) => ({ ...b, skill_id: k.id ?? DRAFT_ID }) as unknown as SkillRows["buffs"][number])),
    gamble: list.flatMap((k) => [
      ...k.gamble.faces.map((f) => ({ skill_id: k.id ?? DRAFT_ID, kind: "face", face: f.face, symbol_id: null, count: null, weight: f.weight, result_skill_id: f.skill_id, power_rate: f.power_rate ?? 100, chance_rate: f.chance_rate ?? 100, locked: f.locked ?? false })),
      ...k.gamble.symbols.map((x) => ({ skill_id: k.id ?? DRAFT_ID, kind: "symbol", face: null, symbol_id: x.symbol_id, count: x.count, weight: 1, result_skill_id: x.skill_id, power_rate: x.power_rate ?? 100, chance_rate: x.chance_rate ?? 100 })),
      ...k.gamble.miss.map((m) => ({ skill_id: k.id ?? DRAFT_ID, kind: "miss", face: null, symbol_id: null, count: null, weight: m.weight, result_skill_id: m.skill_id })),
    ]),
    symbols,
  };
}

type Outcome = {
  name: string;
  matched: boolean | null;
  dice: number | null;
  /** 出た特技にかかった威力・付与率（%。ダイスは出目、スロットは揃ったとき） */
  rate: { power: number; chance: number } | null;
  damage: number;
  heal: number;
  lines: string[];
};

/** 1 ターンの結果から、出目・出た特技・与えたダメージ・回復をまとめる */
function outcomeOf(s: BattleState, gambleName: string, spec: GambleSpec | null | undefined): Outcome {
  const groups = s.events?.[s.events.length - 1] ?? [];
  const i = groups.findIndex((g) => g.actor === "a1" && g.label === gambleName);
  const g = groups[i];
  const fx = g?.effects.find((e) => e.kind === "gamble");
  const next = groups[i + 1]?.actor === "a1" ? groups[i + 1] : null;
  const effects = next?.effects ?? [];
  return {
    // スロットで揃ったときは、外れで同じ特技が出たときと分けて数える
    name: `${next?.label ?? "何も起きない"}${fx && fx.kind === "gamble" && fx.symbols && fx.matched ? "（揃った）" : ""}`,
    matched: fx && fx.kind === "gamble" && fx.symbols ? !!fx.matched : null,
    dice: fx && fx.kind === "gamble" ? (fx.dice ?? null) : null,
    rate:
      !fx || fx.kind !== "gamble" || !spec
        ? null
        : spec.kind === "dice" && fx.dice != null
          ? faceBoost(spec.faces.find((f) => f.face === fx.dice))
          : spec.kind === "slot" && fx.matched && fx.symbols?.length
            ? symbolBoost(spec, spec.symbols.find((x) => x.label === fx.symbols![0]))
            : null,
    damage: effects.reduce((n, e) => n + (e.kind === "damage" && e.target.startsWith("e") ? e.amount : 0), 0),
    heal: effects.reduce((n, e) => n + (e.kind === "heal" && e.target.startsWith("a") ? e.amount : 0), 0),
    lines: s.log[s.log.length - 1] ?? [],
  };
}

/**
 * ダイス・スロットの試し打ち（保存していない内容で、戦闘と同じ計算をする）。
 * 使い手・味方 1 体・敵（1〜4 体）を作り、1 ターンだけ戦う。敵は動かない
 */
export function GambleSimulator({ draft, skills, symbols, statusEffects }: { draft: EditorSkill; skills: EditorSkill[]; symbols: SlotSymbolRow[]; statusEffects: { id: number }[] }) {
  const [me, setMe] = useState<Stats>({ hp: 300, mp: 100, atk: 100, def: 60, int: 100, spd: 80 });
  const [foe, setFoe] = useState<Stats>({ hp: 9999, mp: 0, atk: 60, def: 60, int: 60, spd: 1 });
  const [foes, setFoes] = useState(1);
  const [passiveIds, setPassiveIds] = useState<number[]>([]);
  const [last, setLast] = useState<Outcome | null>(null);
  const [many, setMany] = useState<{ n: number; rows: { name: string; count: number; damage: number; heal: number }[]; matched: number; faces: Record<number, number> } | null>(null);
  const [slotSeed, setSlotSeed] = useState<number | null>(null);
  const [defs, setDefs] = useState<{ statusEffects: StatusEffectDef[]; damageRate?: number } | null>(null);

  // 状態異常の定義とダメージ倍率は、戦闘と同じものを読む
  useEffect(() => {
    const supabase = createClient();
    void Promise.all([
      supabase.from("Status_Effects").select("id, name, effect_type, stat, stages, turns_min, turns_max, value, chance, trigger_status_ids, trigger_buffs, has_resist, skill_type_id, element_id, barrier_kind"),
      supabase.from("Battle_Settings").select("damage_rate").maybeSingle(),
    ]).then(([se, bs]) => setDefs({ statusEffects: (se.data ?? []).map((e) => toStatusEffectDef(e)), damageRate: bs.data ? Number(bs.data.damage_rate) : undefined }));
  }, [statusEffects.length]);

  const gamblePassives = skills.filter((k) => k.id !== null && k.category === "passive" && k.passives.some((p) => ["dice_weight", "slot_symbol", "slot_speed"].includes(p.effect_type)));
  const draftId = draft.id ?? DRAFT_ID;
  const skillDefs = useMemo(() => [...toSkillDefs(toRows([...skills.filter((k) => k.id !== draft.id), draft], symbols)), WAIT], [skills, draft, symbols]);
  const mods = gambleModsOf(skills.filter((k) => k.id !== null && passiveIds.includes(k.id)).flatMap((k) => k.passives.map((p) => ({ ...p, skill_id: k.id! }) as PassiveRow)));
  const gambleDef = skillDefs.find((k) => k.id === draftId);

  const fighter = (key: string, side: "ally" | "enemy", slot: number, stats: Stats, name: string, o: Partial<FighterInput> = {}): FighterInput => ({
    key, side, name, speciesId: 0, monsterId: null, level: 50, rank: "C", expMultiplier: 1, isBoss: false, slot, stats, skillIds: [], elementResist: {}, statusResist: {}, ...o,
  });
  const newBattle = (seed?: number) =>
    createBattle({
      allies: [
        fighter("a1", "ally", 1, me, "使い手", { skillIds: [draftId], ...(mods ? { gambleMods: mods } : {}) }),
        // 回復・補助の相手（HP は半分）
        fighter("a2", "ally", 2, me, "仲間", { hp: Math.ceil(me.hp / 2), skillIds: [WAIT.id] }),
      ],
      enemies: Array.from({ length: foes }, (_, i) => fighter(`e${i + 1}`, "enemy", i + 1, foe, `的${foes > 1 ? i + 1 : ""}`, { skillIds: [WAIT.id] })),
      skills: skillDefs,
      statusEffects: defs?.statusEffects ?? [],
      damageRate: defs?.damageRate,
      boss: false,
      // 敵のコマンドをこちらで決める（「様子を見る」）
      pvp: true,
      seed,
    });
  // 敵と仲間は動かない（使い手の結果だけを見る）
  const wait = (key: string): Command => ({ actor: key, type: "skill", skillId: WAIT.id });
  const turn = (s: BattleState, c: Command) =>
    runTurn(s, [c, wait("a2")], Math.random, s.fighters.filter((f) => f.side === "enemy").map((f) => wait(f.key)));

  const once = (stops?: number[], seed?: number) => {
    const s = turn(newBattle(seed), { actor: "a1", type: "skill", skillId: draftId, ...(stops ? { slotStops: stops } : {}) });
    setLast(outcomeOf(s, gambleDef?.name ?? draft.name, gambleDef?.gamble));
  };
  const runMany = (n: number) => {
    const counts = new Map<string, { count: number; damage: number; heal: number }>();
    const faces: Record<number, number> = {};
    let matched = 0;
    for (let i = 0; i < n; i++) {
      const o = outcomeOf(turn(newBattle(), { actor: "a1", type: "skill", skillId: draftId }), gambleDef?.name ?? draft.name, gambleDef?.gamble);
      const c = counts.get(o.name) ?? { count: 0, damage: 0, heal: 0 };
      counts.set(o.name, { count: c.count + 1, damage: c.damage + o.damage, heal: c.heal + o.heal });
      if (o.matched) matched++;
      if (o.dice !== null) faces[o.dice] = (faces[o.dice] ?? 0) + 1;
    }
    setMany({ n, matched, faces, rows: [...counts].map(([name, c]) => ({ name, ...c })).sort((a, b) => b.count - a.count) });
  };

  if (!gambleDef?.gamble) return null;
  const statInputs = (v: Stats, set: (s: Stats) => void) => (
    <div className="flex flex-wrap gap-2">
      {STAT_KEYS.map(([k, l]) => (
        <label key={k} className="flex items-center gap-1 text-xs">
          {l}
          <NumberInput min={1} value={v[k]} onChange={(e) => set({ ...v, [k]: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })} className={`${box} w-20`} />
        </label>
      ))}
    </div>
  );
  const pct = (x: number, n: number) => `${Math.round((x / n) * 1000) / 10}%`;

  return (
    <section className="space-y-3 rounded-lg border border-sky-500/40 bg-sky-50/50 p-3 text-sm dark:bg-sky-950/20">
      <h3 className="font-semibold">
        🧪 試してみる <span className="text-xs font-normal opacity-60">（保存していない内容のまま、戦闘と同じ計算で 1 ターン使う。敵と仲間は動かない）</span>
      </h3>
      <div className="space-y-1">
        <p className="text-xs font-semibold">使い手（仲間も同じステータスで、HP は半分から）</p>
        {statInputs(me, setMe)}
      </div>
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-xs font-semibold">
          敵
          <select value={foes} onChange={(e) => setFoes(Number(e.target.value))} className={box}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>{n} 体</option>
            ))}
          </select>
        </p>
        {statInputs(foe, setFoe)}
      </div>
      {gamblePassives.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold">使い手のパッシブ</span>
          {gamblePassives.map((k) => (
            <label key={k.id} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={passiveIds.includes(k.id!)}
                onChange={(e) => setPassiveIds(e.target.checked ? [...passiveIds, k.id!] : passiveIds.filter((x) => x !== k.id))}
              />
              {k.name}
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => once()} disabled={!defs} className="rounded bg-sky-600 px-3 py-1 font-semibold text-white disabled:opacity-50">
          1 回使う{gambleDef.gamble.kind === "slot" ? "（ランダムに止める）" : ""}
        </button>
        {gambleDef.gamble.kind === "slot" && (
          <button onClick={() => setSlotSeed(Math.floor(Math.random() * 2 ** 31))} disabled={!defs || slotSeed !== null} className="rounded bg-fuchsia-600 px-3 py-1 font-semibold text-white disabled:opacity-50">
            目押しで使う
          </button>
        )}
        <button onClick={() => runMany(1000)} disabled={!defs} className="rounded border border-sky-600 px-3 py-1 text-sky-700 disabled:opacity-50 dark:text-sky-300">
          1000 回まとめて
        </button>
      </div>
      {slotSeed !== null && gambleDef.gamble.kind === "slot" && (
        <div className="w-80">
          <SlotMachine
            spec={gambleDef.gamble}
            skillId={draftId}
            seed={slotSeed}
            turn={1}
            actor="a1"
            mods={mods}
            onDone={(stops) => {
              once(stops, slotSeed);
              setSlotSeed(null);
            }}
            onCancel={() => setSlotSeed(null)}
          />
        </div>
      )}
      {last && (
        <div className="rounded bg-white p-2 dark:bg-neutral-900">
          <p className="font-semibold">
            → {last.name.replace("（揃った）", "")}
            {last.matched && <span className="ml-2 text-amber-600">揃った</span>}
            {last.rate && (last.rate.power !== 100 || last.rate.chance !== 100) && (
              <span className="ml-2 text-amber-600">（威力 {Math.round(last.rate.power)}%・付与率 {Math.round(last.rate.chance)}%）</span>
            )}
            {last.damage > 0 && <span className="ml-2 text-red-600">ダメージ {last.damage}</span>}
            {last.heal > 0 && <span className="ml-2 text-emerald-600">回復 {last.heal}</span>}
          </p>
          <ul className="mt-1 space-y-0.5 text-xs opacity-80">
            {last.lines.filter((l) => !l.includes(WAIT.name)).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}
      {many && (
        <div className="rounded bg-white p-2 dark:bg-neutral-900">
          <p className="mb-1 font-semibold">
            {many.n} 回使った結果
            {gambleDef.gamble.kind === "slot" && <span className="ml-2 font-normal">揃った {pct(many.matched, many.n)}</span>}
          </p>
          {Object.keys(many.faces).length > 0 && (
            <p className="mb-1 text-xs">
              出目: {Object.entries(many.faces).map(([f, n]) => `${f}→${pct(n, many.n)}`).join(" / ")}
            </p>
          )}
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left opacity-60">
                <th>出た特技</th>
                <th className="text-right">回数</th>
                <th className="text-right">割合</th>
                <th className="text-right">平均ダメージ</th>
                <th className="text-right">平均回復</th>
              </tr>
            </thead>
            <tbody>
              {many.rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td className="text-right">{r.count}</td>
                  <td className="text-right">{pct(r.count, many.n)}</td>
                  <td className="text-right">{Math.round(r.damage / r.count)}</td>
                  <td className="text-right">{Math.round(r.heal / r.count)}</td>
                </tr>
              ))}
              <tr className="border-t border-black/10 font-semibold dark:border-white/10">
                <td>1 回あたり</td>
                <td />
                <td />
                <td className="text-right">{Math.round(many.rows.reduce((n, r) => n + r.damage, 0) / many.n)}</td>
                <td className="text-right">{Math.round(many.rows.reduce((n, r) => n + r.heal, 0) / many.n)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {gambleDef.gamble.kind === "dice" && <p className="text-xs opacity-60">ダイスは特技エディタの設定で試します（プレイヤーの「ダイスの表」は使いません）。</p>}
    </section>
  );
}
