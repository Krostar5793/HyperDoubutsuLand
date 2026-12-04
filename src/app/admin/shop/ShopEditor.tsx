"use client";

import { useState, useTransition } from "react";
import { EQUIPMENT_SLOTS, type EquipmentSlot } from "@/lib/game/equipment";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

type Row = { item_id: number | null; equipment_id: number | null; price: number };
type Named = { id: number; name: string; sell_price: number | null };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** "i3"（アイテム 3）/ "e2"（装備 2） */
const keyOf = (r: Row) => (r.item_id !== null ? `i${r.item_id}` : `e${r.equipment_id}`);

export function ShopEditor({ listing, items, equipments }: { listing: Row[]; items: Named[]; equipments: (Named & { slot: string })[] }) {
  const [rows, setRows] = useState<Row[]>(listing);
  // 売値の入力中の文字（空なら売れない）
  const [itemSell, setItemSell] = useState<Record<number, string>>(() => Object.fromEntries(items.map((i) => [i.id, i.sell_price === null ? "" : String(i.sell_price)])));
  const [eqSell, setEqSell] = useState<Record<number, string>>(() => Object.fromEntries(equipments.map((e) => [e.id, e.sell_price === null ? "" : String(e.sell_price)])));
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const options = [
    ...items.map((i) => ({ key: `i${i.id}`, label: `アイテム: ${i.name}` })),
    ...equipments.map((e) => ({ key: `e${e.id}`, label: `装備（${EQUIPMENT_SLOTS[e.slot as EquipmentSlot] ?? e.slot}）: ${e.name}` })),
  ];
  const fromKey = (k: string, price: number): Row => (k.startsWith("i") ? { item_id: Number(k.slice(1)), equipment_id: null, price } : { item_id: null, equipment_id: Number(k.slice(1)), price });
  const toPrice = (t: string) => (t.trim() === "" ? null : Math.max(0, Math.trunc(Number(t))));
  const badSell = [...Object.values(itemSell), ...Object.values(eqSell)].some((t) => t.trim() !== "" && !(Number(t) >= 0));

  const move = (i: number, d: number) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = () => {
    setMessage(null);
    if (rows.some((r) => !(r.price > 0))) return setMessage({ text: "値段は 1 以上にしてください", error: true });
    if (badSell) return setMessage({ text: "売値は 0 以上の数字にしてください（空なら売れない）", error: true });
    startTransition(async () => {
      const { error } = await createClient().rpc("save_shop", {
        p_listing: rows as unknown as Json,
        p_item_sell: Object.fromEntries(Object.entries(itemSell).map(([k, v]) => [k, toPrice(v)])) as unknown as Json,
        p_equipment_sell: Object.fromEntries(Object.entries(eqSell).map(([k, v]) => [k, toPrice(v)])) as unknown as Json,
      });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: "保存しました" });
    });
  };

  return (
    <div className="max-w-4xl space-y-6 p-4">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">売る品（上から順に並ぶ。在庫は無限）</h2>
        {rows.length === 0 && <p className="text-sm opacity-60">まだありません</p>}
        <ul className="space-y-1">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center gap-2 text-sm">
              <select value={keyOf(r)} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? fromKey(e.target.value, x.price) : x)))} className={`${box} min-w-0 flex-1`}>
                {options.map((o) => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={r.price}
                onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, price: Math.trunc(Number(e.target.value) || 0) } : x)))}
                className={`${box} w-24`}
              />
              <span>P</span>
              <button onClick={() => move(i, -1)} className="px-1" title="上へ">▲</button>
              <button onClick={() => move(i, 1)} className="px-1" title="下へ">▼</button>
              <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">外す</button>
            </li>
          ))}
        </ul>
        {options.length > 0 && (
          <button onClick={() => setRows((rs) => [...rs, fromKey(options[0].key, 100)])} className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400">
            ＋ 品を足す
          </button>
        )}
      </section>

      <section className="grid grid-cols-2 gap-4">
        {(
          [
            ["アイテムの売値", items, itemSell, setItemSell],
            ["装備の売値（強化値 1 ごとに 5 割増し）", equipments, eqSell, setEqSell],
          ] as const
        ).map(([title, list, values, setValues]) => (
          <div key={title} className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="font-bold">{title}</h2>
            <p className="text-xs opacity-60">空なら売れません。</p>
            <ul className="space-y-1 text-sm">
              {list.map((x) => (
                <li key={x.id} className="flex items-center gap-2">
                  <span className="flex-1 truncate">{x.name}</span>
                  <input
                    type="number"
                    min={0}
                    value={values[x.id] ?? ""}
                    onChange={(e) => setValues((v: Record<number, string>) => ({ ...v, [x.id]: e.target.value }))}
                    className={`${box} w-24`}
                  />
                  <span>P</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
