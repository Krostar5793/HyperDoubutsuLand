"use client";

import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import { statsAt } from "@/lib/game/growth";
import type { PassiveRow } from "@/lib/game/passives";
import { toRankTable, type RankData } from "@/lib/game/ranks";
import { speciesElementResist, type ResistanceLevelCode } from "@/lib/game/resistance";
import { applySizeRates, loadSizeRules, sizeOf } from "@/lib/game/size";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { DexBook, type DexEntry } from "./DexBook";

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };

/**
 * 図鑑: すべての種族を番号順に並べる。入手した種族は元々の特技・ステータス（Lv50。LP・合成のボーナスなし）・耐性まで、
 * 出会っただけの種族は名前だけ、まだ出会っていない種族は「？？？」
 */
function DexContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [dex, species, elements, statusEffects, skillTypes, ranks, sizeRules, names] = await Promise.all([
      supabase.from("Player_Dex").select("species_id, owned").eq("owner_id", user.id),
      supabase.from("Monster_Species").select("*").order("id"),
      supabase.from("Elements").select("id, name").order("id"),
      supabase.from("Status_Effects").select("id, name").order("id"),
      supabase.from("Skill_Types").select("id, name").order("sort_order"),
      supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate"),
      loadSizeRules(supabase),
      loadPassiveNames(supabase),
    ]);
    for (const r of [dex, species, elements, statusEffects, skillTypes, ranks]) if (r.error) throw new Error(r.error.message);
    const owned = new Set((dex.data ?? []).filter((d) => d.owned).map((d) => d.species_id));
    const seen = new Set((dex.data ?? []).map((d) => d.species_id));
    const ownedIds = [...owned];

    // 入手した種族のぶんだけ、特技と耐性を読む
    const [speciesSkills, matchups, elementOverrides, statusRes, typeRes] = ownedIds.length
      ? await Promise.all([
          supabase
            .from("Species_Skills")
            .select("species_id, slot, skill:Skills(id, name, description, category, mp_cost, element_id)")
            .in("species_id", ownedIds)
            .order("slot"),
          supabase.from("Element_Matchups").select("attack_element_id, defense_element_id, level"),
          supabase.from("Species_Element_Resistances").select("species_id, element_id, level").in("species_id", ownedIds),
          supabase.from("Species_Status_Resistances").select("species_id, status_effect_id, level").in("species_id", ownedIds),
          supabase.from("Species_Type_Resistances").select("species_id, skill_type_id, level").in("species_id", ownedIds),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
    const skillIds = [...new Set((speciesSkills.data ?? []).flatMap((r) => (r.skill ? [r.skill.id] : [])))];
    const passives = skillIds.length ? ((await supabase.from("Skill_Passives").select("*").in("skill_id", skillIds).order("sort_order")).data ?? []) : [];

    const rankTable = toRankTable((ranks.data ?? []) as RankData[]);
    const elementName = new Map((elements.data ?? []).map((e) => [e.id, e.name]));
    const entries: DexEntry[] = (species.data ?? []).map((s): DexEntry => {
      if (!owned.has(s.id)) return { id: s.id, status: seen.has(s.id) ? "seen" : "unknown", name: s.name };
      const elementBase = speciesElementResist(s, matchups.data ?? [], (elementOverrides.data ?? []) as { species_id: number; element_id: number; level: string }[]);
      const level = (list: { level: string }[] | null | undefined, match: (x: never) => boolean) =>
        ((list ?? []).find((x) => match(x as never))?.level ?? "normal") as ResistanceLevelCode;
      return {
        id: s.id,
        status: "owned",
        name: s.name,
        rank: s.rank,
        element: s.element_id === null ? "無属性" : (elementName.get(s.element_id) ?? "？"),
        size: sizeOf(s),
        description: s.description,
        imagePath: s.image_path,
        stats: applySizeRates(statsAt(s, { level: 50, ...NO_ALLOC }, rankTable), sizeOf(s), sizeRules),
        skills: (speciesSkills.data ?? [])
          .filter((r) => r.species_id === s.id && r.skill)
          .map((r) => ({
            id: r.skill!.id,
            name: r.skill!.name ?? "特技",
            description: r.skill!.description,
            category: r.skill!.category,
            mpCost: r.skill!.mp_cost,
            elementName: r.skill!.element_id === null ? null : (elementName.get(r.skill!.element_id) ?? null),
            passives: passives.filter((p) => p.skill_id === r.skill!.id) as PassiveRow[],
          })),
        resist: {
          elements: (elements.data ?? []).map((e) => ({ name: e.name, level: elementBase[String(e.id)] ?? "normal" })),
          statuses: (statusEffects.data ?? []).map((e) => ({
            name: e.name,
            level: level(statusRes.data, (x: { species_id: number; status_effect_id: number }) => x.species_id === s.id && x.status_effect_id === e.id),
          })),
          types: (skillTypes.data ?? []).map((t) => ({
            name: t.name,
            level: level(typeRes.data, (x: { species_id: number; skill_type_id: number }) => x.species_id === s.id && x.skill_type_id === t.id),
          })),
        },
      };
    });
    return { entries, names };
  });
  return <Loaded state={state}>{(d) => <DexBook entries={d.entries} names={d.names} />}</Loaded>;
}

export default function DexPage() {
  return (
    <GameScreen screen="dex" fill>
      <DexContent />
    </GameScreen>
  );
}
