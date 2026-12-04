"use client";

import { useState } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { describeEquipmentEffects, EQUIPMENT_SLOTS, equipmentName, MAX_PLUS, type EquipmentSlot, type PassiveNames } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Material = { itemId: number; name: string; quantity: number };
type Def = {
  id: number;
  name: string;
  description: string | null;
  imagePath: string | null;
  slot: EquipmentSlot;
  growth: number;
  craftCost: number | null;
  upgradeCost: number | null;
  effects: Omit<PassiveRow, "skill_id">[];
  craft: Material[];
  upgrade: Material[];
};
export type ForgeData = {
  perica: number;
  /** 持っているアイテムの数（item id → 数） */
  have: Record<number, number>;
  names: PassiveNames;
  defs: Def[];
  owned: { id: string; plus: number; equipped: boolean; equipmentId: number }[];
};

const btn = "rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40";

/** 必要な素材と費用（足りないものは赤） */
function Costs({ materials, times, perica, cost, have }: { materials: Material[]; times: number; perica: number; cost: number; have: Record<number, number> }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {materials.map((m) => {
        const need = m.quantity * times;
        const ok = (have[m.itemId] ?? 0) >= need;
        return (
          <span key={m.itemId} className={ok ? "" : "font-semibold text-red-600"}>
            {m.name} {have[m.itemId] ?? 0}/{need}
          </span>
        );
      })}
      {cost > 0 && <span className={perica >= cost ? "" : "font-semibold text-red-600"}>{cost.toLocaleString()} P</span>}
      {materials.length === 0 && cost === 0 && <span className="opacity-60">費用なし</span>}
    </span>
  );
}

const enough = (materials: Material[], times: number, cost: number, have: Record<number, number>, perica: number) =>
  materials.every((m) => (have[m.itemId] ?? 0) >= m.quantity * times) && perica >= cost;

/** 鍛冶工房: 素材とペリーカで装備を作る・強化する（強化は必ず成功。+10 まで） */
export function ForgeWorkshop({ data }: { data: ForgeData }) {
  const [tab, setTab] = useState<"craft" | "upgrade">("craft");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const craftable = data.defs.filter((d) => d.craftCost !== null);
  const defOf = new Map(data.defs.map((d) => [d.id, d]));
  const upgradable = data.owned.filter((o) => defOf.get(o.equipmentId)?.upgradeCost !== null && defOf.has(o.equipmentId));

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
        <h1 className="text-2xl font-bold">鍛冶工房</h1>
        <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-100">{data.perica.toLocaleString()} P</span>
      </div>
      <div className="flex gap-2">
        {(
          [
            ["craft", "作る"],
            ["upgrade", "強化する"],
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

      {tab === "craft" ? (
        craftable.length === 0 ? (
          <p className="text-sm opacity-60">いまは作れる装備がありません。</p>
        ) : (
          <ul className="space-y-2">
            {craftable.map((d) => {
              const ok = enough(d.craft, 1, d.craftCost!, data.have, data.perica);
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                  <EquipmentIcon path={d.imagePath} slot={d.slot} size={40} />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-semibold">
                      {d.name} <span className="text-xs font-normal opacity-70">{EQUIPMENT_SLOTS[d.slot]}</span>
                    </p>
                    {d.description && <p className="text-xs opacity-70">{d.description}</p>}
                    <p className="text-xs text-amber-700 dark:text-amber-300">{describeEquipmentEffects(d.effects, 0, d.growth, data.names)}</p>
                    <Costs materials={d.craft} times={1} cost={d.craftCost!} have={data.have} perica={data.perica} />
                  </div>
                  <button disabled={busy || !ok} onClick={() => run(() => supabase.rpc("forge_craft", { p_equipment_id: d.id }), `${d.name} を作りました！`)} className={btn}>
                    作る
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : upgradable.length === 0 ? (
        <p className="text-sm opacity-60">強化できる装備を持っていません。</p>
      ) : (
        <ul className="space-y-2">
          {upgradable.map((o) => {
            const d = defOf.get(o.equipmentId)!;
            const next = o.plus + 1;
            const max = o.plus >= MAX_PLUS;
            const cost = d.upgradeCost! * next;
            const ok = !max && enough(d.upgrade, next, cost, data.have, data.perica);
            return (
              <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                <EquipmentIcon path={d.imagePath} slot={d.slot} size={40} />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-semibold">
                    {equipmentName(d.name, o.plus)}
                    {o.equipped && <span className="ml-2 text-xs font-normal opacity-70">装備中</span>}
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {describeEquipmentEffects(d.effects, o.plus, d.growth, data.names)}
                    {!max && <> → <span className="font-semibold">+{next}: {describeEquipmentEffects(d.effects, next, d.growth, data.names)}</span></>}
                  </p>
                  {max ? <p className="text-xs opacity-60">これ以上は強化できません（+{MAX_PLUS}）</p> : <Costs materials={d.upgrade} times={next} cost={cost} have={data.have} perica={data.perica} />}
                </div>
                {!max && (
                  <button
                    disabled={busy || !ok}
                    onClick={() => run(() => supabase.rpc("forge_upgrade", { p_player_equipment_id: o.id }), `${equipmentName(d.name, next)} になりました！`)}
                    className={btn}
                  >
                    +{next} に強化
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
