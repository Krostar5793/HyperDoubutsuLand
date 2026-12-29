"use client";

import { useState } from "react";
import { describeReward, type AreaScope, type MissionMetric, type Reward, type RewardNames } from "@/lib/game/events";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

export type MissionRow = Reward & {
  id: number;
  kind: string;
  title: string;
  metric: MissionMetric;
  area_scope: AreaScope;
  area_id: number | null;
  item_id: number | null;
  target: number;
  areaName: string | null;
  progress: number;
  claimed: boolean;
};

/** 何を数えるか（ミッションの下に小さく出す） */
function conditionText(m: MissionRow, names: RewardNames): string {
  const where = m.area_scope === "any" ? "どのエリアでも" : m.area_scope === "area" ? `「${m.areaName ?? "（期間外のエリア）"}」で` : "イベントのエリアで";
  switch (m.metric) {
    case "clear":
      return `${where}探索をクリア ${m.target.toLocaleString()} 回`;
    case "win":
      return `${where}戦闘に勝つ ${m.target.toLocaleString()} 回`;
    case "gain_item":
      return `${names.items[m.item_id ?? 0] ?? "アイテム"} を ${m.target.toLocaleString()} 個手に入れる`;
    case "exchange":
      return `特別交換を ${m.target.toLocaleString()} 回する`;
    case "raid_damage":
      return `レイドでダメージを合計 ${m.target.toLocaleString()} 与える`;
  }
}

/** イベントミッション（期間中・デイリー）。達成したら報酬を受け取る */
export function EventMissions({ rows, names }: { rows: MissionRow[]; names: RewardNames }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const claim = async (m: MissionRow) => {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc("claim_event_mission", { p_mission_id: m.id });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: `「${m.title}」の報酬（${describeReward(m, names)}）を受け取りました` });
    notifyChanged();
  };

  const group = (kind: "daily" | "period", title: string, note: string) => {
    const list = rows.filter((m) => m.kind === kind);
    if (!list.length) return null;
    return (
      <div className="space-y-2">
        <h3 className="font-bold">
          {title} <span className="text-xs font-normal opacity-60">{note}</span>
        </h3>
        <ul className="space-y-2">
          {list.map((m) => {
            const done = m.progress >= m.target;
            return (
              <li
                key={m.id}
                className={`flex flex-wrap items-center gap-3 rounded-lg border-2 p-3 ${m.claimed ? "border-black/10 opacity-60 dark:border-white/15" : done ? "border-emerald-500" : "border-sky-300"}`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-semibold">{m.title}</div>
                  <div className="text-xs opacity-70">
                    {conditionText(m, names)} / 報酬: {describeReward(m, names)}
                  </div>
                  <div className="h-2 overflow-hidden rounded bg-black/10 dark:bg-white/15">
                    <div className="h-full bg-sky-500" style={{ width: `${Math.min(100, (m.progress / m.target) * 100)}%` }} />
                  </div>
                  <div className="text-xs tabular-nums opacity-70">
                    {Math.min(m.progress, m.target).toLocaleString()} / {m.target.toLocaleString()}
                  </div>
                </div>
                {m.claimed ? (
                  <span className="text-sm font-semibold">受け取り済み</span>
                ) : (
                  <button
                    disabled={!done || busy}
                    onClick={() => claim(m)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-30"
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
    <section className="space-y-3">
      <h2 className="text-lg font-bold">ミッション</h2>
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {group("daily", "デイリーミッション", "（毎朝 6 時（日本時間）にリセット。その日のうちに受け取ってください）")}
      {group("period", "イベントミッション", "（イベントの期間中の合計。期間が終わると受け取れません）")}
      <p className="text-xs opacity-60">進み具合は、イベントの期間中にしたことだけを数えます。</p>
    </section>
  );
}
