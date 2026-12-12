"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { EquipmentEditor, type EditorEquipment } from "./EquipmentEditor";

/** 装備エディタ（管理者のみ）: 装備の作成・編集・削除。効果はパッシブ特技と同じ */
export default function EquipmentsAdminPage() {
  const state = useLoad(async (supabase) => {
    const [{ data: equipments }, { data: effects }, { data: skills }, { data: elements }, { data: statusEffects }, { data: levels }, { data: owned }, { data: materials }, { data: items }, { data: skillTypes }] =
      await Promise.all([
        supabase.from("Equipments").select("*").order("id"),
        supabase.from("Equipment_Effects").select("*").order("sort_order"),
        supabase.from("Skills").select("id, name, category").order("id"),
        supabase.from("Elements").select("id, name").order("id"),
        supabase.from("Status_Effects").select("id, name, effect_type, has_resist").order("id"),
        supabase.from("Resistance_Levels").select("code, name, sort_order").order("sort_order"),
        supabase.rpc("equipment_holder_stats"),
        supabase.from("Equipment_Materials").select("*"),
        supabase.from("Items").select("id, name").order("id"),
        supabase.from("Skill_Types").select("id, name").order("sort_order"),
      ]);
    const list: EditorEquipment[] = (equipments ?? []).map((e) => {
      const stat = (owned ?? []).find((o) => o.equipment_id === e.id);
      return {
        id: e.id,
        name: e.name,
        description: e.description ?? "",
        image_path: e.image_path,
        growth_per_level: Number(e.growth_per_level),
        sell_price: e.sell_price,
        effects: (effects ?? [])
          .filter((x) => x.equipment_id === e.id)
          .map((x) => ({
            effect_type: x.effect_type,
            stat: x.stat,
            mode: x.mode,
            value: x.value === null ? null : Number(x.value),
            element_id: x.element_id,
            status_effect_id: x.status_effect_id,
            level: x.level,
            target_skill_id: x.target_skill_id,
            target_element_id: x.target_element_id,
            target_category: x.target_category,
            min_count: x.min_count,
            max_count: x.max_count,
            skill_type_id: x.skill_type_id,
            chance: x.chance === null ? null : Number(x.chance),
          })),
        forge: {
          craft_cost: e.craft_cost,
          upgrade_cost: e.upgrade_cost,
          craft: (materials ?? []).filter((m) => m.equipment_id === e.id && m.purpose === "craft").map((m) => ({ item_id: m.item_id, quantity: m.quantity })),
          upgrade: (materials ?? []).filter((m) => m.equipment_id === e.id && m.purpose === "upgrade").map((m) => ({ item_id: m.item_id, quantity: m.quantity })),
        },
        holders: Number(stat?.holders ?? 0),
        total: Number(stat?.total ?? 0),
      };
    });
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="equipments" />
          <p className="text-sm opacity-70">装備の中身を編集します。効果はパッシブ特技と同じものが使え、身に着けたモンスターに効きます。</p>
        </header>
        <EquipmentEditor
          equipments={list}
          skills={(skills ?? []).filter((k) => k.category !== "passive").map((k) => ({ id: k.id, name: k.name ?? `#${k.id}` }))}
          elements={elements ?? []}
          statusEffects={statusEffects ?? []}
          levels={levels ?? []}
          items={items ?? []}
          skillTypes={skillTypes ?? []}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
