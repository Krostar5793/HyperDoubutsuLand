"use client";

import { useState } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { equipmentName } from "@/lib/game/equipment";
import { describePassive, scaleEquipmentEffect, type PassiveRow } from "@/lib/game/passives";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 持っている装備 1 つ（効果は強化前の値） */
export type OwnedEquipment = {
  id: string;
  name: string;
  plus: number;
  growth: number;
  imagePath: string | null;
  monsterId: string | null;
  /** 身に着けているモンスターの名前（ニックネーム、なければ種族名） */
  wearer: string | null;
  effects: PassiveRow[];
};

type Names = Parameters<typeof describePassive>[1];

/** 効果の説明（強化値ぶん伸ばした値） */
export const describeEquipment = (e: OwnedEquipment, names: Names) =>
  e.effects.map((p) => describePassive(scaleEquipmentEffect(p, e.plus, e.growth), names)).join(" / ") || "効果なし";

/**
 * モンスターの装備（1 体につき 1 つ）。選ぶとすぐ身に着ける。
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
      {(() => {
        const current = owned.find((e) => e.monsterId === monsterId);
        const choices = owned.filter((e) => e.id !== current?.id);
        return (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
            {current ? (
              <>
                <EquipmentIcon path={current.imagePath} size={28} />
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
                  {e.monsterId ? `（${e.wearer} が装備中）` : ""}
                </option>
              ))}
            </select>
          </div>
        );
      })()}
      {owned.length === 0 && <p className="mt-1 text-xs opacity-60">装備を持っていません。ショップや鍛冶工房で手に入ります。</p>}
    </section>
  );
}
