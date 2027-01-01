"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { SkillEditor, type EditorSkill } from "./SkillEditor";

/** 特技エディタ（管理者のみ）: 特技の作成・編集・削除 */
export default function SkillsPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: skills }, { data: effects }, { data: elements }, { data: statusEffects }, { data: speciesSkills }, { data: passives }, { data: levels }, { data: buffs }, { data: skillTypes }, { data: gambleRows }, { data: slotSymbols }] =
      await Promise.all([
        supabase.from("Skills").select("*").order("id"),
        supabase.from("Skill_Effects").select("skill_id, status_effect_id, chance, to_self"),
        supabase.from("Elements").select("id, name").order("id"),
        supabase.from("Status_Effects").select("id, name, effect_type, stat, stages, has_resist").order("id"),
        supabase.from("Species_Skills").select("skill_id, Monster_Species(name)"),
        supabase.from("Skill_Passives").select("*").order("sort_order"),
        supabase.from("Resistance_Levels").select("code, name, sort_order").order("sort_order"),
        supabase.from("Skill_Buffs").select("*").order("sort_order"),
        supabase.from("Skill_Types").select("id, name").order("sort_order"),
        supabase.from("Skill_Gamble").select("*").order("sort_order"),
        supabase.from("Slot_Symbols").select("id, name, label, color, image_path").order("sort_order"),
      ]);

    const list: EditorSkill[] = (skills ?? []).map((s) => ({
      id: s.id,
      name: s.name ?? "",
      description: s.description ?? "",
      category: s.category as EditorSkill["category"],
      attack_stat: s.attack_stat,
      defense_stat: s.defense_stat,
      power: Number(s.power),
      mp_cost: s.mp_cost,
      target: s.target as EditorSkill["target"],
      accuracy: Number(s.accuracy),
      element_id: s.element_id,
      slot_cost: s.slot_cost,
      hits_min: s.hits_min,
      hits_max: s.hits_max,
      hits_chance: Number(s.hits_chance),
      hits_only: s.hits_only,
      crit_rate: s.crit_rate === null ? null : Number(s.crit_rate),
      skill_type_id: s.skill_type_id,
      self_faint: s.self_faint,
      self_hp_percent: s.self_hp_percent === null ? null : Number(s.self_hp_percent),
      self_condition: s.self_condition as "always" | "hit" | "miss",
      drain_percent: s.drain_percent === null ? null : Number(s.drain_percent),
      stat_curve: Array.isArray(s.stat_curve) ? (s.stat_curve as EditorSkill["stat_curve"]) : [],
      status_bonus: Array.isArray(s.status_bonus) ? (s.status_bonus as EditorSkill["status_bonus"]) : [],
      stat_ref_percent: s.stat_ref_percent == null ? null : Number(s.stat_ref_percent),
      ignore_substitute: s.ignore_substitute ?? false,
      speed_mod: s.speed_mod ?? null,
      revive_chance: s.revive_chance == null ? null : Number(s.revive_chance),
      revive_hp_percent: Number(s.revive_hp_percent),
      gamble_kind: (s.gamble_kind as EditorSkill["gamble_kind"]) ?? null,
      slot_reels: s.slot_reels,
      slot_speed: Number(s.slot_speed),
      slot_power_rate: Number(s.slot_power_rate),
      slot_chance_rate: Number(s.slot_chance_rate),
      gamble: {
        faces: (gambleRows ?? []).filter((g) => g.skill_id === s.id && g.kind === "face").map((g) => ({ face: g.face ?? 1, weight: Number(g.weight), skill_id: g.result_skill_id, power_rate: Number(g.power_rate), chance_rate: Number(g.chance_rate), locked: g.locked })),
        symbols: (gambleRows ?? []).filter((g) => g.skill_id === s.id && g.kind === "symbol").map((g) => ({ symbol_id: g.symbol_id ?? 0, count: g.count ?? 1, skill_id: g.result_skill_id, power_rate: Number(g.power_rate), chance_rate: Number(g.chance_rate) })),
        miss: (gambleRows ?? []).filter((g) => g.skill_id === s.id && g.kind === "miss" && g.result_skill_id).map((g) => ({ skill_id: g.result_skill_id!, weight: Number(g.weight) })),
      },
      effects: (effects ?? [])
        .filter((e) => e.skill_id === s.id)
        .map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance), to_self: e.to_self })),
      passives: (passives ?? [])
        .filter((p) => p.skill_id === s.id)
        .map((p) => ({
          effect_type: p.effect_type,
          stat: p.stat,
          mode: p.mode,
          value: p.value === null ? null : Number(p.value),
          element_id: p.element_id,
          status_effect_id: p.status_effect_id,
          level: p.level,
          target_skill_id: p.target_skill_id,
          target_element_id: p.target_element_id,
          target_category: p.target_category,
          min_count: p.min_count,
          max_count: p.max_count,
          skill_type_id: p.skill_type_id,
          chance: p.chance === null ? null : Number(p.chance),
          dice_face: p.dice_face,
          slot_symbol_id: p.slot_symbol_id,
        })),
      buffs: (buffs ?? [])
        .filter((b) => b.skill_id === s.id)
        .map((b) => ({
          kind: b.kind as "stat_up" | "cure",
          stat: b.stat,
          stats: b.stats,
          status_ids: b.status_ids,
          percent: b.percent === null ? null : Number(b.percent),
          turns_min: b.turns_min,
          turns_max: b.turns_max,
          chance: Number(b.chance),
          to_self: b.to_self,
        })),
      usedBy: (speciesSkills ?? [])
        .filter((x) => x.skill_id === s.id)
        .map((x) => x.Monster_Species?.name ?? "?"),
    }));

    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="skills" />
          <p className="text-sm opacity-70">
            特技の中身を編集します。どのモンスターが最初から覚えているかは「図鑑」で設定します。
          </p>
        </header>
        <SkillEditor skills={list} elements={elements ?? []} statusEffects={statusEffects ?? []} levels={levels ?? []} skillTypes={skillTypes ?? []} slotSymbols={slotSymbols ?? []} />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
