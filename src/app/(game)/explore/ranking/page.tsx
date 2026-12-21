"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad } from "@/lib/session";

type PartyMember = { name: string; species_id: number; level: number; image_path: string | null };

/** ダメージチャレンジのランキング（/explore/ranking?area=ID）。上位 100 人と自分 */
function RankingContent() {
  const params = useSearchParams();
  const areaId = Number(params.get("area"));
  const state = useLoad(async (supabase) => {
    if (!areaId) throw new Error("エリアが指定されていません");
    const [{ data: area, error }, { data: rows, error: e2 }] = await Promise.all([
      supabase.from("Areas").select("id, name, description, challenge_turns").eq("id", areaId).maybeSingle(),
      supabase.rpc("challenge_ranking", { p_area_id: areaId, p_limit: 100 }),
    ]);
    if (error || e2) throw new Error((error ?? e2)!.message);
    if (!area) throw new Error("エリアが見つかりません");
    return { area, rows: rows ?? [] };
  }, [areaId]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">ランキング</h1>
        <Link href="/explore?kind=event" className="text-sm text-emerald-700 underline dark:text-emerald-300">
          ← イベント探索に戻る
        </Link>
      </div>
      <Loaded state={state}>
        {({ area, rows }) => {
          const me = rows.find((r) => r.is_me);
          return (
            <>
              <div className="rounded-xl border-2 border-rose-300 bg-rose-50 p-4 dark:border-rose-800 dark:bg-rose-950/60">
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">ダメージチャレンジ</span>
                <h2 className="mt-1 text-lg font-bold">{area.name}</h2>
                {area.challenge_turns != null && <p className="text-sm opacity-80">{area.challenge_turns} ターンで与えたダメージの合計を競います（各プレイヤーの最高記録）。</p>}
                <p className="mt-2 text-sm font-semibold">
                  {me ? (
                    <>
                      あなたの記録: {me.rank} 位・{Number(me.damage).toLocaleString()}
                    </>
                  ) : (
                    "まだ記録がありません"
                  )}
                </p>
              </div>
              {rows.length === 0 ? (
                <p className="text-sm opacity-70">まだ誰も挑戦していません。</p>
              ) : (
                <ol className="space-y-1">
                  {rows.map((r, i) => {
                    const party = (Array.isArray(r.party) ? r.party : []) as PartyMember[];
                    const gap = i > 0 && Number(rows[i - 1].rank) + 1 < Number(r.rank) && r.is_me;
                    return (
                      <li key={`${r.rank}-${i}`}>
                        {gap && <p className="py-1 text-center text-xs opacity-50">⋮</p>}
                        <div
                          className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                            r.is_me ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60" : "border-black/10 dark:border-white/15"
                          }`}
                        >
                          <span className={`w-10 shrink-0 text-center text-lg font-extrabold ${Number(r.rank) <= 3 ? "text-amber-500" : ""}`}>{r.rank}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">
                              {r.name}
                              {r.is_me && <span className="ml-1 text-xs text-emerald-700 dark:text-emerald-300">（あなた）</span>}
                            </span>
                            {party.length > 0 && (
                              <span className="block truncate text-xs opacity-70">{party.map((m) => `${m.name} Lv${m.level}`).join("・")}</span>
                            )}
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-lg font-bold tabular-nums">{Number(r.damage).toLocaleString()}</span>
                            <span className="block text-[10px] opacity-60">{new Date(r.achieved_at).toLocaleDateString("ja-JP")}</span>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

export default function RankingPage() {
  return (
    <GameScreen screen="explore">
      <Suspense>
        <RankingContent />
      </Suspense>
    </GameScreen>
  );
}
