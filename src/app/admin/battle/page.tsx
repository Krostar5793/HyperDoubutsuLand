"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { BattleSettingsEditor } from "./BattleSettingsEditor";

/** 戦闘エディタ（管理者のみ）: 耐性ごとの倍率と、レベルによるダメージの倍率 */
export default function BattleSettingsPage() {
  const state = useLoad(async (supabase) => {
    const [levels, settings] = await Promise.all([
      supabase.from("Resistance_Levels").select("code, name, multiplier, effect, sort_order").order("sort_order"),
      supabase.from("Battle_Settings").select("level_damage_start, level_damage_end, level_damage_rate").maybeSingle(),
    ]);
    if (levels.error) throw new Error(levels.error.message);
    if (settings.error) throw new Error(settings.error.message);
    const s = settings.data;
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="battle" />
          <p className="text-sm opacity-70">耐性ごとの倍率と、レベルが上がったときのダメージの倍率を編集します。保存すると、次に始まる戦闘から使われます。</p>
        </header>
        <BattleSettingsEditor
          levels={(levels.data ?? []).map((l) => ({ code: l.code, name: l.name, effect: l.effect, multiplier: Number(l.multiplier) }))}
          levelDamage={{ start: s?.level_damage_start ?? 30, end: s?.level_damage_end ?? 50, rate: Number(s?.level_damage_rate ?? 0.5) }}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
