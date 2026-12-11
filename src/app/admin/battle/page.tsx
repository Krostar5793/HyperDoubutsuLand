"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { toRankTable, type RankData } from "@/lib/game/ranks";
import { Loaded, useLoad } from "@/lib/session";
import { BattleSettingsEditor, type SimSpecies } from "./BattleSettingsEditor";

/** 戦闘エディタ（管理者のみ）: 耐性ごとの倍率と、全体のダメージの倍率 */
export default function BattleSettingsPage() {
  const state = useLoad(async (supabase) => {
    const [levels, settings, species, ranks, sizes, skills] = await Promise.all([
      supabase.from("Resistance_Levels").select("code, name, multiplier, effect, sort_order").order("sort_order"),
      supabase.from("Battle_Settings").select("damage_rate").maybeSingle(),
      supabase.from("Monster_Species").select("id, name, rank, size, hp, mp, atk, def, int, spd"),
      supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate"),
      supabase.from("Size_Rules").select("*"),
      supabase.from("Skills").select("category, attack_stat, power, stat_curve").eq("category", "attack"),
    ]);
    for (const r of [levels, settings, species, ranks, sizes, skills]) if (r.error) throw new Error(r.error.message);
    // 目安に使う特技の威力: 区間のない攻撃の特技の平均（攻撃・賢さそれぞれ）
    const avgPower = (stat: string) => {
      const list = (skills.data ?? []).filter((s) => s.attack_stat === stat && !(Array.isArray(s.stat_curve) && s.stat_curve.length));
      return list.length ? Math.round(list.reduce((n, s) => n + Number(s.power), 0) / list.length) : 100;
    };
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="battle" />
          <p className="text-sm opacity-70">耐性ごとの倍率と、全体のダメージの倍率を編集します。保存すると、次に始まる戦闘から使われます。</p>
        </header>
        <BattleSettingsEditor
          levels={(levels.data ?? []).map((l) => ({ code: l.code, name: l.name, effect: l.effect, multiplier: Number(l.multiplier) }))}
          damageRate={Number(settings.data?.damage_rate ?? 1)}
          species={(species.data ?? []) as SimSpecies[]}
          ranks={toRankTable((ranks.data ?? []).map((r) => ({ ...r, exp_rate: Number(r.exp_rate), recruit_rate: Number(r.recruit_rate), growth_rate: Number(r.growth_rate) })) as RankData[])}
          sizes={(sizes.data ?? []).map((r) => ({ ...r, hp_rate: Number(r.hp_rate), mp_rate: Number(r.mp_rate), atk_rate: Number(r.atk_rate), def_rate: Number(r.def_rate), int_rate: Number(r.int_rate), spd_rate: Number(r.spd_rate) }))}
          powers={{ atk: avgPower("atk"), int: avgPower("int") }}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
