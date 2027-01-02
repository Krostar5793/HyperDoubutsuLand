"use client";

import { useState, useTransition } from "react";
import { setSpeciesDropsAction, type DropRow } from "./actions";

/** 種族のドロップアイテム（倒したときに落とすもの）を編集するパネル */
export function SpeciesDrops({
  speciesId,
  speciesName,
  initial,
  items,
  onClose,
}: {
  speciesId: number;
  speciesName: string;
  initial: DropRow[];
  items: { id: number; name: string }[];
  onClose: () => void;
}) {
  const [rows, setRows] = useState<DropRow[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (i: number, patch: Partial<DropRow>) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const invalid = rows.find(
    (r) =>
      !r.item_id ||
      !(r.chance > 0 && r.chance <= 100) ||
      !Number.isInteger(r.min_quantity) ||
      !Number.isInteger(r.max_quantity) ||
      r.min_quantity < 1 ||
      r.max_quantity < r.min_quantity ||
      r.max_quantity > 999,
  );

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await setSpeciesDropsAction(speciesId, rows);
      if (res.error) return setError(res.error);
      onClose();
    });
  };

  const input = "rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-lg space-y-3 rounded-xl bg-white p-4 text-sm dark:bg-neutral-950" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">{speciesName} のドロップアイテム</h2>
        <p className="text-xs opacity-70">
          探索の戦闘に勝つと、倒した敵 1 体ごと・行ごとに確率で判定します（1 体から複数落とすこともあります。ボスも落とします）。
          「通常」「レア」は図鑑での分け方と、戦闘の結果で「★レア」と出るかどうかです（確率は行ごとに決めた値のまま）。
          落としたものは落とし物と同じく、クリア・引き返したときに受け取れます（全滅・逃げたときは失います）。闘技場・ダメージチャレンジでは落としません。
        </p>
        {rows.length === 0 && <p className="opacity-60">何も落としません</p>}
        <ul className="space-y-1">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 rounded bg-black/5 px-2 py-1 dark:bg-white/10">
              <select value={r.item_id || ""} onChange={(e) => set(i, { item_id: Number(e.target.value) })} className={`${input} min-w-0 flex-1`}>
                <option value="">アイテムを選ぶ…</option>
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
              <select
                value={r.rarity}
                onChange={(e) => set(i, { rarity: e.target.value === "rare" ? "rare" : "normal" })}
                className={`${input} ${r.rarity === "rare" ? "font-semibold text-fuchsia-700 dark:text-fuchsia-300" : ""}`}
              >
                <option value="normal">通常</option>
                <option value="rare">レア</option>
              </select>
              <label className="flex items-center gap-1">
                <input
                  type="number"
                  min={0.001}
                  max={100}
                  step="any"
                  value={r.chance}
                  onChange={(e) => set(i, { chance: Number(e.target.value) })}
                  className={`${input} w-20`}
                />
                %
              </label>
              <label className="flex items-center gap-1">
                ×
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={r.min_quantity}
                  onChange={(e) => set(i, { min_quantity: Number(e.target.value) })}
                  className={`${input} w-14`}
                />
                〜
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={r.max_quantity}
                  onChange={(e) => set(i, { max_quantity: Number(e.target.value) })}
                  className={`${input} w-14`}
                />
              </label>
              <button onClick={() => setRows((xs) => xs.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">
                外す
              </button>
            </li>
          ))}
        </ul>
        <button
          disabled={rows.length >= 20}
          onClick={() => setRows((xs) => [...xs, { item_id: 0, chance: 10, min_quantity: 1, max_quantity: 1, rarity: "normal" }])}
          className="rounded border border-emerald-600 px-3 py-1 text-emerald-700 disabled:opacity-40 dark:text-emerald-400"
        >
          ＋ 追加
        </button>
        {invalid && <p className="text-xs text-red-600">アイテムを選び、確率は 0 より大きく 100 以下、個数は 1〜999（最小 ≦ 最大）にしてください</p>}
        {error && <p className="rounded bg-red-50 p-2 text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded px-3 py-1.5 underline">
            やめる
          </button>
          <button
            onClick={save}
            disabled={pending || !!invalid}
            className="rounded-md bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
