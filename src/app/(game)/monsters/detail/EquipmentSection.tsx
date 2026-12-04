"use client";

import { useState } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { EQUIPMENT_SLOTS, equipmentName, type EquipmentSlot } from "@/lib/game/equipment";
import { describePassive, scaleEquipmentEffect, type PassiveRow } from "@/lib/game/passives";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 持っている装備 1 つ（効果は強化前の値） */
export type OwnedEquipment = {
  id: string;
  name: string;
  slot: EquipmentSlot;
  plus: number;
  growth: number;
  imagePath: string | null;
  monsterId: string | null;
  effects: PassiveRow[];
};

type Names = Parameters<typeof describePassive>[1];

/** 効果の説明（強化値ぶん伸ばした値） */
export const describeEquipment = (e: OwnedEquipment, names: Names) =>
  e.effects.map((p) => describePassive(scaleEquipmentEffect(p, e.plus, e.growth), names)).join(" / ") || "効果なし";

/**
 * モンスターの装備（武器・防具・アクセサリを 1 つずつ）。選ぶとすぐ身に着ける。
 * ほかのモンスターが着けている装備を選ぶと、そちらからは外れる
 */
export function EquipmentSection({ monsterId, owned, names }: { monsterId: string; owned: OwnedEquipment[]; names: Names }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const equip = async (equipmentId: string | null, current: OwnedEquipment | undefined) => {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const res = equipmentId
      ? await supabase.rpc("equip_equipment", { p_equipment_id: equipmentId, p_monster_id: monsterId })
      : current
        ? await supabase.rpc("equip_equipment", { p_equipment_id: current.id, p_monster_id: null as unknown as string })
        : { error: null };
    setBusy(false);
    if (res.error) return setError(res.error.message);
    notifyChanged();
  };

  return (
    <section>
      <h2 className="mb-2 font-bold">装備</h2>
      {error && <p className="mb-2 rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <ul className="space-y-2">
        {(Object.keys(EQUIPMENT_SLOTS) as EquipmentSlot[]).map((slot) => {
          const current = owned.find((e) => e.slot === slot && e.monsterId === monsterId);
          const choices = owned.filter((e) => e.slot === slot && e.id !== current?.id);
          return (
            <li key={slot} className="flex flex-wrap items-center gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
              <span className="w-20 font-semibold">{EQUIPMENT_SLOTS[slot]}</span>
              {current ? (
                <>
                  <EquipmentIcon path={current.imagePath} slot={slot} size={28} />
                  <span className="font-semibold">{equipmentName(current.name, current.plus)}</span>
                  <span className="text-xs text-amber-700 dark:text-amber-300">{describeEquipment(current, names)}</span>
                </>
              ) : (
                <span className="opacity-50">なし</span>
              )}
              <select
                value=""
                disabled={busy}
                onChange={(e) => equip(e.target.value === "__off" ? null : e.target.value, current)}
                className="ml-auto rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
              >
                <option value="">{current ? "変える…" : "身に着ける…"}</option>
                {current && <option value="__off">外す</option>}
                {choices.map((e) => (
                  <option key={e.id} value={e.id}>
                    {equipmentName(e.name, e.plus)}
                    {e.monsterId ? "（ほかのモンスターが装備中）" : ""}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      {owned.length === 0 && <p className="mt-1 text-xs opacity-60">装備を持っていません。ショップや鍛冶工房で手に入ります。</p>}
    </section>
  );
}
