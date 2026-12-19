"use client";

import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { MyHouse, type HouseData } from "./MyHouse";

/** マイハウス: 料理（材料から作って、探索に持っていく）・農園（タネを植えて収穫する）・預り所（モンスターを預けてタマゴ／タマゴのふ化） */
function HouseContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase): Promise<HouseData> => {
    const [profile, items, effects, ingredients, owned, plots, names, settings, daycare, hatchery, monsters, species] = await Promise.all([
      supabase.from("profiles").select("dish_item_id, farm_slots, farm_last_seeds, daycare_last").eq("id", user.id).single(),
      supabase.from("Items").select("id, name, description, image_path, effect_type, dish_recruit_percent, seed_crop_item_id, seed_grow_minutes, seed_min_quantity, seed_max_quantity, seed_return_min, seed_return_max, egg_rank, egg_species_id, egg_level, egg_hatch_minutes").order("id"),
      supabase.from("Dish_Effects").select("*").order("sort_order"),
      supabase.from("Dish_Ingredients").select("dish_item_id, item_id, quantity"),
      supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", user.id),
      supabase.from("Player_Farm_Plots").select("slot, seed_item_id, crop_item_id, min_quantity, max_quantity, return_min, return_max, planted_at, ready_at").eq("owner_id", user.id),
      loadPassiveNames(supabase),
      supabase.from("House_Settings").select("daycare_slots, daycare_minutes, hatchery_slots").eq("id", 1).maybeSingle(),
      supabase.from("Player_Daycare").select("slot, species_id, monster_a, monster_b, started_at, ready_at").eq("owner_id", user.id),
      supabase.from("Player_Hatchery").select("slot, egg_item_id, egg_name, species_id, egg_rank, level, started_at, ready_at").eq("owner_id", user.id),
      supabase.from("Player_Monsters").select("id, nickname, level, species_id, party_slot, in_storage, in_daycare").eq("owner_id", user.id).order("obtained_at"),
      supabase.from("Monster_Species").select("id, name, rank, image_path").order("id"),
    ]);
    for (const r of [profile, items, effects, ingredients, owned, plots, settings, daycare, hatchery, monsters, species]) if (r.error) throw new Error(r.error.message);
    const all = items.data ?? [];
    return {
      dishId: profile.data!.dish_item_id,
      farmSlots: profile.data!.farm_slots,
      lastSeeds: Object.fromEntries(
        Object.entries((profile.data!.farm_last_seeds ?? {}) as Record<string, unknown>).map(([k, v]) => [Number(k), Number(v)]),
      ),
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
      daycareSlots: settings.data?.daycare_slots ?? 2,
      daycareMinutes: settings.data?.daycare_minutes ?? 180,
      hatcherySlots: settings.data?.hatchery_slots ?? 3,
      species: Object.fromEntries((species.data ?? []).map((x) => [x.id, { name: x.name, rank: x.rank, imagePath: x.image_path }])),
      monsters: (monsters.data ?? []).map((m) => ({
        id: m.id,
        nickname: m.nickname,
        level: m.level,
        speciesId: m.species_id,
        inBox: m.party_slot === null && !m.in_storage,
        inDaycare: m.in_daycare,
      })),
      daycareLast: Object.fromEntries(
        Object.entries((profile.data!.daycare_last ?? {}) as Record<string, unknown>)
          .filter(([, v]) => Array.isArray(v) && v.length === 2)
          .map(([k, v]) => [Number(k), v as [string, string]]),
      ),
      daycare: (daycare.data ?? []).map((d) => ({ slot: d.slot, speciesId: d.species_id, monsters: [d.monster_a, d.monster_b], startedAt: d.started_at, readyAt: d.ready_at })),
      eggs: all
        .filter((i) => i.effect_type === "egg" && (i.egg_species_id !== null || i.egg_rank !== null))
        .map((i) => ({ id: i.id, name: i.name, imagePath: i.image_path, speciesId: i.egg_species_id, rank: i.egg_rank, level: i.egg_level, minutes: i.egg_hatch_minutes })),
      hatchery: (hatchery.data ?? []).map((h) => ({
        slot: h.slot,
        eggId: h.egg_item_id,
        eggName: h.egg_name,
        speciesId: h.species_id,
        rank: h.egg_rank,
        level: h.level,
        startedAt: h.started_at,
        readyAt: h.ready_at,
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
