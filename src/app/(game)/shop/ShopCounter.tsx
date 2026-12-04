"use client";

import { useState } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import {
  describeEquipmentEffects,
  EQUIPMENT_SLOTS,
  equipmentName,
  equipmentSellPrice,
  type EquipmentSlot,
  type PassiveNames,
} from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { publicImageUrl } from "@/lib/game/storage";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

export type ShopData = {
  perica: number;
  names: PassiveNames;
  listing: (
    | { id: number; price: number; kind: "item"; name: string; description: string | null; imagePath: string | null }
    | {
        id: number;
        price: number;
        kind: "equipment";
        name: string;
        description: string | null;
        imagePath: string | null;
        slot: EquipmentSlot;
        growth: number;
        effects: Omit<PassiveRow, "skill_id">[];
      }
  )[];
  items: { id: number; name: string; imagePath: string | null; quantity: number; sellPrice: number | null }[];
  equipments: { id: string; name: string; imagePath: string | null; slot: EquipmentSlot; plus: number; equipped: boolean; sellPrice: number | null }[];
};

function ItemPicture({ path, name, size }: { path: string | null; name: string; size: number }) {
  const url = publicImageUrl(path);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <span className="flex shrink-0 items-center justify-center rounded bg-sky-100 font-bold text-sky-800 dark:bg-sky-900 dark:text-sky-100" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {name.slice(0, 1)}
    </span>
  );
}

const btn = "rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40";
const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** ショップ: ペリーカで買う / 持っているものを売る */
export function ShopCounter({ data }: { data: ShopData }) {
  const [tab, setTab] = useState<"buy" | "sell">("buy");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const q = (key: string) => qty[key] ?? 1;

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setBusy(true);
    setMessage(null);
    const { error } = await fn();
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: ok });
    notifyChanged();
  };
  const supabase = createClient();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-bold">ショップ</h1>
        <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
          {data.perica.toLocaleString()} P
        </span>
      </div>
      <div className="flex gap-2">
        {(
          [
            ["buy", "買う"],
            ["sell", "売る"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-md px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-emerald-600 text-white" : "border border-black/20 dark:border-white/20"}`}
          >
            {l}
          </button>
        ))}
      </div>
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}

      {tab === "buy" ? (
        data.listing.length === 0 ? (
          <p className="text-sm opacity-60">いまは何も売っていません。</p>
        ) : (
          <ul className="space-y-2">
            {data.listing.map((r) => {
              const key = `b${r.id}`;
              const total = r.price * q(key);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                  {r.kind === "item" ? <ItemPicture path={r.imagePath} name={r.name} size={40} /> : <EquipmentIcon path={r.imagePath} slot={r.slot} size={40} />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {r.name}
                      {r.kind === "equipment" && <span className="ml-2 text-xs opacity-70">{EQUIPMENT_SLOTS[r.slot]}</span>}
                    </p>
                    {r.description && <p className="text-xs opacity-70">{r.description}</p>}
                    {r.kind === "equipment" && <p className="text-xs text-amber-700 dark:text-amber-300">{describeEquipmentEffects(r.effects, 0, r.growth, data.names)}</p>}
                  </div>
                  <span className="font-bold">{r.price.toLocaleString()} P</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={q(key)}
                    onChange={(e) => setQty((s) => ({ ...s, [key]: Math.min(99, Math.max(1, Math.trunc(Number(e.target.value) || 1))) }))}
                    className={`${box} w-16`}
                  />
                  <button
                    disabled={busy || total > data.perica}
                    onClick={() => run(() => supabase.rpc("shop_buy", { p_shop_item_id: r.id, p_quantity: q(key) }), `${r.name} を ${q(key)} 個買いました（${total.toLocaleString()} P）`)}
                    className={btn}
                    title={total > data.perica ? "ペリーカが足りません" : undefined}
                  >
                    買う（{total.toLocaleString()} P）
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <div className="space-y-4">
          <section>
            <h2 className="mb-2 font-bold">アイテム</h2>
            {data.items.length === 0 ? (
              <p className="text-sm opacity-60">アイテムを持っていません。</p>
            ) : (
              <ul className="space-y-2">
                {data.items.map((it) => {
                  const key = `i${it.id}`;
                  const n = Math.min(q(key), it.quantity);
                  return (
                    <li key={it.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                      <ItemPicture path={it.imagePath} name={it.name} size={32} />
                      <span className="flex-1 font-semibold">
                        {it.name} <span className="text-xs font-normal opacity-70">× {it.quantity}</span>
                      </span>
                      {it.sellPrice === null ? (
                        <span className="text-xs opacity-60">売れません</span>
                      ) : (
                        <>
                          <span className="text-sm">1 個 {it.sellPrice.toLocaleString()} P</span>
                          <input
                            type="number"
                            min={1}
                            max={it.quantity}
                            value={n}
                            onChange={(e) => setQty((s) => ({ ...s, [key]: Math.min(it.quantity, Math.max(1, Math.trunc(Number(e.target.value) || 1))) }))}
                            className={`${box} w-16`}
                          />
                          <button
                            disabled={busy}
                            onClick={() => run(() => supabase.rpc("shop_sell_item", { p_item_id: it.id, p_quantity: n }), `${it.name} を ${n} 個売りました（+${(it.sellPrice! * n).toLocaleString()} P）`)}
                            className={btn}
                          >
                            売る（+{(it.sellPrice * n).toLocaleString()} P）
                          </button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-2 font-bold">装備</h2>
            {data.equipments.length === 0 ? (
              <p className="text-sm opacity-60">装備を持っていません。</p>
            ) : (
              <ul className="space-y-2">
                {data.equipments.map((eq) => {
                  const name = equipmentName(eq.name, eq.plus);
                  const price = eq.sellPrice === null ? null : equipmentSellPrice(eq.sellPrice, eq.plus);
                  return (
                    <li key={eq.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                      <EquipmentIcon path={eq.imagePath} slot={eq.slot} size={32} />
                      <span className="flex-1 font-semibold">
                        {name} <span className="text-xs font-normal opacity-70">{EQUIPMENT_SLOTS[eq.slot]}</span>
                      </span>
                      {price === null ? (
                        <span className="text-xs opacity-60">売れません</span>
                      ) : eq.equipped ? (
                        <span className="text-xs opacity-60">身に着けているので売れません</span>
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() => confirm(`${name} を ${price.toLocaleString()} P で売りますか？`) && run(() => supabase.rpc("shop_sell_equipment", { p_equipment_id: eq.id }), `${name} を売りました（+${price.toLocaleString()} P）`)}
                          className={btn}
                        >
                          売る（+{price.toLocaleString()} P）
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
