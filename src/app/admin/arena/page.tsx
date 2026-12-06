"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { ArenaSettingsEditor } from "./ArenaSettingsEditor";

/** 闘技場の設定（管理者のみ）: 勝利報酬と 1 日の上限、闘技場ショップ */
export default function ArenaAdminPage() {
  const state = useLoad(async (supabase) => {
    const [settings, listing, items, equipments, species] = await Promise.all([
      supabase.from("Arena_Settings").select("reward_item_id, reward_live, reward_ghost, daily_reward_limit").eq("id", 1).maybeSingle(),
      supabase.from("Arena_Shop_Items").select("item_id, equipment_id, species_id, monster_level, cost_item_id, cost_quantity").order("sort_order"),
      supabase.from("Items").select("id, name").order("id"),
      supabase.from("Equipments").select("id, name").order("id"),
      supabase.from("Monster_Species").select("id, name, rank").order("id"),
    ]);
    for (const r of [settings, listing, items, equipments, species]) if (r.error) throw new Error(r.error.message);
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="arena" />
          <p className="text-sm opacity-70">闘技場で勝ったときの報酬と、闘技場ショップ（報酬のアイテムなどと交換）を設定します。</p>
        </header>
        <ArenaSettingsEditor
          settings={settings.data ?? { reward_item_id: null, reward_live: 0, reward_ghost: 0, daily_reward_limit: null }}
          listing={listing.data ?? []}
          items={items.data ?? []}
          equipments={equipments.data ?? []}
          species={species.data ?? []}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
