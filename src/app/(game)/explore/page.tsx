"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { expeditionPath } from "./actions";
import { SkipButton } from "./SkipButton";
import { StartButton } from "./StartButton";

type AreaKind = "story" | "event";

/** 探索の種類ごとの名前・説明・色（エリアのカードもこの色にする） */
const KINDS: Record<AreaKind, { label: string; text: string; card: string; badge: string; button: string }> = {
  story: {
    label: "ストーリー探索",
    text: "物語を進めるエリア",
    card: "border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/60",
    badge: "bg-sky-600 text-white",
    button: "border-sky-400 bg-sky-50 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950/60 dark:hover:bg-sky-900",
  },
  event: {
    label: "イベント探索",
    text: "期間限定などのイベントのエリア",
    card: "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/60",
    badge: "bg-amber-500 text-white",
    button: "border-amber-400 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:hover:bg-amber-900",
  },
};

const kindOf = (v: string | null | undefined): AreaKind => (v === "event" ? "event" : "story");

function ExplorePageContent() {
  const { user } = useSession();
  const params = useSearchParams();
  const selected = params.get("kind") === "story" || params.get("kind") === "event" ? kindOf(params.get("kind")) : null;
  const state = useLoad(async (supabase) => {
    const [{ data: areas, error }, { data: active }, { data: cleared }, { data: tickets }] = await Promise.all([
      supabase
        .from("Areas")
        .select("id, name, description, kind, clear_amount, clear_currency_code, squares:Area_Squares(count)")
        .eq("is_active", true)
        .eq("is_tutorial", false)
        .order("sort_order")
        .order("id"),
      supabase.from("Expeditions").select("id, area_id, skipped, area:Areas(name)").eq("owner_id", user.id).eq("status", "exploring").maybeSingle(),
      // 探索スキップ: クリアしたことのあるエリアと、持っているチケットの枚数
      supabase.rpc("cleared_area_ids"),
      supabase.from("Player_Items").select("quantity, item:Items!inner(effect_type)").eq("owner_id", user.id).eq("item.effect_type", "explore_skip"),
    ]);
    if (error) throw new Error(error.message);
    return {
      areas: areas ?? [],
      active,
      cleared: new Set((cleared ?? []).map(Number)),
      tickets: (tickets ?? []).reduce((sum, t) => sum + t.quantity, 0),
    };
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{selected ? KINDS[selected].label : "探索"}</h1>
        {selected && (
          <Link href="/explore" className="text-sm text-emerald-700 underline dark:text-emerald-300">
            ← 探索の種類を選ぶ
          </Link>
        )}
      </div>
      <Loaded state={state}>
        {({ areas, active, cleared, tickets }) => {
          const list = selected ? areas.filter((a) => kindOf(a.kind) === selected) : [];
          return (
            <>
              {active?.skipped ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-violet-500 bg-violet-50 p-4 font-semibold text-violet-900 dark:bg-violet-950 dark:text-violet-100">
                  <span>「{active.area?.name}」のスキップが途中で止まっています。</span>
                  <SkipButton areaId={active.area_id} areaName={active.area?.name ?? ""} tickets={tickets} resume />
                </div>
              ) : active && (
                <Link
                  href={expeditionPath(active.id)}
                  className="block rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
                >
                  「{active.area?.name}」を探索中です。続きから再開する →
                </Link>
              )}
              {!selected ? (
                // まず、ストーリー探索かイベント探索かを選ぶ
                <ul className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(KINDS) as AreaKind[]).map((k) => {
                    const count = areas.filter((a) => kindOf(a.kind) === k).length;
                    return (
                      <li key={k}>
                        <Link href={`/explore?kind=${k}`} className={`block rounded-xl border-2 p-5 transition ${KINDS[k].button}`}>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KINDS[k].badge}`}>{k === "story" ? "STORY" : "EVENT"}</span>
                          <h2 className="mt-2 text-xl font-bold">{KINDS[k].label}</h2>
                          <p className="mt-1 text-sm opacity-80">{KINDS[k].text}</p>
                          <p className="mt-2 text-xs opacity-70">{count ? `${count} エリア` : "いまは探索できるエリアがありません"}</p>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : !list.length ? (
                <p className="text-sm opacity-70">
                  {selected === "event" ? "いま開催中のイベント探索はありません。" : "探索できるエリアがありません。管理画面の「エリア」で登録してください。"}
                </p>
              ) : (
                <ul className="space-y-3">
                  {list.map((a) => (
                    <li key={a.id} className={`rounded-xl border-2 p-4 ${KINDS[selected].card}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KINDS[selected].badge}`}>
                            {selected === "story" ? "ストーリー" : "イベント"}
                          </span>
                          <h2 className="mt-1 text-lg font-bold">{a.name}</h2>
                          {a.description && <p className="mt-1 text-sm opacity-80">{a.description}</p>}
                          <p className="mt-2 text-xs opacity-70">
                            {a.squares?.[0]?.count ?? 0} マス + ボス / クリア報酬 {a.clear_amount.toLocaleString()} P
                          </p>
                        </div>
                        {!active && (
                          <div className="flex flex-col items-end gap-2">
                            <StartButton areaId={a.id} />
                            {cleared.has(a.id) && <SkipButton areaId={a.id} areaName={a.name} tickets={tickets} />}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

export default function ExplorePage() {
  return (
    <GameScreen screen="explore">
      <Suspense>
        <ExplorePageContent />
      </Suspense>
    </GameScreen>
  );
}
