"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { FusionRecipeEditor } from "./FusionRecipeEditor";

/** 合成エディタ（管理者のみ）: 特別な組み合わせと、通常の合成で生まれるか */
export default function FusionAdminPage() {
  const state = useLoad(async (supabase) => {
    const [{ data: recipes }, { data: quad }, { data: species }, { data: elements }] = await Promise.all([
      supabase.from("Fusion_Recipes").select("parent_a_species_id, parent_b_species_id, child_species_id, note").order("id"),
      supabase.from("Fusion_Quad_Recipes").select("a1_species_id, a2_species_id, b1_species_id, b2_species_id, child_species_id, note").order("id"),
      supabase.from("Monster_Species").select("id, name, rank, element_id, fusion_selectable").order("id"),
      supabase.from("Elements").select("id, name"),
    ]);
    const elementName = new Map((elements ?? []).map((e) => [e.id, e.name]));
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="fusion" />
          <p className="text-sm opacity-70">
            通常の合成では、属性が親のどちらかと同じで、ランクが親の低い方と同じモンスターが生まれます。ここでは、それ以外の特別な組み合わせを登録します。
          </p>
        </header>
        <FusionRecipeEditor
          recipes={(recipes ?? []).map((r) => ({ a: r.parent_a_species_id, b: r.parent_b_species_id, c: r.child_species_id, note: r.note ?? "" }))}
          quad={(quad ?? []).map((r) => ({
            a1: r.a1_species_id,
            a2: r.a2_species_id,
            b1: r.b1_species_id,
            b2: r.b2_species_id,
            c: r.child_species_id,
            note: r.note ?? "",
          }))}
          species={(species ?? []).map((s) => ({
            id: s.id,
            name: s.name,
            rank: s.rank,
            element: s.element_id === null ? "属性なし" : (elementName.get(s.element_id) ?? "？"),
            selectable: s.fusion_selectable,
          }))}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
