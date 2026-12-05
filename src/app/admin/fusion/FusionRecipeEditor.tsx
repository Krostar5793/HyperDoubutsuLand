"use client";

import { useState, useTransition } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

type Recipe = { a: number; b: number; c: number; note: string };
type Species = { id: number; name: string; rank: string | null; element: string; selectable: boolean };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

export function FusionRecipeEditor({ recipes, species }: { recipes: Recipe[]; species: Species[] }) {
  const [rows, setRows] = useState(recipes);
  const [selectable, setSelectable] = useState<Record<number, boolean>>(() => Object.fromEntries(species.map((s) => [s.id, s.selectable])));
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const label = (s: Species) => `${s.name}（${s.rank ?? "?"}・${s.element}）`;
  const nameOf = (id: number) => species.find((s) => s.id === id)?.name ?? `#${id}`;

  // 同じ組み合わせ（親の順番は問わない）と子が重なっていないか
  const keyOf = (r: Recipe) => `${Math.min(r.a, r.b)}-${Math.max(r.a, r.b)}-${r.c}`;
  const dupes = new Set(rows.map(keyOf).filter((k, i, all) => all.indexOf(k) !== i));

  const select = (value: number, onChange: (v: number) => void) => (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={`${box} min-w-0 flex-1`}>
      {species.map((s) => (
        <option key={s.id} value={s.id}>{label(s)}</option>
      ))}
    </select>
  );
  const update = (i: number, patch: Partial<Recipe>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = () => {
    setMessage(null);
    startTransition(async () => {
      const { error } = await createClient().rpc("save_fusion_recipes", {
        p_recipes: rows as unknown as Json,
        p_selectable: selectable as unknown as Json,
      });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: dupes.size ? "保存しました（重なっていた組み合わせは 1 つにまとめました）" : "保存しました" });
    });
  };

  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => !filter || [r.a, r.b, r.c].some((id) => nameOf(id).includes(filter)));

  return (
    <div className="max-w-5xl space-y-6 p-4">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <div className="flex items-center gap-3">
          <h2 className="font-bold">特別な組み合わせ</h2>
          <span className="text-xs opacity-60">親 A ＋ 親 B → 子（親の順番は問わない。子は通常の候補に加えて選べる）</span>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="モンスターの名前でしぼりこむ" className={`${box} ml-auto w-56 text-sm`} />
        </div>
        {rows.length === 0 && <p className="text-sm opacity-60">まだありません</p>}
        <ul className="space-y-1 text-sm">
          {shown.map(({ r, i }) => (
            <li key={i} className={`flex flex-wrap items-center gap-2 rounded p-1 ${dupes.has(keyOf(r)) ? "bg-amber-50 dark:bg-amber-950" : ""}`}>
              {select(r.a, (v) => update(i, { a: v }))}
              <span>＋</span>
              {select(r.b, (v) => update(i, { b: v }))}
              <span>→</span>
              {select(r.c, (v) => update(i, { c: v }))}
              <input value={r.note} onChange={(e) => update(i, { note: e.target.value })} placeholder="メモ" className={`${box} w-32`} />
              <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">
                外す
              </button>
              {dupes.has(keyOf(r)) && <span className="w-full text-xs text-amber-700 dark:text-amber-300">同じ組み合わせがほかにもあります（保存すると 1 つにまとめます）</span>}
            </li>
          ))}
        </ul>
        {species.length > 0 && (
          <button
            onClick={() => setRows((rs) => [...rs, { a: species[0].id, b: species[0].id, c: species[0].id, note: "" }])}
            className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
          >
            ＋ 組み合わせを足す
          </button>
        )}
      </section>

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">通常の合成で生まれる</h2>
        <p className="text-xs opacity-60">チェックを外した種族は、通常の合成では生まれず、特別な組み合わせでだけ生まれます（特別な組み合わせ専用・イベント限定など）。</p>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-1 text-sm">
          {species.map((s) => (
            <li key={s.id}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={selectable[s.id] ?? true} onChange={(e) => setSelectable((v) => ({ ...v, [s.id]: e.target.checked }))} />
                <span className={selectable[s.id] ? "" : "opacity-60"}>{label(s)}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
