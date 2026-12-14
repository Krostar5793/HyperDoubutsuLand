"use client";

import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { MyHouse, type HouseData } from "./MyHouse";

/** マイハウス: 料理（材料から作って、探索に持っていく）と農園（タネを植えて収穫する） */
function HouseContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase): Promise<HouseData> => {
    const [profile, items, effects, ingredients, owned, plots, names] = await Promise.all([
      supabase.from("profiles").select("dish_item_id, farm_slots").eq("id", user.id).single(),
      supabase.from("Items").select("id, name, description, image_path, effect_type, dish_recruit_percent, seed_crop_item_id, seed_grow_minutes, seed_min_quantity, seed_max_quantity, seed_return_min, seed_return_max").order("id"),
      supabase.from("Dish_Effects").select("*").order("sort_order"),
      supabase.from("Dish_Ingredients").select("dish_item_id, item_id, quantity"),
      supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", user.id),
      supabase.from("Player_Farm_Plots").select("slot, seed_item_id, crop_item_id, min_quantity, max_quantity, return_min, return_max, planted_at, ready_at").eq("owner_id", user.id),
      loadPassiveNames(supabase),
    ]);
    for (const r of [profile, items, effects, ingredients, owned, plots]) if (r.error) throw new Error(r.error.message);
    const all = items.data ?? [];
    return {
      dishId: profile.data!.dish_item_id,
      farmSlots: profile.data!.farm_slots,
      names,
      items: Object.fromEntries(all.map((i) => [i.id, { name: i.name, imagePath: i.image_path }])),
      have: Object.fromEntries((owned.data ?? []).map((o) => [o.item_id, o.quantity])),
      dishes: all
        .filter((i) => i.effect_type === "dish")
        .map((i) => ({
          id: i.id,
          name: i.name,
          description: i.description,
          imagePath: i.image_path,
          recruitPercent: Number(i.dish_recruit_percent ?? 0),
          effects: (effects.data ?? []).filter((e) => e.item_id === i.id).map((e) => ({ ...e, skill_id: 0 })) as PassiveRow[],
          ingredients: (ingredients.data ?? []).filter((x) => x.dish_item_id === i.id).map((x) => ({ itemId: x.item_id, quantity: x.quantity })),
        })),
      seeds: all
        .filter((i) => i.effect_type === "seed" && i.seed_crop_item_id !== null && i.seed_grow_minutes !== null)
        .map((i) => ({
          id: i.id,
          name: i.name,
          imagePath: i.image_path,
          cropId: i.seed_crop_item_id!,
          minutes: i.seed_grow_minutes!,
          min: i.seed_min_quantity ?? 1,
          max: Math.max(i.seed_min_quantity ?? 1, i.seed_max_quantity ?? 1),
          returnMin: i.seed_return_min,
          returnMax: Math.max(i.seed_return_min, i.seed_return_max),
        })),
      plots: (plots.data ?? []).map((p) => ({
        slot: p.slot,
        seedId: p.seed_item_id,
        cropId: p.crop_item_id,
        min: p.min_quantity,
        max: p.max_quantity,
        returnMin: p.return_min,
        returnMax: p.return_max,
        plantedAt: p.planted_at,
        readyAt: p.ready_at,
      })),
    };
  });
  return <Loaded state={state}>{(d) => <MyHouse data={d} />}</Loaded>;
}

export default function HousePage() {
  return (
    <GameScreen screen="house">
      <HouseContent />
    </GameScreen>
  );
}
