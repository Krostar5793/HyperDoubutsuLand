"use client";

import { NumberInput } from "@/components/NumberInput";
import { useState, useTransition } from "react";
import { statsAt } from "@/lib/game/growth";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Row = { code: string; exp_rate: number; recruit_rate: number; growth_rate: number; species: number };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
/** 目標値（図鑑の値）target の攻撃が、成長倍率 rate のとき Lv50 でいくつになるか（LP なし） */
const atkAt50 = (target: number, rate: number) =>
  statsAt({ rank: "B", hp: 1, mp: 0, atk: target, def: 0, int: 0, spd: 0 }, { level: 50, ...NO_ALLOC }, {
    B: { code: "B", exp_rate: 1, recruit_rate: 0, growth_rate: rate },
  } as never).atk;

export function RankGrowthEditor({ ranks }: { ranks: Row[] }) {
  // 入力中の文字（空にしたり「1.」と打ったりできるように）
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(ranks.map((r) => [r.code, String(r.growth_rate)])));
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const valueOf = (code: string) => Number(text[code]);
  const valid = (code: string) => text[code]?.trim() !== "" && Number.isFinite(valueOf(code)) && valueOf(code) > 0;

  const save = () => {
    setMessage(null);
    const bad = ranks.filter((r) => !valid(r.code)).map((r) => r.code);
    if (bad.length) return setMessage({ text: `${bad.join("・")} の成長倍率は 0 より大きい数字にしてください`, error: true });
    startTransition(async () => {
      const rates = Object.fromEntries(ranks.map((r) => [r.code, valueOf(r.code)]));
      const { error } = await createClient().rpc("save_rank_growth_rates", { p_rates: rates });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: "保存しました（所持モンスターのステータスにもすぐ反映されます）" });
    });
  };

  return (
    <div className="space-y-4 p-4">
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <table className="text-sm">
        <thead>
          <tr className="text-left">
            <th className="px-2 py-1">ランク</th>
            <th className="px-2 py-1">成長倍率</th>
            <th className="px-2 py-1">攻撃の Lv50（図鑑の目標値 300 / 600 / 1000）</th>
            <th className="px-2 py-1 opacity-60">経験値係数</th>
            <th className="px-2 py-1 opacity-60">仲間になる確率</th>
            <th className="px-2 py-1 opacity-60">種族の数</th>
          </tr>
        </thead>
        <tbody>
          {ranks.map((r) => (
            <tr key={r.code} className="border-t border-black/10 dark:border-white/10">
              <td className="px-2 py-1 font-bold">{r.code}</td>
              <td className="px-2 py-1">
                <NumberInput
                  min={0.05}
                  step={0.05}
                  value={text[r.code] ?? ""}
                  onChange={(e) => setText((t) => ({ ...t, [r.code]: e.target.value }))}
                  className={`${box} w-24 ${valid(r.code) ? "" : "border-red-500"}`}
                />
              </td>
              <td className="px-2 py-1 tabular-nums">{valid(r.code) ? [300, 600, 1000].map((b) => atkAt50(b, valueOf(r.code))).join(" / ") : "—"}</td>
              <td className="px-2 py-1 opacity-60">{r.exp_rate}</td>
              <td className="px-2 py-1 opacity-60">{(r.recruit_rate * 100).toLocaleString()}%</td>
              <td className="px-2 py-1 opacity-60">{r.species}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs opacity-70">
        図鑑の値は Lv50 の目標値です。成長倍率は Lv1 から Lv50 までの伸びの量にかけます（1 倍なら Lv50 で目標値ちょうど。LP・合成のボーナス・サイズの倍率を除く）。
      </p>
      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
