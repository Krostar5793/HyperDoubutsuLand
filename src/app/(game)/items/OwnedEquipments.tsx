"use client";

import Link from "next/link";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { describeEquipmentEffects, EQUIPMENT_SLOTS, equipmentName, loadPassiveNames, type EquipmentSlot } from "@/lib/game/equipment";
import type { PassiveRow } from "@/lib/game/passives";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { monsterPath } from "../monsters/actions";

/** 持っている装備の一覧（だれが身に着けているか）。身に着けるのはモンスター詳細から */
export function OwnedEquipments() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [{ data, error }, names] = await Promise.all([
      supabase
        .from("Player_Equipments")
        .select(
          "id, plus, monster_id, equipment:Equipments(name, slot, image_path, growth_per_level, effects:Equipment_Effects(*)), monster:Player_Monsters(nickname, species:Monster_Species(name))",
        )
        .eq("owner_id", user.id)
        .order("obtained_at"),
      loadPassiveNames(supabase),
    ]);
    if (error) throw new Error(error.message);
    return { list: data ?? [], names };
  });
  return (
    <section>
      <h2 className="mb-2 font-bold">装備</h2>
      <Loaded state={state}>
        {({ list, names }) =>
          list.length === 0 ? (
            <p className="text-sm opacity-60">装備を持っていません（ショップ・鍛冶工房で手に入ります）</p>
          ) : (
            <ul className="divide-y divide-black/5 rounded-xl border border-black/10 dark:divide-white/10 dark:border-white/15">
              {list.map((e) =>
                e.equipment ? (
                  <li key={e.id} className="flex items-center gap-3 p-3">
                    <EquipmentIcon path={e.equipment.image_path} slot={e.equipment.slot as EquipmentSlot} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">
                        {equipmentName(e.equipment.name, e.plus)}{" "}
                        <span className="text-xs font-normal opacity-70">{EQUIPMENT_SLOTS[e.equipment.slot as EquipmentSlot]}</span>
                      </div>
                      <div className="text-xs text-amber-700 dark:text-amber-300">
                        {describeEquipmentEffects(
                          [...(e.equipment.effects ?? [])].sort((a, b) => a.sort_order - b.sort_order) as Omit<PassiveRow, "skill_id">[],
                          e.plus,
                          Number(e.equipment.growth_per_level),
                          names,
                        )}
                      </div>
                    </div>
                    {e.monster_id && e.monster ? (
                      <Link href={monsterPath(e.monster_id)} className="text-xs underline">
                        {e.monster.nickname ?? e.monster.species?.name} が装備中
                      </Link>
                    ) : (
                      <span className="text-xs opacity-60">だれも装備していない</span>
                    )}
                  </li>
                ) : null,
              )}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}
