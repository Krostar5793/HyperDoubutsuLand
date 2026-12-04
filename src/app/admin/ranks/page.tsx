"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { RankGrowthEditor } from "./RankGrowthEditor";

/** ランクエディタ（管理者のみ）: ランクごとの成長倍率 */
export default function RanksPage() {
  const state = useLoad(async (supabase) => {
    const [{ data: ranks, error }, { data: species }] = await Promise.all([
      supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate, sort_order").order("sort_order"),
      supabase.from("Monster_Species").select("rank"),
    ]);
    if (error) throw new Error(error.message);
    const counts: Record<string, number> = {};
    for (const s of species ?? []) if (s.rank) counts[s.rank] = (counts[s.rank] ?? 0) + 1;
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="ranks" />
          <p className="text-sm opacity-70">
            成長倍率は、Lv50 までに伸びる量にかけます（低いランクほど大きくすると大器晩成）。各モンスターの Lv50 の値は「図鑑」で確かめられます。
          </p>
        </header>
        <RankGrowthEditor
          ranks={(ranks ?? []).map((r) => ({
            code: r.code,
            exp_rate: Number(r.exp_rate),
            recruit_rate: Number(r.recruit_rate),
            growth_rate: Number(r.growth_rate),
            species: counts[r.code] ?? 0,
          }))}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
