"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { GameScreen } from "@/components/stage/GameScreen";
import { allocationCost, expToNext, GROWTH, STATS, statsAt } from "@/lib/game/growth";
import { SLOT_LABEL, STAT_LABELS } from "@/lib/game/names";
import { toRankTable } from "@/lib/game/ranks";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { MonsterActions } from "./MonsterActions";

function MonsterDetailContent() {
  const id = useSearchParams().get("id") ?? "";
  const { user } = useSession();
  const state = useLoad(
    async (supabase) => {
      const [{ data: m, error }, { data: ranks }] = await Promise.all([
        supabase.from("Player_Monsters").select("*, species:Monster_Species(*)").eq("id", id).eq("owner_id", user.id).maybeSingle(),
        supabase.from("Ranks").select("code, exp_rate, recruit_rate"),
      ]);
      if (error) throw new Error(error.message);
      if (!m || !m.species) throw new Error("モンスターが見つかりません");
      return { m: { ...m, species: m.species }, ranks: ranks ?? [] };
    },
    [id],
  );

  return (
    <div className="space-y-6">
      <Link href="/monsters" className="inline-block text-sm underline opacity-70">
        ← モンスター一覧
      </Link>
      <Loaded state={state}>
        {({ m, ranks }) => {
          const species = m.species;
          const stats = statsAt(species, m);
          const rankTable = toRankTable(ranks as Parameters<typeof toRankTable>[0]);
          const atCap = m.level >= m.level_cap;
          const need = !atCap && species.rank ? expToNext(m.level, species.rank, rankTable) : null;
          const allocations = STATS.map((stat) => ({
            stat,
            label: STAT_LABELS[stat],
            value: stats[stat],
            times: m[`alloc_${stat}`],
            cost: allocationCost(m[`alloc_${stat}`]),
            gain: GROWTH.allocationGain[stat],
          }));
          return (
            <>
              <section className="flex items-center gap-4">
                <MonsterImage imagePath={species.image_path} name={species.name} size={96} />
                <div>
                  <h1 className="text-2xl font-bold">{m.nickname ?? species.name}</h1>
                  <p className="text-sm opacity-70">
                    {species.name}
                    {species.rank && ` / ランク ${species.rank}`} / {SLOT_LABEL(m.party_slot, m.in_storage)}
                  </p>
                  <p className="mt-1 font-semibold">
                    Lv {m.level} <span className="text-sm font-normal opacity-70">/ 上限 {m.level_cap}</span>
                  </p>
                  <p className="text-sm opacity-70">
                    {atCap ? "レベル上限に達しています" : need !== null ? `次のレベルまで ${(need - m.exp).toLocaleString()} EXP` : ""}
                  </p>
                </div>
              </section>
              {species.description && <p className="text-sm">{species.description}</p>}
              <MonsterActions monsterId={m.id} limitPoints={m.limit_points} allocations={allocations} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

export default function MonsterDetailPage() {
  return (
    <GameScreen screen="monster_detail">
      <Suspense>
        <MonsterDetailContent />
      </Suspense>
    </GameScreen>
  );
}
