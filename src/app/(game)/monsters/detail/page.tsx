"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { GameScreen } from "@/components/stage/GameScreen";
import { allocationCost, expToNext, GROWTH, STATS, statsAt } from "@/lib/game/growth";
import { applyPassiveStats, describePassive, loadUnitSkills, modifiedMpCost, skillModsOf } from "@/lib/game/passives";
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
      // 特技（使う特技とパッシブ特技）
      const unit = (await loadUnitSkills(supabase, [{ key: "m", monsterId: m.id, speciesId: m.species_id }])).get("m")!;
      const ids = [...unit.active, ...unit.passive];
      const [{ data: skills }, { data: elements }, { data: statusEffects }, { data: levels }] = await Promise.all([
        ids.length ? supabase.from("Skills").select("id, name, description, category, mp_cost, element_id").in("id", ids) : Promise.resolve({ data: [] }),
        supabase.from("Elements").select("id, name"),
        supabase.from("Status_Effects").select("id, name"),
        supabase.from("Resistance_Levels").select("code, name"),
      ]);
      const allSkills = await supabase.from("Skills").select("id, name");
      return {
        m: { ...m, species: m.species },
        ranks: ranks ?? [],
        unit,
        skills: ids.map((id) => (skills ?? []).find((k) => k.id === id)).filter((k) => !!k),
        names: {
          elements: Object.fromEntries((elements ?? []).map((e) => [e.id, e.name])),
          statusEffects: Object.fromEntries((statusEffects ?? []).map((e) => [e.id, e.name])),
          skills: Object.fromEntries((allSkills.data ?? []).map((e) => [e.id, e.name ?? ""])),
          levels: Object.fromEntries((levels ?? []).map((l) => [l.code, l.name])),
        },
      };
    },
    [id],
  );

  return (
    <div className="space-y-6">
      <Link href="/monsters" className="inline-block text-sm underline opacity-70">
        ← モンスター一覧
      </Link>
      <Loaded state={state}>
        {({ m, ranks, unit, skills, names }) => {
          const species = m.species;
          // パッシブ特技のステータスの変化も入れる（戦闘と同じ）
          const stats = applyPassiveStats(statsAt(species, m), unit.passives);
          const mods = skillModsOf(unit.passives);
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
              <section>
                <h2 className="mb-2 font-bold">特技</h2>
                {skills.length === 0 ? (
                  <p className="text-sm opacity-60">特技を覚えていません（戦闘では「戦う」だけ）</p>
                ) : (
                  <ul className="space-y-1">
                    {skills.map((k) => {
                      const passive = k.category === "passive";
                      const mp = modifiedMpCost(mods, { ...k, mp_cost: k.mp_cost });
                      return (
                        <li key={k.id} className="rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
                          <div className="flex items-center gap-2">
                            {passive && <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800 dark:bg-violet-950 dark:text-violet-200">パッシブ</span>}
                            <span className="font-semibold">{k.name}</span>
                            {!passive && (
                              <span className="ml-auto text-xs opacity-70">
                                MP {mp}
                                {mp < k.mp_cost && <span className="ml-1 text-emerald-600">（↓{k.mp_cost - mp}）</span>}
                              </span>
                            )}
                          </div>
                          {k.description && <div className="text-xs opacity-70">{k.description}</div>}
                          {passive && (
                            <div className="text-xs text-violet-700 dark:text-violet-300">
                              {unit.passives
                                .filter((p) => p.skill_id === k.id)
                                .map((p) => describePassive(p, names))
                                .join(" / ")}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              <MonsterActions
                monsterId={m.id}
                limitPoints={m.limit_points}
                allocations={allocations}
                note={unit.passives.some((p) => p.effect_type === "stat") ? "パッシブ特技のステータスの変化を含みます。" : undefined}
              />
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
