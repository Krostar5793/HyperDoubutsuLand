"use client";

import { NumberInput } from "@/components/NumberInput";
import { useEffect, useState } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { MonsterImage } from "@/components/MonsterImage";
import { describeEquipmentEffects, type PassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import { ItemPicture } from "../shop/ShopCounter";

type Base = { id: number; price: number; limit: number | null; bought: number; name: string; imagePath: string | null };

export type BlackMarketData = {
  perica: number;
  names: PassiveNames;
  /** 次に品が入れ替わる時刻（ISO） */
  nextRefresh: string;
  listing: (
    | (Base & { kind: "item"; description: string | null })
    | (Base & { kind: "equipment"; description: string | null; growth: number; effects: Omit<PassiveRow, "skill_id">[] })
    | (Base & { kind: "monster"; rank: string | null; level: number })
  )[];
};

const btn = "rounded-md bg-purple-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-40";
const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** 入れ替えまでの残り時間（「あと 3 時間 12 分」） */
function useRemaining(iso: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, new Date(iso).getTime() - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return { done: ms === 0, text: h > 0 ? `${h} 時間 ${m} 分` : `${m} 分` };
}

/** 闇市: 日替わりの品をペリーカで買う（毎朝 6 時に入れ替わる） */
export function BlackMarketCounter({ data }: { data: BlackMarketData }) {
  const [qty, setQty] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const remaining = useRemaining(data.nextRefresh);
  const supabase = createClient();

  // 6 時をまたいだら、新しい品に読み直す
  useEffect(() => {
    if (remaining.done) notifyChanged();
  }, [remaining.done]);

  const buy = async (r: BlackMarketData["listing"][number], n: number) => {
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("black_market_buy", { p_listing_id: r.id, p_quantity: n });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: `${r.name}${r.kind === "monster" ? ` Lv${r.level}` : ""} を ${n} ${r.kind === "monster" ? "体" : "個"}買いました（${(r.price * n).toLocaleString()} P）` });
    notifyChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">闇市</h1>
        <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
          {data.perica.toLocaleString()} P
        </span>
        <span className="text-sm opacity-70">毎朝 6 時に品が入れ替わります（あと {remaining.text}）</span>
      </div>
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-purple-50 text-purple-900 dark:bg-purple-950 dark:text-purple-200"}`}>
          {message.text}
        </p>
      )}
      {data.listing.length === 0 ? (
        <p className="text-sm opacity-60">今日は何も並んでいません。また明日どうぞ。</p>
      ) : (
        <ul className="space-y-2">
          {data.listing.map((r) => {
            const left = r.limit === null ? null : Math.max(0, r.limit - r.bought);
            const max = Math.min(r.kind === "monster" ? 10 : 99, left ?? 99);
            const n = Math.max(1, Math.min(max, qty[r.id] ?? 1));
            const total = r.price * n;
            const soldOut = left === 0;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-purple-900/20 p-2 dark:border-purple-300/20">
                {r.kind === "item" ? (
                  <ItemPicture path={r.imagePath} name={r.name} size={40} />
                ) : r.kind === "equipment" ? (
                  <EquipmentIcon path={r.imagePath} size={40} />
                ) : (
                  <MonsterImage imagePath={r.imagePath} name={r.name} size={40} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {r.name}
                    {r.kind === "equipment" && <span className="ml-2 text-xs opacity-70">装備</span>}
                    {r.kind === "monster" && (
                      <span className="ml-2 text-xs opacity-70">
                        モンスター Lv{r.level}
                        {r.rank ? `・${r.rank}` : ""}
                      </span>
                    )}
                  </p>
                  {r.kind !== "monster" && r.description && <p className="text-xs opacity-70">{r.description}</p>}
                  {r.kind === "equipment" && <p className="text-xs text-amber-700 dark:text-amber-300">{describeEquipmentEffects(r.effects, 0, r.growth, data.names)}</p>}
                  {left !== null && <p className="text-xs opacity-70">今日はあと {left} {r.kind === "monster" ? "体" : "個"}</p>}
                </div>
                <span className="font-bold">{r.price.toLocaleString()} P</span>
                {soldOut ? (
                  <span className="text-sm font-semibold opacity-60">売り切れ</span>
                ) : (
                  <>
                    <NumberInput
                      min={1}
                      max={max}
                      value={n}
                      onChange={(e) => setQty((s) => ({ ...s, [r.id]: Math.trunc(Number(e.target.value) || 1) }))}
                      className={`${box} w-16`}
                    />
                    <button disabled={busy || total > data.perica} onClick={() => buy(r, n)} className={btn} title={total > data.perica ? "ペリーカが足りません" : undefined}>
                      買う（{total.toLocaleString()} P）
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
