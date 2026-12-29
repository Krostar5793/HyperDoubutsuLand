"use client";

import { useState } from "react";
import { StartButton } from "../explore/StartButton";
import { describeReward, formatJst, raidHpLeft, raidStatus, timeLeft, type RaidRow, type Reward, type RewardNames } from "@/lib/game/events";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

export type RaidRewardRow = Reward & { id: number; kind: "shared" | "personal"; threshold: number; claimed: boolean };
export type RaidRankRow = { rank: number; name: string; damage: number; runs: number; is_me: boolean };
export type RaidView = RaidRow & {
  turns: number | null;
  mine: number;
  runs: number;
  rewards: RaidRewardRow[];
  ranking: RaidRankRow[];
};

/** レイド（共有 HP）: 全員で与えたダメージの合計でボスの HP を削る */
export function EventRaid({ raid, names, busyExpedition }: { raid: RaidView; names: RewardNames; busyExpedition: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const status = raidStatus(raid);
  const left = raidHpLeft(raid);
  const ratio = Math.min(1, raid.damage_total / raid.hp);
  const dealtPercent = Math.floor(ratio * 1000) / 10;

  const claim = async (w: RaidRewardRow) => {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc("claim_raid_reward", { p_reward_id: w.id });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: `ほうび（${describeReward(w, names)}）を受け取りました` });
    notifyChanged();
  };

  const rewardList = (kind: "shared" | "personal", title: string, note: string) => {
    const list = raid.rewards.filter((w) => w.kind === kind);
    if (!list.length) return null;
    return (
      <div className="space-y-1.5">
        <h4 className="text-sm font-bold">
          {title} <span className="text-xs font-normal opacity-60">{note}</span>
        </h4>
        <ul className="space-y-1.5">
          {list.map((w) => {
            const reached = kind === "shared" ? raid.damage_total * 100 >= w.threshold * raid.hp : raid.mine >= w.threshold;
            const can = reached && raid.mine > 0;
            return (
              <li
                key={w.id}
                className={`flex items-center gap-3 rounded-lg border p-2 text-sm ${w.claimed ? "border-black/10 opacity-60 dark:border-white/15" : can ? "border-emerald-500" : "border-black/15 dark:border-white/20"}`}
              >
                <span className="w-28 shrink-0 font-semibold tabular-nums">
                  {kind === "shared" ? `HP を ${w.threshold}% 削る` : `${w.threshold.toLocaleString()} ダメージ`}
                </span>
                <span className="min-w-0 flex-1">{describeReward(w, names)}</span>
                {w.claimed ? (
                  <span className="shrink-0 text-xs font-semibold">受け取り済み</span>
                ) : (
                  <button
                    disabled={!can || busy}
                    onClick={() => claim(w)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-30"
                  >
                    受け取る
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div className="space-y-3 rounded-xl border-2 border-purple-500 bg-purple-50/60 p-4 dark:bg-purple-950/30">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="rounded-full bg-purple-600 px-2 py-0.5 text-xs font-bold text-white">レイド</span>
          {status === "defeated" && <span className="ml-1 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">討伐完了！</span>}
          <h3 className="mt-1 text-xl font-extrabold">{raid.name}</h3>
          <p className="text-xs opacity-70">
            みんなで与えたダメージの合計でボスの HP を削ります
            {raid.turns ? `（1 回の挑戦は ${raid.turns} ターン）` : ""}。
          </p>
        </div>
        {status === "open" && !busyExpedition && <StartButton areaId={raid.area_id} label="挑戦する" />}
        {status === "before" && raid.starts_at && (
          <span className="text-right text-sm font-semibold">
            {formatJst(raid.starts_at)} に開始
            <br />
            <span className="text-xs font-normal opacity-70">（{timeLeft(raid.starts_at)}）</span>
          </span>
        )}
      </div>

      <div>
        <div className="flex items-end justify-between text-sm">
          <span className="font-semibold">ボスの HP</span>
          <span className="tabular-nums">
            {left.toLocaleString()} / {raid.hp.toLocaleString()}
          </span>
        </div>
        <div className="h-4 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
          <div className="h-full bg-gradient-to-r from-rose-500 to-purple-600 transition-all" style={{ width: `${(1 - ratio) * 100}%` }} />
        </div>
        <p className="mt-1 text-xs opacity-70">
          みんなで {dealtPercent}% 削りました
          {status === "defeated" && raid.defeated_at ? `（${formatJst(raid.defeated_at)} に討伐）` : ""}
        </p>
      </div>

      <p className="text-sm">
        あなたの合計ダメージ <span className="text-lg font-bold tabular-nums">{raid.mine.toLocaleString()}</span>
        <span className="ml-2 text-xs opacity-70">（{raid.runs} 回挑戦）</span>
      </p>

      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {rewardList("shared", "みんなのほうび", "（全員で HP をここまで削ったら、一度でも挑戦した人全員がもらえます）")}
      {rewardList("personal", "あなたのほうび", "（自分の合計ダメージで）")}

      {raid.ranking.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-sm font-bold">ダメージランキング</h4>
          <ol className="divide-y divide-black/5 rounded-lg bg-white/70 text-sm dark:divide-white/10 dark:bg-black/20">
            {raid.ranking.map((r, i) => (
              <li key={i} className={`flex items-center gap-3 px-3 py-1.5 ${r.is_me ? "font-bold text-purple-800 dark:text-purple-200" : ""}`}>
                <span className="w-10 tabular-nums">{r.rank} 位</span>
                <span className="min-w-0 flex-1 truncate">
                  {r.name}
                  {r.is_me && "（あなた）"}
                </span>
                <span className="tabular-nums">{Number(r.damage).toLocaleString()}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-xs opacity-60">ほうびはイベントの期間中に受け取ってください。ボスが倒されたあとは挑戦できません。</p>
    </div>
  );
}
