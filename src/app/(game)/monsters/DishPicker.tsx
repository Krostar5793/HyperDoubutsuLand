"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { describeDish } from "../house/MyHouse";
import { loadPassiveNames, type PassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { currentUserId } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Dish = { id: number; name: string; recruitPercent: number; effects: PassiveRow[]; have: number };

/**
 * 探索に持っていく料理（profiles.dish_item_id）。探索を始めるときに 1 個使い、その探索の間ずっと効く。
 * 持っている料理と、今セットしている料理を選べる
 */
export function DishPicker() {
  const [state, setState] = useState<{ dishes: Dish[]; current: number | null; names: PassiveNames } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const uid = await currentUserId();
      const [profile, owned, items, effects, names] = await Promise.all([
        supabase.from("profiles").select("dish_item_id").eq("id", uid).maybeSingle(),
        supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", uid),
        supabase.from("Items").select("id, name, dish_recruit_percent").eq("effect_type", "dish").order("id"),
        supabase.from("Dish_Effects").select("*").order("sort_order"),
        loadPassiveNames(supabase),
      ]);
      const have = new Map((owned.data ?? []).map((o) => [o.item_id, o.quantity]));
      const current = profile.data?.dish_item_id ?? null;
      setState({
        current,
        names,
        dishes: (items.data ?? [])
          .filter((i) => (have.get(i.id) ?? 0) > 0 || i.id === current)
          .map((i) => ({
            id: i.id,
            name: i.name,
            recruitPercent: Number(i.dish_recruit_percent ?? 0),
            effects: (effects.data ?? []).filter((e) => e.item_id === i.id).map((e) => ({ ...e, skill_id: 0 })) as PassiveRow[],
            have: have.get(i.id) ?? 0,
          })),
      });
    })().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const change = async (id: number | null) => {
    if (!state) return;
    const before = state.current;
    setState({ ...state, current: id });
    setError(null);
    const { error } = await createClient().rpc("set_dish", { p_item_id: id as number });
    if (error) {
      setState((s) => (s ? { ...s, current: before } : s));
      setError(error.message);
    }
  };

  if (!state) return error ? <p className="text-xs text-red-600">{error}</p> : null;
  const dish = state.dishes.find((d) => d.id === state.current);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
      <span className="font-semibold">探索に持っていく料理</span>
      <select
        value={state.current ?? ""}
        onChange={(e) => change(e.target.value === "" ? null : Number(e.target.value))}
        className="rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
        aria-label="探索に持っていく料理"
      >
        <option value="">持っていかない</option>
        {state.dishes.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}（所持 {d.have}）
          </option>
        ))}
      </select>
      <Link href="/house" className="text-xs text-emerald-700 underline dark:text-emerald-300">
        マイハウスで料理を作る
      </Link>
      <span className="w-full text-xs opacity-70">
        {dish
          ? `${describeDish(dish, state.names).join(" / ") || "効果なし"}。探索を始めるときに 1 個使い、その探索の間ずっと効きます。${dish.have === 0 ? "（今は持っていないので、持たずに出発します）" : ""}`
          : "料理をセットすると、探索を始めるときに 1 個使い、その探索の間ずっとパーティの全員に効きます。"}
      </span>
      {error && <span className="w-full text-xs text-red-600">{error}</span>}
    </div>
  );
}
