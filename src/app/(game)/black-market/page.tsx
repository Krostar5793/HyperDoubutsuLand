"use client";

import { TriggerScene } from "@/components/scene/TriggerScene";
import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { BlackMarketCounter, type BlackMarketData } from "./BlackMarketCounter";

type Effect = Omit<PassiveRow, "skill_id">;
type Today = { day: string; next_refresh: string; items: { listing_id: number; bought: number }[] };

function BlackMarketContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase): Promise<BlackMarketData> => {
    const today = await supabase.rpc("black_market_today");
    if (today.error) throw new Error(today.error.message);
    const t = today.data as unknown as Today;
    const ids = t.items.map((i) => i.listing_id);
    const [listing, money, names] = await Promise.all([
      ids.length
        ? supabase
            .from("Black_Market_Items")
            .select(
              "id, price, daily_limit, monster_level, sort_order, item:Items(name, description, image_path), equipment:Equipments(name, description, image_path, growth_per_level, effects:Equipment_Effects(*)), species:Monster_Species(name, rank, image_path)",
            )
            .in("id", ids)
            .order("sort_order")
        : Promise.resolve({ data: [], error: null }),
      supabase.from("Player_Currencies").select("amount").eq("owner_id", user.id).eq("currency_code", "perica").maybeSingle(),
      loadPassiveNames(supabase),
    ]);
    if (listing.error) throw new Error(listing.error.message);
    const bought = new Map(t.items.map((i) => [i.listing_id, i.bought]));
    return {
      perica: Number(money.data?.amount ?? 0),
      names,
      nextRefresh: t.next_refresh,
      listing: (listing.data ?? []).flatMap((r): BlackMarketData["listing"] => {
        const base = { id: r.id, price: r.price, limit: r.daily_limit, bought: bought.get(r.id) ?? 0 };
        if (r.item) return [{ ...base, kind: "item", name: r.item.name, description: r.item.description, imagePath: r.item.image_path }];
        if (r.equipment)
          return [
            {
              ...base,
              kind: "equipment",
              name: r.equipment.name,
              description: r.equipment.description,
              imagePath: r.equipment.image_path,
              growth: Number(r.equipment.growth_per_level),
              effects: [...(r.equipment.effects ?? [])].sort((a, b) => a.sort_order - b.sort_order) as Effect[],
            },
          ];
        if (r.species)
          return [{ ...base, kind: "monster", name: r.species.name, rank: r.species.rank, level: r.monster_level, imagePath: r.species.image_path }];
        return [];
      }),
    };
  });
  return <Loaded state={state}>{(d) => <BlackMarketCounter data={d} />}</Loaded>;
}

export default function BlackMarketPage() {
  return (
    <GameScreen screen="black_market">
      <BlackMarketContent />
      <TriggerScene trigger="black_market.open" />
    </GameScreen>
  );
}
