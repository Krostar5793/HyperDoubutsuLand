"use client";

import { TriggerScene } from "@/components/scene/TriggerScene";
import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { ForgeWorkshop, type ForgeData } from "./ForgeWorkshop";

type Effect = Omit<PassiveRow, "skill_id">;

function ForgeContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase): Promise<ForgeData> => {
    const [equipments, materials, owned, items, money, names] = await Promise.all([
      supabase.from("Equipments").select("id, name, description, image_path, growth_per_level, craft_cost, upgrade_cost, effects:Equipment_Effects(*)").order("id"),
      supabase.from("Equipment_Materials").select("equipment_id, purpose, quantity, item:Items(id, name)"),
      supabase.from("Player_Equipments").select("id, plus, monster_id, equipment_id, monster:Player_Monsters(nickname, species:Monster_Species(name))").eq("owner_id", user.id).order("obtained_at"),
      supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", user.id),
      supabase.from("Player_Currencies").select("amount").eq("owner_id", user.id).eq("currency_code", "perica").maybeSingle(),
      loadPassiveNames(supabase),
    ]);
    if (equipments.error) throw new Error(equipments.error.message);
    const defs = (equipments.data ?? []).map((e) => ({
      id: e.id,
      name: e.name,
      description: e.description,
      imagePath: e.image_path,
      growth: Number(e.growth_per_level),
      craftCost: e.craft_cost,
      upgradeCost: e.upgrade_cost,
      effects: [...(e.effects ?? [])].sort((a, b) => a.sort_order - b.sort_order) as Effect[],
      craft: (materials.data ?? []).filter((m) => m.equipment_id === e.id && m.purpose === "craft" && m.item).map((m) => ({ itemId: m.item!.id, name: m.item!.name, quantity: m.quantity })),
      upgrade: (materials.data ?? []).filter((m) => m.equipment_id === e.id && m.purpose === "upgrade" && m.item).map((m) => ({ itemId: m.item!.id, name: m.item!.name, quantity: m.quantity })),
    }));
    return {
      perica: Number(money.data?.amount ?? 0),
      have: Object.fromEntries((items.data ?? []).map((i) => [i.item_id, i.quantity])),
      names,
      defs,
      owned: (owned.data ?? []).map((o) => ({ id: o.id, plus: o.plus, equipped: o.monster_id !== null,
        wearer: o.monster_id ? (o.monster?.nickname ?? o.monster?.species?.name ?? "？") : null,
        equipmentId: o.equipment_id,
      })),
    };
  });
  return <Loaded state={state}>{(d) => <ForgeWorkshop data={d} />}</Loaded>;
}

export default function ForgePage() {
  return (
    <GameScreen screen="forge">
      <ForgeContent />
      <TriggerScene trigger="forge.open" />
    </GameScreen>
  );
}
