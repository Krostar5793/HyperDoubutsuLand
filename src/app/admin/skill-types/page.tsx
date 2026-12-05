"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { SkillTypeEditor } from "./SkillTypeEditor";

/** 特技のタイプ（管理者のみ）: タイプの一覧と、種族ごとのタイプへの耐性 */
export default function SkillTypesPage() {
  const state = useLoad(async (supabase) => {
    const [{ data: types }, { data: species }, { data: resist }, { data: levels }, { data: skills }] = await Promise.all([
      supabase.from("Skill_Types").select("id, name").order("sort_order"),
      supabase.from("Monster_Species").select("id, name, rank").order("id"),
      supabase.from("Species_Type_Resistances").select("species_id, skill_type_id, level"),
      supabase.from("Resistance_Levels").select("code, name, sort_order").order("sort_order"),
      supabase.from("Skills").select("name, skill_type_id").not("skill_type_id", "is", null),
    ]);
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="skillTypes" />
          <p className="text-sm opacity-70">
            特技のタイプ（踊り・打撃など）と、種族ごとの耐性を編集します。耐性はそのタイプの特技のダメージと、ステータスダウンの付与率に効きます。特技のタイプは「特技」で選びます。
          </p>
        </header>
        <SkillTypeEditor
          types={types ?? []}
          species={species ?? []}
          resist={resist ?? []}
          levels={(levels ?? []).filter((l) => ["weak", "normal", "resist", "adapt", "immune"].includes(l.code))}
          usedBy={(skills ?? []).map((k) => ({ name: k.name ?? "", typeId: k.skill_type_id! }))}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
