"use client";

import { useState, useTransition } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

export type Listing = {
  id: number | null;
  item_id: number | null;
  equipment_id: number | null;
  species_id: number | null;
  monster_level: number;
  price: number;
  /** 出る曜日（0=日〜6=土）。空ならどの曜日も */
  weekdays: number[];
  /** 出る曜日なら必ず並ぶ */
  fixed: boolean;
  /** 抽選の重み */
  weight: number;
  /** 1 人が 1 日に買える数（null なら無制限） */
  daily_limit: number | null;
};
type Named = { id: number; name: string };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** "i3"（アイテム 3）/ "e2"（装備 2）/ "m5"（モンスター 5） */
const keyOf = (r: Listing) => (r.item_id !== null ? `i${r.item_id}` : r.equipment_id !== null ? `e${r.equipment_id}` : `m${r.species_id}`);
const withKey = (r: Listing, k: string): Listing => ({
  ...r,
  item_id: k.startsWith("i") ? Number(k.slice(1)) : null,
  equipment_id: k.startsWith("e") ? Number(k.slice(1)) : null,
  species_id: k.startsWith("m") ? Number(k.slice(1)) : null,
});

export function BlackMarketEditor({
  listing,
  slots,
  items,
  equipments,
  species,
  preview,
}: {
  listing: Listing[];
  slots: number;
  items: Named[];
  equipments: Named[];
  species: Named[];
  /** これから 7 日の並び（保存してある内容で） */
  preview: { day: string; ids: number[] }[];
}) {
  const [rows, setRows] = useState<Listing[]>(listing);
  const [slotText, setSlotText] = useState(String(slots));
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const options = [
    ...items.map((i) => ({ key: `i${i.id}`, label: `アイテム: ${i.name}` })),
    ...equipments.map((e) => ({ key: `e${e.id}`, label: `装備: ${e.name}` })),
    ...species.map((s) => ({ key: `m${s.id}`, label: `モンスター: ${s.name}` })),
  ];
  const labelOf = (r: Listing) => {
    const o = options.find((x) => x.key === keyOf(r))?.label ?? "?";
    return r.species_id !== null ? `${o} Lv${r.monster_level}` : o;
  };
  const update = (i: number, patch: Partial<Listing>) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const int = (s: string) => Math.trunc(Number(s) || 0);

  const save = () => {
    setMessage(null);
    const n = Number(slotText);
    if (!(Number.isInteger(n) && n >= 1 && n <= 50)) return setMessage({ text: "1 日に並ぶ数は 1〜50 にしてください", error: true });
    if (rows.some((r) => !(r.price > 0))) return setMessage({ text: "値段は 1 以上にしてください", error: true });
    if (rows.some((r) => !(r.weight >= 1 && r.weight <= 1000))) return setMessage({ text: "抽選の重みは 1〜1000 にしてください", error: true });
    if (rows.some((r) => r.daily_limit !== null && !(r.daily_limit >= 1 && r.daily_limit <= 999)))
      return setMessage({ text: "1 日に買える数は 1〜999 にしてください（空なら無制限）", error: true });
    if (rows.some((r) => r.species_id !== null && !(r.monster_level >= 1 && r.monster_level <= 99)))
      return setMessage({ text: "モンスターのレベルは 1〜99 にしてください", error: true });
    startTransition(async () => {
      const { data, error } = await createClient().rpc("save_black_market", { p_settings: { slots: n }, p_listing: rows as unknown as Json });
      if (error) return setMessage({ text: error.message, error: true });
      // 新しい品に付いた id を覚える（もう一度保存しても、作り直さないように）
      const ids = data ?? [];
      setRows((rs) => rs.map((r, i) => ({ ...r, id: ids[i] ?? r.id })));
      notifyChanged();
      setMessage({ text: "保存しました（下の 7 日の並びも、保存した内容で出し直します）" });
    });
  };

  return (
    <div className="max-w-6xl space-y-6 p-4">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <label className="flex items-center gap-2 text-sm">
          <span className="font-bold">1 日に並ぶ品の数</span>
          <input type="number" min={1} max={50} value={slotText} onChange={(e) => setSlotText(e.target.value)} className={`${box} w-20`} />
          <span>個</span>
        </label>
        <p className="text-xs opacity-70">
          その曜日に出る候補から、「必ず並ぶ」品と、重みつきの抽選で、この数まで並べます（必ず並ぶ品がこの数より多ければ全部並びます）。
          抽選は日付で決まるので、その日は全員同じ品が並びます。
        </p>
      </section>

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">品の候補（上から順に並ぶ。ペリーカで買う）</h2>
        {rows.length === 0 && <p className="text-sm opacity-60">まだありません</p>}
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.id ?? `new${i}`} className="space-y-1 rounded-lg border border-black/10 p-2 text-sm dark:border-white/15">
              <div className="flex flex-wrap items-center gap-2">
                <select value={keyOf(r)} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? withKey(x, e.target.value) : x)))} className={`${box} min-w-0 flex-1`}>
                  {options.map((o) => (
                    <option key={o.key} value={o.key}>{o.label}</option>
                  ))}
                </select>
                {r.species_id !== null && (
                  <label className="flex items-center gap-1">
                    Lv
                    <input type="number" min={1} max={99} value={r.monster_level} onChange={(e) => update(i, { monster_level: int(e.target.value) })} className={`${box} w-16`} />
                  </label>
                )}
                <input type="number" min={1} value={r.price} onChange={(e) => update(i, { price: int(e.target.value) })} className={`${box} w-24`} />
                <span>P</span>
                <button onClick={() => move(i, -1)} className="px-1" title="上へ">▲</button>
                <button onClick={() => move(i, 1)} className="px-1" title="下へ">▼</button>
                <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">外す</button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="opacity-70">出る曜日（どれも選ばなければ毎日）:</span>
                {WEEKDAYS.map((w, d) => (
                  <label key={d} className="flex items-center gap-0.5">
                    <input
                      type="checkbox"
                      checked={r.weekdays.includes(d)}
                      onChange={(e) => update(i, { weekdays: e.target.checked ? [...r.weekdays, d].sort() : r.weekdays.filter((x) => x !== d) })}
                    />
                    {w}
                  </label>
                ))}
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={r.fixed} onChange={(e) => update(i, { fixed: e.target.checked })} />
                  必ず並ぶ
                </label>
                <label className={`flex items-center gap-1 ${r.fixed ? "opacity-40" : ""}`}>
                  抽選の重み
                  <input type="number" min={1} max={1000} value={r.weight} disabled={r.fixed} onChange={(e) => update(i, { weight: int(e.target.value) })} className={`${box} w-16`} />
                </label>
                <label className="flex items-center gap-1">
                  1 人 1 日
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={r.daily_limit ?? ""}
                    placeholder="無制限"
                    onChange={(e) => update(i, { daily_limit: e.target.value === "" ? null : int(e.target.value) })}
                    className={`${box} w-20`}
                  />
                  {r.species_id !== null ? "体" : "個"}まで
                </label>
              </div>
            </li>
          ))}
        </ul>
        {options.length > 0 && (
          <button
            onClick={() =>
              setRows((rs) => [
                ...rs,
                { ...withKey({ id: null, item_id: null, equipment_id: null, species_id: null, monster_level: 1, price: 100, weekdays: [], fixed: false, weight: 1, daily_limit: null }, options[0].key) },
              ])
            }
            className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
          >
            ＋ 品を足す
          </button>
        )}
      </section>

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">これから 7 日の並び（保存してある内容で）</h2>
        <ul className="space-y-1 text-sm">
          {preview.map((p, i) => {
            const d = new Date(`${p.day}T00:00:00Z`);
            const names = p.ids.map((id) => listing.find((l) => l.id === id)).filter((l): l is Listing => !!l).map(labelOf);
            return (
              <li key={p.day} className="flex gap-3">
                <span className="w-32 shrink-0 tabular-nums">
                  {p.day.slice(5).replace("-", "/")}（{WEEKDAYS[d.getUTCDay()]}）{i === 0 ? " 今日" : ""}
                </span>
                <span className="opacity-80">{names.length ? names.join("、") : "なし"}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs opacity-60">「今日」は朝 6 時（日本時間）からの 1 日です。</p>
      </section>

      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
