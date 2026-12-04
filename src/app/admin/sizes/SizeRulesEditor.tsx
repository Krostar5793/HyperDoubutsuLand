"use client";

import { useState, useTransition } from "react";
import { STAT_LABELS } from "@/lib/game/names";
import type { SizeRule } from "@/lib/game/size";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

const STATS = ["hp", "mp", "atk", "def", "int", "spd"] as const;
const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

const newRule = (size: number): SizeRule => ({
  size,
  skill_slots: 5,
  hp_rate: 1,
  mp_rate: 1,
  atk_rate: 1,
  def_rate: 1,
  int_rate: 1,
  spd_rate: 1,
});

/** サイズごとの特技の枠の数とステータスの倍率（登録のないサイズは 5 枠・すべて 1 倍） */
export function SizeRulesEditor({ rules, speciesBySize }: { rules: SizeRule[]; speciesBySize: Record<number, string[]> }) {
  const [list, setList] = useState(rules);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const sizes = [...new Set([...list.map((r) => r.size), ...Object.keys(speciesBySize).map(Number)])].sort((a, b) => a - b);

  const update = (size: number, patch: Partial<SizeRule>) =>
    setList((l) => (l.some((r) => r.size === size) ? l : [...l, newRule(size)]).map((r) => (r.size === size ? { ...r, ...patch } : r)));

  const save = () => {
    setMessage(null);
    startTransition(async () => {
      const { error } = await createClient().rpc("save_size_rules", { p_rules: list as unknown as Json });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: "保存しました" });
    });
  };

  const [newSize, setNewSize] = useState("");

  return (
    <div className="space-y-4 p-4">
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr className="text-left">
              <th className="px-2 py-1">サイズ</th>
              <th className="px-2 py-1">特技の枠</th>
              {STATS.map((k) => (
                <th key={k} className="px-2 py-1">{STAT_LABELS[k]} 倍率</th>
              ))}
              <th className="px-2 py-1">この大きさの種族</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sizes.map((size) => {
              const rule = list.find((r) => r.size === size);
              const r = rule ?? newRule(size);
              return (
                <tr key={size} className={`border-t border-black/10 dark:border-white/10 ${rule ? "" : "opacity-60"}`}>
                  <td className="px-2 py-1 font-bold">{size}</td>
                  <td className="px-2 py-1">
                    <input type="number" min={1} max={20} value={r.skill_slots} onChange={(e) => update(size, { skill_slots: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} className={`${box} w-16`} />
                  </td>
                  {STATS.map((k) => (
                    <td key={k} className="px-2 py-1">
                      <input
                        type="number"
                        min={0.01}
                        step={0.05}
                        value={r[`${k}_rate`]}
                        onChange={(e) => update(size, { [`${k}_rate`]: Math.max(0.01, Number(e.target.value) || 0.01) })}
                        className={`${box} w-20`}
                      />
                    </td>
                  ))}
                  <td className="max-w-64 truncate px-2 py-1 text-xs opacity-70" title={(speciesBySize[size] ?? []).join("・")}>
                    {(speciesBySize[size] ?? []).join("・") || "なし"}
                  </td>
                  <td className="px-2 py-1">
                    {rule ? (
                      <button onClick={() => setList((l) => l.filter((x) => x.size !== size))} className="text-xs text-red-600 underline">
                        決まりを消す
                      </button>
                    ) : (
                      <span className="text-xs">（未登録: 5 枠・1 倍）</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <input type="number" min={1} value={newSize} onChange={(e) => setNewSize(e.target.value)} placeholder="サイズ" className={`${box} w-24`} />
        <button
          onClick={() => {
            const n = Math.trunc(Number(newSize));
            if (n >= 1 && !list.some((r) => r.size === n)) setList((l) => [...l, newRule(n)]);
            setNewSize("");
          }}
          className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
        >
          ＋ サイズを足す
        </button>
      </div>
      <p className="text-xs opacity-70">
        倍率は、レベル・LP・合成のボーナスを入れたステータスにかけます（敵にもかかる）。そのあとにパッシブ特技の変化がかかります。
        未登録の行は、数字を変えると登録されます。
      </p>
      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
