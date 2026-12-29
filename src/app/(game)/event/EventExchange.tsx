"use client";

import { useState } from "react";
import { NumberInput } from "@/components/NumberInput";
import { describeReward, type Reward, type RewardNames } from "@/lib/game/events";
import { publicImageUrl } from "@/lib/game/storage";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

export type ExchangeRow = Reward & {
  id: number;
  cost_item_id: number;
  cost_quantity: number;
  limit_per_player: number | null;
  /** もう交換した回数 */
  used: number;
};

/** 特別交換: 限定アイテムを払って交換する（期間中だけ。1 人あたりの上限つき） */
export function EventExchange({
  rows,
  names,
  have,
  itemImages,
}: {
  rows: ExchangeRow[];
  names: RewardNames;
  have: Record<number, number>;
  itemImages: Record<number, string | null>;
}) {
  const [times, setTimes] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const run = async (x: ExchangeRow, n: number) => {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc("event_exchange", { p_exchange_id: x.id, p_times: n });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: `${describeReward({ ...x, reward_quantity: x.reward_quantity * n }, names)} と交換しました` });
    notifyChanged();
  };

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold">特別交換</h2>
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <ul className="space-y-2">
        {rows.map((x) => {
          const owned = have[x.cost_item_id] ?? 0;
          const left = x.limit_per_player == null ? null : Math.max(0, x.limit_per_player - x.used);
          const affordable = Math.floor(owned / x.cost_quantity);
          const max = Math.max(0, Math.min(99, affordable, left ?? 99, x.reward_kind === "monster" ? Math.floor(10 / x.reward_quantity) : 99));
          const n = Math.min(Math.max(1, times[x.id] ?? 1), Math.max(1, max));
          const img = publicImageUrl(itemImages[x.cost_item_id] ?? null);
          return (
            <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-amber-300 p-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{describeReward(x, names)}</div>
                <div className="flex items-center gap-1 text-xs opacity-80">
                  {img && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img} alt="" className="h-4 w-4 object-contain" />
                  )}
                  {names.items[x.cost_item_id] ?? "（消えたアイテム）"} ×{x.cost_quantity.toLocaleString()}
                  <span className="opacity-70">（持っている数 {owned.toLocaleString()}）</span>
                </div>
                <div className="text-xs opacity-60">{left == null ? "何回でも交換できます" : `あと ${left} 回（上限 ${x.limit_per_player} 回）`}</div>
              </div>
              {left === 0 ? (
                <span className="text-sm font-semibold opacity-60">交換済み</span>
              ) : (
                <div className="flex items-center gap-2">
                  <NumberInput
                    min={1}
                    max={Math.max(1, max)}
                    value={n}
                    onChange={(e) => setTimes((m) => ({ ...m, [x.id]: Number(e.target.value) || 1 }))}
                    className="w-16 rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900"
                  />
                  <span className="text-xs">回</span>
                  <button
                    disabled={busy || max < 1}
                    onClick={() => run(x, n)}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
                  >
                    交換する
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
