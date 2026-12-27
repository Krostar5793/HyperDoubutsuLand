"use client";

import { TriggerScene } from "@/components/scene/TriggerScene";
import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { ShopCounter, type ShopData } from "./ShopCounter";

type Effect = Omit<PassiveRow, "skill_id">;

function ShopContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase): Promise<ShopData> => {
    const [listing, items, equipments, money, names] = await Promise.all([
      supabase
        .from("Shop_Items")
        .select(
          "id, price, item:Items(id, name, description, image_path), equipment:Equipments(id, name, description, image_path, growth_per_level, effects:Equipment_Effects(*))",
        )
        .order("sort_order"),
      supabase.from("Player_Items").select("quantity, item:Items(id, name, image_path, sell_price)").eq("owner_id", user.id).gt("quantity", 0).order("item_id"),
      supabase
        .from("Player_Equipments")
        .select("id, plus, monster_id, equipment:Equipments(name, image_path, sell_price), monster:Player_Monsters(nickname, species:Monster_Species(name))")
        .eq("owner_id", user.id)
        .order("obtained_at"),
      supabase.from("Player_Currencies").select("amount").eq("owner_id", user.id).eq("currency_code", "perica").maybeSingle(),
      loadPassiveNames(supabase),
    ]);
    if (listing.error) throw new Error(listing.error.message);
    return {
      perica: Number(money.data?.amount ?? 0),
      names,
      listing: (listing.data ?? []).flatMap((r): ShopData["listing"] => {
        if (r.item) return [{ id: r.id, price: r.price, kind: "item" as const, name: r.item.name, description: r.item.description, imagePath: r.item.image_path }];
        if (r.equipment)
          return [
            {
              id: r.id,
              price: r.price,
              kind: "equipment" as const,
              name: r.equipment.name,
              description: r.equipment.description,
              imagePath: r.equipment.image_path,
              growth: Number(r.equipment.growth_per_level),
              effects: [...(r.equipment.effects ?? [])].sort((a, b) => a.sort_order - b.sort_order) as Effect[],
            },
          ];
        return [];
      }),
      items: (items.data ?? []).flatMap((r) =>
        r.item ? [{ id: r.item.id, name: r.item.name, imagePath: r.item.image_path, quantity: r.quantity, sellPrice: r.item.sell_price }] : [],
      ),
      equipments: (equipments.data ?? []).flatMap((r) =>
        r.equipment
          ? [
              {
                id: r.id,
                name: r.equipment.name,
                imagePath: r.equipment.image_path,
                  plus: r.plus,
                equipped: r.monster_id !== null,
                wearer: r.monster_id ? (r.monster?.nickname ?? r.monster?.species?.name ?? "？") : null,
                sellPrice: r.equipment.sell_price,
              },
            ]
          : [],
      ),
    };
  });
  return <Loaded state={state}>{(d) => <ShopCounter data={d} />}</Loaded>;
}

export default function ShopPage() {
  return (
    <GameScreen screen="shop">
      <ShopContent />
      <TriggerScene trigger="shop.open" />
    </GameScreen>
  );
}
