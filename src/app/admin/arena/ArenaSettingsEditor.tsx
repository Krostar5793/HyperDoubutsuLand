"use client";

import { useState } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Named = { id: number; name: string };
type Settings = { reward_item_id: number | null; reward_live: number; reward_ghost: number; daily_reward_limit: number | null };
/** 交換でもらえるもの（アイテム・装備・モンスターのどれか 1 つ）と、渡すアイテム */
type Row = {
  item_id: number | null;
  equipment_id: number | null;
  species_id: number | null;
  monster_level: number;
  cost_item_id: number;
  cost_quantity: number;
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const keyOf = (r: Pick<Row, "item_id" | "equipment_id" | "species_id">) =>
  r.item_id !== null ? `i${r.item_id}` : r.equipment_id !== null ? `e${r.equipment_id}` : `m${r.species_id}`;
const fromKey = (k: string) => {
  const id = Number(k.slice(1));
  return { item_id: k[0] === "i" ? id : null, equipment_id: k[0] === "e" ? id : null, species_id: k[0] === "m" ? id : null };
};
const int = (v: string, min = 0) => Math.max(min, Math.trunc(Number(v) || 0));

export function ArenaSettingsEditor({
  settings,
  listing,
  items,
  equipments,
  species,
}: {
  settings: Settings;
  listing: Row[];
  items: Named[];
  equipments: Named[];
  species: (Named & { rank: string | null })[];
}) {
  const [s, setS] = useState(settings);
  const [rows, setRows] = useState(listing);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const set = (patch: Partial<Settings>) => setS((x) => ({ ...x, ...patch }));
  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc("save_arena_settings", { p_settings: s as never, p_listing: rows as never });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: "保存しました" });
    notifyChanged();
  };

  const defaultCost = s.reward_item_id ?? items[0]?.id;

  return (
    <div className="max-w-4xl space-y-6 p-4 text-sm">
      {message && (
        <p className={`rounded-lg p-3 ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}

      <section className="space-y-3 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="text-base font-bold">勝利報酬</h2>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            アイテム
            <select value={s.reward_item_id ?? ""} onChange={(e) => set({ reward_item_id: e.target.value === "" ? null : Number(e.target.value) })} className={box}>
              <option value="">（報酬なし）</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>{i.name}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1">
            リアルタイム対戦で勝つと
            <input type="number" min={0} value={s.reward_live} onChange={(e) => set({ reward_live: int(e.target.value) })} className={`${box} w-20`} />個
          </label>
          <label className="flex items-center gap-1">
            登録パーティに勝つと
            <input type="number" min={0} value={s.reward_ghost} onChange={(e) => set({ reward_ghost: int(e.target.value) })} className={`${box} w-20`} />個
          </label>
          <label className="flex items-center gap-1">
            1 日
            <input
              type="number"
              min={0}
              value={s.daily_reward_limit ?? ""}
              placeholder="無制限"
              onChange={(e) => set({ daily_reward_limit: e.target.value === "" ? null : int(e.target.value) })}
              className={`${box} w-24`}
            />
            回まで（空なら無制限。日本時間で日付が変わると戻る）
          </label>
        </div>
        <p className="text-xs opacity-70">
          報酬は対戦に参加した勝者だけがもらえます（登録パーティを公開した人は、挑戦者に負けても勝ってももらいません）。引き分けはもらえません。
        </p>
      </section>

      <section className="space-y-3 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="text-base font-bold">闘技場ショップ</h2>
        <p className="text-xs opacity-70">交換で渡すアイテム（ふつうは勝利報酬のアイテム）と個数で、アイテム・装備・モンスターをもらえます。在庫は無限です。モンスターは指定したレベルで仲間になります（控えがいっぱいなら預り所へ。1 回に 10 体まで）。</p>
        {rows.length === 0 && <p className="opacity-60">まだ品がありません</p>}
        <ul className="space-y-1">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <select value={keyOf(r)} onChange={(e) => setRow(i, fromKey(e.target.value))} className={`${box} min-w-0 flex-1`}>
                <optgroup label="アイテム">
                  {items.map((x) => (
                    <option key={`i${x.id}`} value={`i${x.id}`}>{x.name}</option>
                  ))}
                </optgroup>
                <optgroup label="装備">
                  {equipments.map((x) => (
                    <option key={`e${x.id}`} value={`e${x.id}`}>{x.name}</option>
                  ))}
                </optgroup>
                <optgroup label="モンスター">
                  {species.map((x) => (
                    <option key={`m${x.id}`} value={`m${x.id}`}>
                      {x.name}（{x.rank ?? "-"}）
                    </option>
                  ))}
                </optgroup>
              </select>
              {r.species_id !== null && (
                <label className="flex items-center gap-1">
                  Lv
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={r.monster_level}
                    onChange={(e) => setRow(i, { monster_level: Math.min(99, int(e.target.value, 1)) })}
                    className={`${box} w-16`}
                  />
                </label>
              )}
              <span>←</span>
              <select value={r.cost_item_id} onChange={(e) => setRow(i, { cost_item_id: Number(e.target.value) })} className={box}>
                {items.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </select>
              <span>×</span>
              <input type="number" min={1} value={r.cost_quantity} onChange={(e) => setRow(i, { cost_quantity: int(e.target.value, 1) })} className={`${box} w-20`} />
              <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">
                外す
              </button>
            </li>
          ))}
        </ul>
        {items.length > 0 && defaultCost !== undefined && (
          <button
            onClick={() => setRows((rs) => [...rs, { item_id: items[0].id, equipment_id: null, species_id: null, monster_level: 1, cost_item_id: defaultCost, cost_quantity: 5 }])}
            className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
          >
            ＋ 品を足す
          </button>
        )}
      </section>

      <button onClick={save} disabled={busy} className="rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {busy ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
