"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { loadStatusIcons } from "@/lib/ui/status-icons";
import { StatusEffectEditor, type EditorStatusEffect } from "./StatusEffectEditor";
import { StatusIconEditor } from "./StatusIconEditor";

/** 状態異常エディタ（管理者のみ）: 状態異常の作成・編集・削除と、種族ごとの耐性 */
export default function StatusEffectsPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: effects }, { data: resistances }, { data: species }, { data: levels }, { data: skillEffects }, icons, { data: skillTypes }, { data: elements }] =
      await Promise.all([
        supabase.from("Status_Effects").select("*").order("id"),
        supabase.from("Species_Status_Resistances").select("species_id, status_effect_id, level"),
        supabase.from("Monster_Species").select("id, name, rank").order("id"),
        supabase.from("Resistance_Levels").select("code, name, sort_order").order("sort_order"),
        supabase.from("Skill_Effects").select("status_effect_id, chance, Skills(name)"),
        loadStatusIcons(supabase).catch(() => ({})),
        supabase.from("Skill_Types").select("id, name").order("sort_order"),
        supabase.from("Elements").select("id, name").order("id"),
      ]);

    const list: EditorStatusEffect[] = (effects ?? []).map((e) => ({
      id: e.id,
      name: e.name,
      description: e.description ?? "",
      effect_type: e.effect_type as EditorStatusEffect["effect_type"],
      stat: (e.stat ?? "atk") as EditorStatusEffect["stat"],
      stages: e.stages,
      turns_min: e.turns_min,
      turns_max: e.turns_max,
      value: e.value == null ? null : Number(e.value),
      chance: e.chance == null ? null : Number(e.chance),
      trigger_status_ids: (e.trigger_status_ids ?? []).map(Number),
      has_resist: e.has_resist,
      skill_type_id: e.skill_type_id,
      element_id: e.element_id,
      barrier_kind: (e.barrier_kind ?? null) as EditorStatusEffect["barrier_kind"],
      trigger_buffs: (Array.isArray(e.trigger_buffs) ? e.trigger_buffs : []) as unknown as EditorStatusEffect["trigger_buffs"],
      resistances: Object.fromEntries(
        (resistances ?? []).filter((r) => r.status_effect_id === e.id).map((r) => [r.species_id, r.level]),
      ),
      usedBy: (skillEffects ?? [])
        .filter((x) => x.status_effect_id === e.id)
        .map((x) => `${x.Skills?.name ?? "?"}（${Number(x.chance)}%）`),
    }));

    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="status" />
          <p className="text-sm opacity-70">
            状態異常の中身と、モンスターごとの耐性を編集します。どの特技で付くかは「特技」の追加効果で設定します。
          </p>
        </header>
        <div className="px-4 pt-4">
          <StatusIconEditor initial={icons} />
        </div>
        <StatusEffectEditor
          effects={list}
          species={species ?? []}
          skillTypes={skillTypes ?? []}
          elements={elements ?? []}
          // 状態異常への耐性に「吸収」は使えない
          levels={(levels ?? []).filter((l) => l.code !== "absorb")}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
