"use client";

import { useState } from "react";
import { useText } from "@/components/GameTexts";
import { TreasureChests } from "@/components/TreasureChests";
import { GameScreen } from "@/components/stage/GameScreen";
import { describeItemEffect } from "@/lib/game/items";
import { publicImageUrl } from "@/lib/game/storage";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { UseItemButton } from "./UseItemButton";
import { LearnSkillButton } from "./LearnSkillButton";
import { OwnedEquipments } from "./OwnedEquipments";

/** 未開封の宝箱。開けたあとも、画面を移動するまでは開いた宝箱として残す */
function UnopenedChests({ ids, special }: { ids: number[]; special: number[] }) {
  const [shown] = useState(ids);
  const t = useText();
  if (shown.length === 0) return null;
  return (
    <section className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50/60 p-3 dark:bg-amber-950/30">
      <h2 className="font-bold text-amber-900 dark:text-amber-200">{t("chest.unopened", { count: shown.length })}</h2>
      <TreasureChests chestIds={shown} special={special} size={56} />
    </section>
  );
}

function ItemsPageContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [{ data: owned, error }, { data: money }] = await Promise.all([
      supabase
        .from("Player_Items")
        .select(
          "quantity, item:Items(id, name, description, image_path, usable_in_field, usable_in_battle, usable_in_explore, effect_type, effect_value, effect_mode, effect_target, effect_stat, effect_stages, effect_turns, dish_recruit_percent, seed_grow_minutes, seed_min_quantity, seed_max_quantity, seed_return_min, seed_return_max, egg_rank, egg_level, egg_species_id, egg_hatch_minutes, learn_skill_id, event_id, event:Events(name), egg_species:Monster_Species!Items_egg_species_id_fkey(name), learn_skill:Skills!Items_learn_skill_id_fkey(name))",
        )
        .eq("owner_id", user.id)
        .gt("quantity", 0)
        .order("item_id"),
      supabase.from("Player_Currencies").select("amount, currency:Currencies(name, short_name, sort_order)").eq("owner_id", user.id),
    ]);
    if (error) throw new Error(error.message);
    // 未開封の宝箱は、開いた直後に一覧から消えないよう、最初に読んだときのものを使い続ける
    const { data: chests } = await supabase
      .from("Treasure_Chests")
      .select("id, special")
      .eq("owner_id", user.id)
      .eq("status", "unopened")
      .order("id");
    return { owned: owned ?? [], money: money ?? [], chests: (chests ?? []).map((c) => c.id), special: (chests ?? []).filter((c) => c.special).map((c) => c.id) };
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">アイテム</h1>
      <Loaded state={state}>
        {({ owned, money, chests, special }) => (
          <>
            <UnopenedChests ids={chests} special={special} />
            <section>
              <h2 className="mb-2 font-bold">所持金</h2>
              <ul className="flex flex-wrap gap-2">
                {money.length === 0 && <li className="text-sm opacity-60">0 P</li>}
                {money.map((c, i) => (
                  <li key={i} className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                    {c.currency?.name} {c.amount.toLocaleString()} {c.currency?.short_name}
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h2 className="mb-2 font-bold">所持品</h2>
              {!owned.length ? (
                <p className="text-sm opacity-60">アイテムを持っていません</p>
              ) : (
                <ul className="divide-y divide-black/5 rounded-xl border border-black/10 dark:divide-white/10 dark:border-white/15">
                  {owned.map((o) =>
                    o.item ? (
                      <li key={o.item.id} className="flex items-center gap-3 p-3">
                        {o.item.image_path && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={publicImageUrl(o.item.image_path)!} alt="" className="h-10 w-10 shrink-0 rounded object-contain" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold">
                            {o.item.name} <span className="font-normal opacity-70">×{o.quantity}</span>
                            {o.item.event_id != null && (
                              <span className="ml-2 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                                {o.item.event ? `${o.item.event.name} 限定` : "イベント限定"}
                              </span>
                            )}
                          </div>
                          {o.item.description && <div className="text-xs opacity-70">{o.item.description}</div>}
                          {o.item.effect_type !== "none" && <div className="text-xs opacity-80">効果: {describeItemEffect(o.item)}</div>}
                          {(o.item.usable_in_battle || o.item.usable_in_explore) && (
                            <div className="text-xs text-emerald-700 dark:text-emerald-400">
                              {[o.item.usable_in_battle && "戦闘中", o.item.usable_in_explore && "探索のポーズ中"].filter(Boolean).join("・")}
                              に使えます
                            </div>
                          )}
                        </div>
                        {o.item.usable_in_field && <UseItemButton itemId={o.item.id} name={o.item.name} />}
                        {o.item.effect_type === "skill_learn" && <LearnSkillButton itemId={o.item.id} skillId={o.item.learn_skill_id} />}
                      </li>
                    ) : null,
                  )}
                </ul>
              )}
            </section>
            <OwnedEquipments />
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function ItemsPage() {
  return (
    <GameScreen screen="items">
      <ItemsPageContent />
    </GameScreen>
  );
}
