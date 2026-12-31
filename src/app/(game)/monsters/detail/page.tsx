"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { GameScreen } from "@/components/stage/GameScreen";
import { allocationCost, ARENA_LEVEL, expToNext, GROWTH, STATS, statsAt } from "@/lib/game/growth";
import {
  applyPassiveResist,
  applyPassiveStats,
  describePassive,
  loadUnitSkills,
  modifiedMpCost,
  resolvePassiveResist,
  resolveStatusResist,
  skillModsOf,
} from "@/lib/game/passives";
import { speciesElementResist, type ResistanceLevelCode } from "@/lib/game/resistance";
import { applySizeRates, loadSizeRules, sizeOf } from "@/lib/game/size";
import { SLOT_LABEL, STAT_LABELS, skillStatText } from "@/lib/game/names";
import { toRankTable } from "@/lib/game/ranks";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { MonsterActions } from "./MonsterActions";
import { AutoSettings } from "./AutoSettings";
import { LockToggle } from "./LockToggle";
import { NicknameEditor } from "./NicknameEditor";
import { EquipmentSection, type OwnedEquipment } from "./EquipmentSection";
import { DiceTables } from "./DiceTables";
import type { PassiveRow } from "@/lib/game/passives";
import type { Tactic } from "@/lib/game/battle";

/** 耐性の段階ごとの色 */
const RESIST_COLORS: Record<ResistanceLevelCode, string> = {
  weak: "border-red-400 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  normal: "border-black/10 opacity-60 dark:border-white/15",
  resist: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  adapt: "border-sky-500 bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  immune: "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  absorb: "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  reflect: "border-fuchsia-500 bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-200",
};

function MonsterDetailContent() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const fromArena = params.get("from") === "arena";
  const { user } = useSession();
  const state = useLoad(
    async (supabase) => {
      const [{ data: m, error }, { data: ranks }] = await Promise.all([
        supabase.from("Player_Monsters").select("*, species:Monster_Species(*)").eq("id", id).eq("owner_id", user.id).maybeSingle(),
        supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate"),
      ]);
      if (error) throw new Error(error.message);
      if (!m || !m.species) throw new Error("モンスターが見つかりません");
      // 特技（使う特技とパッシブ特技）
      const unit = (await loadUnitSkills(supabase, [{ key: "m", monsterId: m.id, speciesId: m.species_id }])).get("m")!;
      const ids = [...unit.active, ...unit.passive];
      const [{ data: skills }, { data: elements }, { data: statusEffects }, { data: levels }, matchups, elementOverrides, statusRes, skillTypes, typeRes] = await Promise.all([
        ids.length ? supabase.from("Skills").select("id, name, description, category, mp_cost, slot_cost, element_id, skill_type_id, attack_stat, stat_ref_percent, gamble_kind").in("id", ids) : Promise.resolve({ data: [] }),
        supabase.from("Elements").select("id, name").order("id"),
        supabase.from("Status_Effects").select("id, name").eq("has_resist", true).order("id"),
        supabase.from("Resistance_Levels").select("code, name"),
        supabase.from("Element_Matchups").select("attack_element_id, defense_element_id, level"),
        supabase.from("Species_Element_Resistances").select("species_id, element_id, level").eq("species_id", m.species_id),
        supabase.from("Species_Status_Resistances").select("status_effect_id, level").eq("species_id", m.species_id),
        supabase.from("Skill_Types").select("id, name").order("sort_order"),
        supabase.from("Species_Type_Resistances").select("skill_type_id, level").eq("species_id", m.species_id),
      ]);
      // 耐性: 種族の耐性 → パッシブ特技（指定 → 段階）の順に重ねる（戦闘と同じ）
      const elementBase = speciesElementResist(m.species, matchups.data ?? [], elementOverrides.data ?? []);
      const statusBase: Record<string, ResistanceLevelCode> = Object.fromEntries(
        (statusRes.data ?? []).map((r) => [String(r.status_effect_id), r.level as ResistanceLevelCode]),
      );
      const statusSet = applyPassiveResist(
        statusBase,
        unit.passives.filter((p) => p.effect_type !== "status_resist_step"),
        "status_resist",
        (statusEffects ?? []).map((e) => e.id),
      );
      const resist = {
        elements: (() => {
          const final = resolvePassiveResist(elementBase, unit.passives, "element_resist", (elements ?? []).map((e) => e.id));
          return (elements ?? []).map((e) => ({
            id: e.id,
            name: e.name,
            base: elementBase[String(e.id)] ?? "normal",
            level: final[String(e.id)]?.level ?? "normal",
            over: final[String(e.id)]?.over ?? 0,
          }));
        })(),
        statuses: (() => {
          const final = resolveStatusResist(statusSet, unit.passives, (statusEffects ?? []).map((e) => e.id));
          return (statusEffects ?? []).map((e) => ({
            id: e.id,
            name: e.name,
            base: statusBase[String(e.id)] ?? "normal",
            level: final[String(e.id)]?.level ?? "normal",
            over: final[String(e.id)]?.over ?? 0,
          }));
        })(),
        types: (() => {
          const base: Record<string, ResistanceLevelCode> = Object.fromEntries(
            (typeRes.data ?? []).map((r) => [String(r.skill_type_id), r.level as ResistanceLevelCode]),
          );
          const final = resolvePassiveResist(base, unit.passives, "type_resist", (skillTypes.data ?? []).map((t) => t.id));
          return (skillTypes.data ?? []).map((t) => ({
            id: t.id,
            name: t.name,
            base: base[String(t.id)] ?? "normal",
            level: final[String(t.id)]?.level ?? "normal",
            over: final[String(t.id)]?.over ?? 0,
          }));
        })(),
      };
      const parentIds = [m.parent_a_species_id, m.parent_b_species_id].filter((x): x is number => x != null);
      const [allSkills, sizeRules, equipments, parentRows, slotSymbols] = await Promise.all([
        supabase.from("Skills").select("id, name"),
        loadSizeRules(supabase),
        supabase
          .from("Player_Equipments")
          .select("id, plus, monster_id, equipment:Equipments(name, growth_per_level, image_path, effects:Equipment_Effects(*)), monster:Player_Monsters(nickname, species:Monster_Species(name))")
          .eq("owner_id", user.id)
          .order("obtained_at"),
        parentIds.length ? supabase.from("Monster_Species").select("id, name, rank, image_path").in("id", parentIds) : Promise.resolve({ data: [] }),
        supabase.from("Slot_Symbols").select("id, name, label"),
      ]);
      // 合成で生まれた個体の両親（4体合成の手がかり）
      const parentOf = (sid: number) => {
        const x = (parentRows.data ?? []).find((r) => r.id === sid);
        return { name: x?.name ?? "（図鑑から消えたモンスター）", rank: x?.rank ?? null, imagePath: x?.image_path ?? null };
      };
      const parents =
        m.parent_a_species_id != null && m.parent_b_species_id != null ? [parentOf(m.parent_a_species_id), parentOf(m.parent_b_species_id)] : null;
      const owned: OwnedEquipment[] = (equipments.data ?? [])
        .filter((e) => e.equipment)
        .map((e) => ({
          id: e.id,
          name: e.equipment!.name,
          plus: e.plus,
          growth: Number(e.equipment!.growth_per_level),
          imagePath: e.equipment!.image_path,
          monsterId: e.monster_id,
          wearer: e.monster_id ? (e.monster?.nickname ?? e.monster?.species?.name ?? "？") : null,
          effects: [...(e.equipment!.effects ?? [])]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((x) => ({ ...x, skill_id: 0 }) as PassiveRow),
        }));
      return {
        m: { ...m, species: m.species },
        ranks: ranks ?? [],
        unit,
        resist,
        owned,
        sizeRule: sizeRules.get(sizeOf(m.species)) ?? null,
        skills: ids.map((id) => (skills ?? []).find((k) => k.id === id)).filter((k) => !!k),
        parents,
        names: {
          elements: Object.fromEntries((elements ?? []).map((e) => [e.id, e.name])),
          statusEffects: Object.fromEntries((statusEffects ?? []).map((e) => [e.id, e.name])),
          skills: Object.fromEntries((allSkills.data ?? []).map((e) => [e.id, e.name ?? ""])),
          levels: Object.fromEntries((levels ?? []).map((l) => [l.code, l.name])),
          skillTypes: Object.fromEntries((skillTypes.data ?? []).map((t) => [t.id, t.name])),
          slotSymbols: Object.fromEntries((slotSymbols.data ?? []).map((t) => [t.id, `${t.label} ${t.name}`])),
        },
      };
    },
    [id],
  );

  return (
    <div className="space-y-6">
      <Link href={fromArena ? "/arena" : "/monsters"} className="inline-block text-sm underline opacity-70">
        {fromArena ? "← 闘技場" : "← モンスター一覧"}
      </Link>
      <Loaded state={state}>
        {({ m, ranks, unit, resist, owned, sizeRule, skills, parents, names }) => {
          const species = m.species;
          // サイズの倍率 → パッシブ特技のステータスの変化（戦闘と同じ）
          const size = sizeOf(species);
          const rankTable = toRankTable(ranks as Parameters<typeof toRankTable>[0]);
          const statsOf = (level: number) =>
            applyPassiveStats(applySizeRates(statsAt(species, { ...m, level }, rankTable), size, sizeRule ? [sizeRule] : []), unit.passives);
          const stats = statsOf(m.level);
          // 闘技場ではレベル 50 に固定して戦う
          const arenaStats = statsOf(ARENA_LEVEL);
          const mods = skillModsOf(unit.passives);
          const atCap = m.level >= m.level_cap;
          const need = !atCap && species.rank ? expToNext(m.level, species.rank, rankTable) : null;
          const allocations = STATS.map((stat) => ({
            stat,
            label: STAT_LABELS[stat],
            value: stats[stat],
            arena: arenaStats[stat],
            times: m[`alloc_${stat}`],
            cost: allocationCost(m[`alloc_${stat}`]),
            gain: GROWTH.allocationGain[stat],
          }));
          return (
            <>
              <section className="flex items-center gap-4">
                <MonsterImage imagePath={species.image_path} name={species.name} size={96} />
                <div>
                  <NicknameEditor monsterId={m.id} nickname={m.nickname} speciesName={species.name} />
                  <div className="mt-1">
                    <LockToggle monsterId={m.id} locked={m.locked} />
                  </div>
                  <p className="text-sm opacity-70">
                    {species.name}
                    {species.rank && ` / ランク ${species.rank}`} / サイズ {size} / {SLOT_LABEL(m.party_slot, m.in_storage)}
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
                <h2 className="mb-2 font-bold">両親</h2>
                {parents ? (
                  <div className="flex flex-wrap items-center gap-3">
                    {parents.map((p, i) => (
                      <div key={i} className="contents">
                        {i > 0 && <span className="text-xl font-bold opacity-60">×</span>}
                        <div className="flex items-center gap-2 rounded-lg border border-black/10 px-3 py-2 dark:border-white/15">
                          <MonsterImage imagePath={p.imagePath} name={p.name} size={48} />
                          <div>
                            <p className="font-semibold">{p.name}</p>
                            {p.rank && <p className="text-xs opacity-70">ランク {p.rank}</p>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm opacity-60">
                    {m.source === "fusion"
                      ? "記録がありません（両親を記録するようになる前に合成で生まれたモンスターです）"
                      : "なし（合成で生まれたモンスターではありません）"}
                  </p>
                )}
              </section>
              <section>
                <h2 className="mb-2 font-bold">特技</h2>
                {skills.length === 0 ? (
                  <p className="text-sm opacity-60">特技を覚えていません（戦闘では「戦う」だけ）</p>
                ) : (
                  <ul className="space-y-1">
                    {skills.map((k) => {
                      const passive = k.category === "passive";
                      const mp = modifiedMpCost(mods, { ...k, mp_cost: k.mp_cost, typeId: k.skill_type_id });
                      return (
                        <li key={k.id} className="rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
                          <div className="flex items-center gap-2">
                            {passive && <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800 dark:bg-violet-950 dark:text-violet-200">パッシブ</span>}
                            {k.gamble_kind && (
                              <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                                {k.gamble_kind === "dice" ? "🎲 ダイス" : "🎰 スロット"}
                              </span>
                            )}
                            <span className="font-semibold">{k.name}</span>
                            {k.element_id != null && names.elements[k.element_id] && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">{names.elements[k.element_id]}属性</span>}
                            {k.skill_type_id != null && names.skillTypes[k.skill_type_id] && (
                              <span className="rounded bg-sky-100 px-1.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-200">{names.skillTypes[k.skill_type_id]}</span>
                            )}
                            {!passive && (
                              <span className="ml-auto text-xs opacity-70">
                                MP {mp}
                                {mp < k.mp_cost && <span className="ml-1 text-emerald-600">（↓{k.mp_cost - mp}）</span>}
                                {mp > k.mp_cost && <span className="ml-1 text-red-600">（↑{mp - k.mp_cost}）</span>}
                              </span>
                            )}
                            <span className={`${passive ? "ml-auto " : ""}shrink-0 rounded bg-black/5 px-1.5 text-xs dark:bg-white/10`}>{k.slot_cost}枠</span>
                          </div>
                          {k.description && <div className="text-xs opacity-70">{k.description}</div>}
                          {skillStatText(k) && <div className="text-xs opacity-60">{skillStatText(k)}</div>}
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
              {skills.some((k) => k.gamble_kind === "dice") && (
                <DiceTables monsterId={m.id} diceSkills={skills.filter((k) => k.gamble_kind === "dice").map((k) => ({ id: k.id, name: k.name ?? "ダイス" }))} />
              )}
              <section>
                <h2 className="mb-2 font-bold">耐性</h2>
                {[
                  { title: "属性", list: resist.elements },
                  { title: "状態異常", list: resist.statuses },
                  ...(resist.types.length ? [{ title: "特技のタイプ", list: resist.types }] : []),
                ].map(({ title, list }) => (
                  <div key={title} className="mb-2">
                    <h3 className="mb-1 text-xs font-semibold opacity-70">{title}</h3>
                    {list.length === 0 ? (
                      <p className="text-xs opacity-60">登録がありません</p>
                    ) : (
                      <ul className="flex flex-wrap gap-1.5">
                        {list.map((r) => {
                          const changed = r.level !== r.base || r.over > 0;
                          const label = `${names.levels[r.level] ?? r.level}${r.over > 0 ? `+${r.over}` : ""}`;
                          return (
                            <li
                              key={r.id}
                              title={changed ? `パッシブ特技で変化（もとは「${names.levels[r.base] ?? r.base}」）` : undefined}
                              className={`rounded border px-2 py-0.5 text-xs ${RESIST_COLORS[r.level]} ${changed ? "ring-1 ring-violet-500" : ""}`}
                            >
                              {r.name} <span className="font-semibold">{label}</span>
                              {changed && <span className="ml-1 text-violet-600 dark:text-violet-300">★</span>}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ))}
                {[...resist.elements, ...resist.statuses, ...resist.types].some((r) => r.level !== r.base || r.over > 0) && (
                  <p className="text-xs opacity-60">★ はパッシブ特技で変わった耐性です。「無効+1」は無効を超えたぶんで、耐性が下がるのをそのぶん防ぎます。</p>
                )}
              </section>
              <EquipmentSection monsterId={m.id} owned={owned} names={names} />
              <AutoSettings
                monsterId={m.id}
                initialTactic={(m.tactic ?? "balanced") as Tactic}
                initialOff={m.auto_off_skills ?? []}
                initialFavor={m.auto_favor_skills ?? []}
                skills={skills.filter((k) => k.category !== "passive").map((k) => ({ id: k.id, name: k.name ?? "特技" }))}
              />
              <MonsterActions
                locked={m.locked}
                monsterId={m.id}
                limitPoints={m.limit_points}
                allocations={allocations}
                note={
                  [
                    sizeRule && ["hp", "mp", "atk", "def", "int", "spd"].some((k) => Number(sizeRule[`${k}_rate` as "hp_rate"]) !== 1)
                      ? `サイズ ${size} の倍率を含みます。`
                      : "",
                    unit.passives.some((p) => p.effect_type === "stat") ? "パッシブ特技・装備のステータスの変化を含みます。" : "",
                  ].join("") || undefined
                }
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
