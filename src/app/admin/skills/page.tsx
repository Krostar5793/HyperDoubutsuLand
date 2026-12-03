"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { SkillEditor, type EditorSkill } from "./SkillEditor";

/** 特技エディタ（管理者のみ）: 特技の作成・編集・削除 */
export default function SkillsPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: skills }, { data: effects }, { data: elements }, { data: statusEffects }, { data: speciesSkills }] =
      await Promise.all([
        supabase.from("Skills").select("*").order("id"),
        supabase.from("Skill_Effects").select("skill_id, status_effect_id, chance"),
        supabase.from("Elements").select("id, name").order("id"),
        supabase.from("Status_Effects").select("id, name, stat, stages").order("id"),
        supabase.from("Species_Skills").select("skill_id, Monster_Species(name)"),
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
      effects: (effects ?? [])
        .filter((e) => e.skill_id === s.id)
        .map((e) => ({ status_effect_id: e.status_effect_id, chance: Number(e.chance) })),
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
        <SkillEditor skills={list} elements={elements ?? []} statusEffects={statusEffects ?? []} />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
