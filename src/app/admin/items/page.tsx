"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { loadStatusIcons } from "@/lib/ui/status-icons";
import { ChestIconEditor } from "./ChestIconEditor";
import { HouseSettingsEditor } from "./HouseSettingsEditor";
import { ItemEditor, type EditorItem } from "./ItemEditor";

/** アイテムエディタ（管理者のみ）: アイテムの作成・編集・削除 */
export default function ItemsAdminPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: items }, { data: loot }, { data: ranks }, { data: owned }, icons, { data: dishEffects }, { data: ingredients }, { data: skills }, { data: elements }, { data: statusEffects }, { data: levels }, { data: skillTypes }, { data: species }, { data: house }, { data: drops }] = await Promise.all([
      supabase.from("Items").select("*").order("id"),
      supabase.from("Area_Loot").select("item_id, source, Areas(name)").not("item_id", "is", null),
      supabase.from("Ranks").select("code, sort_order, fusion_item_id, fusion_item_quantity").order("sort_order"),
      // 所持数の集計は全プレイヤーぶん（RLS では自分のぶんしか読めないので、管理者用の DB 関数で集計する）
      supabase.rpc("item_holder_stats"),
      loadStatusIcons(supabase).catch(() => ({})),
      // 料理の効果・材料と、効果の編集に使う名前
      supabase.from("Dish_Effects").select("*").order("sort_order"),
      supabase.from("Dish_Ingredients").select("*"),
      supabase.from("Skills").select("id, name, category, slot_cost").order("id"),
      supabase.from("Elements").select("id, name").order("id"),
      supabase.from("Status_Effects").select("id, name, effect_type, has_resist").order("id"),
      supabase.from("Resistance_Levels").select("code, name, sort_order").order("sort_order"),
      supabase.from("Skill_Types").select("id, name").order("sort_order"),
      // タマゴから生まれる候補（ランクごとの、通常合成で生まれるモンスター）
      supabase.from("Monster_Species").select("id, name, rank, fusion_selectable").order("id"),
      supabase.from("House_Settings").select("daycare_slots, daycare_minutes, hatchery_slots, species_egg_minutes, species_egg_image_path").eq("id", 1).maybeSingle(),
      supabase.from("Species_Drops").select("item_id, chance, Monster_Species(name)"),
    ]);

    const list: EditorItem[] = (items ?? []).map((i) => {
      const stat = (owned ?? []).find((o) => o.item_id === i.id);
      return {
        id: i.id,
        name: i.name,
        description: i.description ?? "",
        image_path: i.image_path,
        effect_type: i.effect_type as EditorItem["effect_type"],
        effect_value: i.effect_value === null ? null : Number(i.effect_value),
        effect_mode: i.effect_mode === "percent" ? "percent" : "fixed",
        effect_target: i.effect_target === "all" ? "all" : "one",
        effect_stat: i.effect_stat as EditorItem["effect_stat"],
        effect_stages: i.effect_stages,
        effect_turns: i.effect_turns,
        usable_in_battle: i.usable_in_battle,
        usable_in_field: i.usable_in_field,
        usable_in_explore: i.usable_in_explore,
        dish_recruit_percent: Number(i.dish_recruit_percent ?? 0),
        seed_crop_item_id: i.seed_crop_item_id,
        seed_grow_minutes: i.seed_grow_minutes,
        seed_min_quantity: i.seed_min_quantity,
        seed_max_quantity: i.seed_max_quantity,
        seed_return_min: i.seed_return_min,
        seed_return_max: i.seed_return_max,
        egg_rank: i.egg_rank,
        egg_level: i.egg_level,
        egg_species_id: i.egg_species_id,
        egg_hatch_minutes: i.egg_hatch_minutes,
        learn_skill_id: i.learn_skill_id,
        dishEffects: (dishEffects ?? [])
          .filter((x) => x.item_id === i.id)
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
        ingredients: (ingredients ?? []).filter((x) => x.dish_item_id === i.id).map((x) => ({ item_id: x.item_id, quantity: x.quantity })),
        fusionRanks: (ranks ?? [])
          .filter((r) => r.fusion_item_id === i.id)
          .map((r) => ({ code: r.code, quantity: r.fusion_item_quantity })),
        foundIn: (loot ?? [])
          .filter((l) => l.item_id === i.id)
          .map((l) => `${l.Areas?.name ?? "?"}（${l.source === "chest" ? "宝箱" : "落とし物"}）`)
          .concat((drops ?? []).filter((d) => d.item_id === i.id).map((d) => `${d.Monster_Species?.name ?? "?"}（ドロップ ${Number(d.chance)}%）`)),
        holders: Number(stat?.holders ?? 0),
        total: Number(stat?.total ?? 0),
      };
    });

    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="items" />
          <p className="text-sm opacity-70">アイテムの中身を編集します。どこで手に入るかは「エリア」の落とし物・宝箱で設定します。</p>
        </header>
        <div className="px-4 pt-4">
          <ChestIconEditor initial={icons} />
          <HouseSettingsEditor initial={house ?? { daycare_slots: 2, daycare_minutes: 180, hatchery_slots: 3, species_egg_minutes: 60, species_egg_image_path: null }} />
        </div>
        <ItemEditor
          items={list}
          ranks={(ranks ?? []).map((r) => ({ code: r.code, itemId: r.fusion_item_id }))}
          refs={{
            skills: (skills ?? []).filter((k) => k.category !== "passive").map((k) => ({ id: k.id, name: k.name ?? `#${k.id}` })),
            elements: elements ?? [],
            statusEffects: statusEffects ?? [],
            levels: levels ?? [],
            skillTypes: skillTypes ?? [],
            eggSpecies: (species ?? []).reduce<Record<string, string[]>>((m, s) => {
              if (s.rank && s.fusion_selectable) (m[s.rank] ??= []).push(s.name);
              return m;
            }, {}),
            species: (species ?? []).map((s) => ({ id: s.id, name: s.name })),
            learnSkills: (skills ?? []).map((k) => ({ id: k.id, name: k.name ?? `#${k.id}`, passive: k.category === "passive", slotCost: k.slot_cost })),
          }}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
