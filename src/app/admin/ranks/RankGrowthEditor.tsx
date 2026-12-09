"use client";

import { useState, useTransition } from "react";
import { GROWTH, growthBaseOf } from "@/lib/game/growth";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Row = { code: string; exp_rate: number; recruit_rate: number; growth_rate: number; species: number };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** 初期値 base の攻撃（atk〜spd）が Lv50 でいくつになるか（LP なし） */
const atkAt50 = (base: number, rate: number) => {
  const { flat, rate: r } = GROWTH.statGrowth.atk;
  return base + Math.floor((flat + growthBaseOf("atk", base) * r) * (GROWTH.growthStopLevel - 1) * rate);
};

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
            <th className="px-2 py-1">攻撃の Lv50（初期値 5 / 15 / 30）</th>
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
                <input
                  type="number"
                  min={0.05}
                  step={0.05}
                  value={text[r.code] ?? ""}
                  onChange={(e) => setText((t) => ({ ...t, [r.code]: e.target.value }))}
                  className={`${box} w-24 ${valid(r.code) ? "" : "border-red-500"}`}
                />
              </td>
              <td className="px-2 py-1 tabular-nums">{valid(r.code) ? [5, 15, 30].map((b) => atkAt50(b, valueOf(r.code))).join(" / ") : "—"}</td>
              <td className="px-2 py-1 opacity-60">{r.exp_rate}</td>
              <td className="px-2 py-1 opacity-60">{(r.recruit_rate * 100).toLocaleString()}%</td>
              <td className="px-2 py-1 opacity-60">{r.species}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs opacity-70">
        Lv50 の値 = 初期値 + (固定値 + 伸びの元 × 割合) × 49 × 成長倍率（LP・合成のボーナス・サイズの倍率を除く）。伸びの元は初期値を 1.3 乗で強調した値で、初期値の高い種族ほど比例以上に伸びます。1 倍のとき、攻撃は初期値 5 → 297、13 → 351、30 → 493、77 → 994 が目安です。
      </p>
      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
