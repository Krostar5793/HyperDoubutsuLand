"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GameScreen } from "@/components/stage/GameScreen";
import type { BattleState } from "@/lib/game/battle";
import type { StepEvent } from "@/lib/game/explore";
import { loadAreaScenes, loadPlayerName, loadTriggerScenes, SCENE_TRIGGERS } from "@/lib/game/scenes";
import { loadGuides, starterOptionsForView } from "@/lib/game/tutorial-data";
import { cachedMaster } from "@/lib/master-cache";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { loadScreenLayoutCached } from "@/lib/ui/load";
import type { SkipResult } from "@/lib/game/expedition";
import { ExpeditionRunner } from "./ExpeditionRunner";
import { SkipResultView } from "./SkipResultView";
import { loadRunItems } from "./items";

function ExpeditionPageContent() {
  // 探索スキップをまとめて周回したときは、カンマ区切りで複数の探索 ID が来る（リザルトをまとめて表示）
  const idParam = useSearchParams().get("id") ?? "";
  const ids = idParam.split(",").filter(Boolean).slice(0, 100);
  const id = ids[0] ?? "";
  const { user } = useSession();
  // データが変わると読み直すが、ExpeditionRunner は最初に渡した値だけを使うので、進行中の表示は巻き戻らない
  const state = useLoad(
    async (supabase) => {
      const { data: list, error } = await supabase
        .from("Expeditions")
        .select("id, status, position, log, battle_id, skipped, skip_result, area:Areas(id, name, kind, clear_amount, is_tutorial, challenge_turns), dish:Items(name)")
        .in("id", ids.length ? ids : [""])
        .eq("owner_id", user.id);
      if (error) throw new Error(error.message);
      const exp = list?.find((e) => e.id === id);
      if (!exp || !exp.area) throw new Error("探索が見つかりません");
      const area = exp.area;

      // 探索スキップ: リザルト画面だけ（もう一度スキップする用に、チケットの枚数も）
      if (exp.skipped) {
        const [{ data: species }, { data: items }, { data: currencies }, { data: tickets }] = await Promise.all([
          cachedMaster("species-names", () => supabase.from("Monster_Species").select("id, name")),
          cachedMaster("item-names", () => supabase.from("Items").select("id, name")),
          cachedMaster("currency-names", () => supabase.from("Currencies").select("code, short_name")),
          supabase.from("Player_Items").select("quantity, item:Items!inner(effect_type)").eq("owner_id", user.id).eq("item.effect_type", "explore_skip"),
        ]);
        return {
          skip: {
            names: {
              species: Object.fromEntries((species ?? []).map((s) => [s.id, s.name])),
              items: Object.fromEntries((items ?? []).map((i) => [i.id, i.name])),
              currencies: Object.fromEntries((currencies ?? []).map((c) => [c.code, c.short_name])),
            },
            tickets: (tickets ?? []).reduce((sum, t) => sum + t.quantity, 0),
          },
          runs: ids
            .map((i) => list!.find((e) => e.id === i))
            .filter((e) => !!e?.skipped)
            .map((e) => ({ id: e!.id, status: e!.status, result: e!.skip_result as unknown as SkipResult | null })),
          exp,
          area,
        } as const;
      }

      // 画面に表示する名前（種族・アイテム・通貨）
      const [{ count: totalSquares }, { data: species }, { data: items }, { data: currencies }, { data: battle }, runItems] =
        await Promise.all([
          supabase.from("Area_Squares").select("position", { count: "exact", head: true }).eq("area_id", area.id),
          cachedMaster("species-names", () => supabase.from("Monster_Species").select("id, name")),
          cachedMaster("item-names", () => supabase.from("Items").select("id, name")),
          cachedMaster("currency-names", () => supabase.from("Currencies").select("code, short_name")),
          exp.battle_id ? supabase.from("Battles").select("id, state").eq("id", exp.battle_id).maybeSingle() : Promise.resolve({ data: null }),
          // 戦闘・探索のポーズ中に使えるアイテム
          loadRunItems(),
        ]);
      const [guides, starterOptions, battleLayout, guideLayout, tutorialScenes, areaScenes, player] = await Promise.all([
        area.is_tutorial ? loadGuides(supabase) : Promise.resolve({}),
        area.is_tutorial ? starterOptionsForView(supabase) : Promise.resolve([]),
        loadScreenLayoutCached(supabase, "battle"),
        loadScreenLayoutCached(supabase, "guide_window"),
        // シーン（チュートリアルの場面ごと・エリアの中）。読めなくても探索は続ける
        area.is_tutorial
          ? loadTriggerScenes(supabase, SCENE_TRIGGERS.filter((t) => t.key.startsWith("tutorial.")).map((t) => t.key)).catch(() => ({}))
          : Promise.resolve({}),
        loadAreaScenes(supabase, area.id).catch(() => []),
        loadPlayerName(supabase, user.id),
      ]);
      return {
        skip: null,
        runs: [],
        exp, area, totalSquares, species, items, currencies, battle, runItems, guides, starterOptions, battleLayout, guideLayout,
        scenes: { tutorial: tutorialScenes, area: areaScenes, player },
      };
    },
    [idParam],
    // 進行中の表示は ExpeditionRunner が持つので、戦闘のあとなどに裏で全部を読み直さない（通信を減らす）
    { followChanges: false },
  );

  return (
    <Loaded state={state}>
      {(d) =>
        d.skip ? (
          <SkipResultView
            runs={d.runs}
            areaId={d.area.id}
            areaName={d.area.name}
            areaKind={d.area.kind === "event" ? "event" : "story"}
            names={d.skip.names}
            tickets={d.skip.tickets}
          />
        ) : (
        <ExpeditionRunner
          key={d.exp.id}
          layouts={{ battle: d.battleLayout, guide: d.guideLayout }}
          tutorial={d.area.is_tutorial ? { guides: d.guides, starterOptions: d.starterOptions } : null}
          scenes={d.scenes}
          expeditionId={d.exp.id}
          areaName={d.area.name}
          challengeAreaId={d.area.challenge_turns ? d.area.id : null}
          retryAreaId={d.area.is_tutorial ? null : d.area.id}
          dishName={d.exp.dish?.name ?? null}
          areaKind={d.area.is_tutorial ? null : d.area.kind === "event" ? "event" : "story"}
          clearAmount={d.area.clear_amount}
          totalSquares={d.totalSquares ?? 0}
          initialBattle={d.battle ? { id: d.battle.id, state: d.battle.state as unknown as BattleState } : null}
          initialItems={d.runItems}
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
        )
      }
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
