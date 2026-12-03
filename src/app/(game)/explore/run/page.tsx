"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GameScreen } from "@/components/stage/GameScreen";
import type { BattleState } from "@/lib/game/battle";
import type { StepEvent } from "@/lib/game/explore";
import { loadGuides, starterOptionsForView } from "@/lib/game/tutorial-data";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { loadScreenLayoutCached } from "@/lib/ui/load";
import { ExpeditionRunner } from "./ExpeditionRunner";

function ExpeditionPageContent() {
  const id = useSearchParams().get("id") ?? "";
  const { user } = useSession();
  // データが変わると読み直すが、ExpeditionRunner は最初に渡した値だけを使うので、進行中の表示は巻き戻らない
  const state = useLoad(
    async (supabase) => {
      const { data: exp, error } = await supabase
        .from("Expeditions")
        .select("id, status, position, log, battle_id, area:Areas(id, name, clear_amount, is_tutorial)")
        .eq("id", id)
        .eq("owner_id", user.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!exp || !exp.area) throw new Error("探索が見つかりません");
      const area = exp.area;

      // 画面に表示する名前（種族・アイテム・通貨）
      const [{ count: totalSquares }, { data: species }, { data: items }, { data: currencies }, { data: battle }, { data: owned }] =
        await Promise.all([
          supabase.from("Area_Squares").select("position", { count: "exact", head: true }).eq("area_id", area.id),
          supabase.from("Monster_Species").select("id, name"),
          supabase.from("Items").select("id, name"),
          supabase.from("Currencies").select("code, short_name"),
          exp.battle_id ? supabase.from("Battles").select("id, state").eq("id", exp.battle_id).maybeSingle() : Promise.resolve({ data: null }),
          // 戦闘で使えるアイテム（仲間になりやすくするもの）
          supabase
            .from("Player_Items")
            .select("quantity, item:Items!inner(id, name, usable_in_battle, effect_type)")
            .eq("owner_id", user.id)
            .gt("quantity", 0)
            .eq("item.usable_in_battle", true)
            .eq("item.effect_type", "recruit_boost"),
        ]);
      const [guides, starterOptions, battleLayout, guideLayout] = await Promise.all([
        area.is_tutorial ? loadGuides(supabase) : Promise.resolve({}),
        area.is_tutorial ? starterOptionsForView(supabase) : Promise.resolve([]),
        loadScreenLayoutCached(supabase, "battle"),
        loadScreenLayoutCached(supabase, "guide_window"),
      ]);
      return { exp, area, totalSquares, species, items, currencies, battle, owned, guides, starterOptions, battleLayout, guideLayout };
    },
    [id],
  );

  return (
    <Loaded state={state}>
      {(d) => (
        <ExpeditionRunner
          key={d.exp.id}
          layouts={{ battle: d.battleLayout, guide: d.guideLayout }}
          tutorial={d.area.is_tutorial ? { guides: d.guides, starterOptions: d.starterOptions } : null}
          expeditionId={d.exp.id}
          areaName={d.area.name}
          clearAmount={d.area.clear_amount}
          totalSquares={d.totalSquares ?? 0}
          initialBattle={d.battle ? { id: d.battle.id, state: d.battle.state as unknown as BattleState } : null}
          battleItems={(d.owned ?? []).map((o) => ({ id: o.item.id, name: o.item.name, quantity: o.quantity }))}
          initial={{
            status: d.exp.status as "exploring" | "cleared" | "failed" | "retreated" | "abandoned",
            position: d.exp.position,
            log: d.exp.log as unknown as (StepEvent | { type: "retreat"; position: number })[],
          }}
          names={{
            species: Object.fromEntries((d.species ?? []).map((s) => [s.id, s.name])),
            items: Object.fromEntries((d.items ?? []).map((i) => [i.id, i.name])),
            currencies: Object.fromEntries((d.currencies ?? []).map((c) => [c.code, c.short_name])),
          }}
        />
      )}
    </Loaded>
  );
}

export default function ExpeditionPage() {
  return (
    <GameScreen screen="explore_run">
      <Suspense>
        <ExpeditionPageContent />
      </Suspense>
    </GameScreen>
  );
}
