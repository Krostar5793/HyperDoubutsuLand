"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { ElementEditor } from "./ElementEditor";

/** 属性エディタ（管理者のみ）: 属性の名前・すくみ・種族ごとの上書き */
export default function ElementsPage() {
  const state = useLoad(async (supabase) => {
    const [
      { data: elements },
      { data: matchups },
      { data: overrides },
      { data: species },
      { data: levels },
    ] = await Promise.all([
      supabase.from("Elements").select("id, name").order("id"),
      supabase
        .from("Element_Matchups")
        .select("attack_element_id, defense_element_id, level"),
      supabase
        .from("Species_Element_Resistances")
        .select("species_id, element_id, level"),
      supabase
        .from("Monster_Species")
        .select("id, name, rank, element_id")
        .order("id"),
      supabase
        .from("Resistance_Levels")
        .select("code, name, multiplier, effect")
        .order("sort_order"),
    ]);
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="elements" />
          <p className="text-sm opacity-70">
            属性のすくみと、種族ごとの例外を編集します。耐性の倍率（弱点 ×1.5
            など）は「戦闘」で変えられます。モンスターの属性は「図鑑」、特技の属性は「特技」で選びます。
          </p>
        </header>
        <ElementEditor
          elements={elements ?? []}
          matchups={matchups ?? []}
          overrides={overrides ?? []}
          species={species ?? []}
          levels={(levels ?? []).map((l) => ({
            ...l,
            multiplier: Number(l.multiplier),
          }))}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
