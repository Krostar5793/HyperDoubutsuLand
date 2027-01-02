"use client";

import { skillStatText } from "@/lib/game/names";
import { GameScreen } from "@/components/stage/GameScreen";
import { loadPassiveNames } from "@/lib/game/equipment";
import { statsAt } from "@/lib/game/growth";
import type { PassiveRow } from "@/lib/game/passives";
import { toRankTable, type RankData } from "@/lib/game/ranks";
import { speciesElementResist, type ResistanceLevelCode } from "@/lib/game/resistance";
import { applySizeRates, loadSizeRules, sizeOf } from "@/lib/game/size";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { DexBook, type DexDrops, type DexEntry, type DexHabitat, type DexRecipe, type DexRecipeParent } from "./DexBook";

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };

/**
 * 図鑑: すべての種族を番号順に並べる。入手した種族は元々の特技・ステータス（Lv50。LP・合成のボーナスなし）・耐性まで、
 * 出会っただけの種族は名前だけ、まだ出会っていない種族は「？？？」
 */
function DexContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [dex, species, elements, statusEffects, skillTypes, ranks, sizeRules, names, recipes, quadRecipes, knownRecipes, knownQuad, areas, speciesDrops, dropRecords] = await Promise.all([
      supabase.from("Player_Dex").select("species_id, owned").eq("owner_id", user.id),
      supabase.from("Monster_Species").select("*").order("id"),
      supabase.from("Elements").select("id, name").order("id"),
      supabase.from("Status_Effects").select("id, name").eq("has_resist", true).order("id"),
      supabase.from("Skill_Types").select("id, name").order("sort_order"),
      supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate, sort_order").order("sort_order").order("code"),
      loadSizeRules(supabase),
      loadPassiveNames(supabase),
      supabase.from("Fusion_Recipes").select("id, parent_a_species_id, parent_b_species_id, child_species_id").order("id"),
      supabase.from("Fusion_Quad_Recipes").select("id, a1_species_id, a2_species_id, b1_species_id, b2_species_id, child_species_id").order("id"),
      supabase.from("Player_Fusion_Recipes").select("recipe_id").eq("owner_id", user.id),
      supabase.from("Player_Fusion_Quad_Recipes").select("recipe_id").eq("owner_id", user.id),
      // 出没エリア（遊べるエリアだけ。チュートリアルは除く）
      supabase
        .from("Areas")
        .select("id, name, kind, encounters:Area_Encounters(species_id, weight, min_level, max_level), bosses:Area_Bosses(species_id, level)")
        .eq("is_active", true)
        .eq("is_tutorial", false)
        .order("sort_order")
        .order("id"),
      // ドロップアイテム（種族ごと）と、その種族から手に入れたことのあるもの
      supabase.from("Species_Drops").select("species_id, item_id, rarity, item:Items(name)").order("sort_order"),
      supabase.from("Player_Drop_Records").select("species_id, item_id").eq("owner_id", user.id),
    ]);
    for (const r of [dex, species, elements, statusEffects, skillTypes, ranks, recipes, quadRecipes, knownRecipes, knownQuad, areas, speciesDrops, dropRecords]) if (r.error) throw new Error(r.error.message);

    // ドロップアイテム: 同じアイテムは 1 つにまとめる。手に入れたことのあるものだけ名前
    const gotDrop = new Set((dropRecords.data ?? []).map((r) => `${r.species_id}:${r.item_id}`));
    const dropsOf = (id: number): DexDrops => {
      const pick = (rarity: "normal" | "rare") => {
        const rows = (speciesDrops.data ?? []).filter((d) => d.species_id === id && (d.rarity === "rare") === (rarity === "rare"));
        const ids = [...new Set(rows.map((d) => d.item_id))];
        return ids.map((itemId) => (gotDrop.has(`${id}:${itemId}`) ? (rows.find((d) => d.item_id === itemId)?.item?.name ?? "アイテム") : null));
      };
      return { normal: pick("normal"), rare: pick("rare") };
    };

    // 種族ごとの出没エリア（通常の戦闘: 出やすさとレベルの範囲 / ボス: レベル）
    const habitats = new Map<number, DexHabitat[]>();
    const addHabitat = (id: number, h: DexHabitat) => habitats.set(id, [...(habitats.get(id) ?? []), h]);
    for (const a of areas.data ?? []) {
      const kind = a.kind === "event" ? "event" : "story";
      const total = a.encounters.reduce((n, e) => n + Number(e.weight), 0);
      const bySpecies = new Map<number, { weight: number; min: number; max: number }>();
      for (const e of a.encounters) {
        const cur = bySpecies.get(e.species_id);
        bySpecies.set(e.species_id, {
          weight: (cur?.weight ?? 0) + Number(e.weight),
          min: Math.min(cur?.min ?? e.min_level, e.min_level),
          max: Math.max(cur?.max ?? e.max_level, e.max_level),
        });
      }
      for (const [id, e] of bySpecies) addHabitat(id, { area: a.name, kind, boss: false, minLevel: e.min, maxLevel: e.max, rate: total > 0 ? e.weight / total : 0 });
      for (const b of a.bosses) addHabitat(b.species_id, { area: a.name, kind, boss: true, minLevel: b.level, maxLevel: b.level, rate: null });
    }

    // 特別な組み合わせ: 合成したことがあれば親の名前、まだなら「？？？」（null）
    const speciesById = new Map((species.data ?? []).map((s) => [s.id, s]));
    const elementNameOf = new Map((elements.data ?? []).map((e) => [e.id, e.name]));
    const known = new Set((knownRecipes.data ?? []).map((r) => r.recipe_id));
    const knownQ = new Set((knownQuad.data ?? []).map((r) => r.recipe_id));
    // 知らない組み合わせでも、親の属性とランクは見せる
    const reveal = (ok: boolean, id: number): DexRecipeParent => {
      const sp = speciesById.get(id);
      return {
        name: ok ? (sp?.name ?? "？？？") : null,
        rank: sp?.rank ?? null,
        element: !sp ? "？" : sp.element_id === null ? "無属性" : (elementNameOf.get(sp.element_id) ?? "？"),
      };
    };
    const recipesOf = (childId: number): DexRecipe[] => [
      ...(recipes.data ?? [])
        .filter((r) => r.child_species_id === childId)
        .map((r): DexRecipe => ({ kind: "pair", parents: [reveal(known.has(r.id), r.parent_a_species_id), reveal(known.has(r.id), r.parent_b_species_id)] })),
      ...(quadRecipes.data ?? [])
        .filter((r) => r.child_species_id === childId)
        .map((r): DexRecipe => {
          const ok = knownQ.has(r.id);
          return {
            kind: "quad",
            parents: [
              [reveal(ok, r.a1_species_id), reveal(ok, r.a2_species_id)],
              [reveal(ok, r.b1_species_id), reveal(ok, r.b2_species_id)],
            ],
          };
        }),
    ];
    const owned = new Set((dex.data ?? []).filter((d) => d.owned).map((d) => d.species_id));
    const seen = new Set((dex.data ?? []).map((d) => d.species_id));
    const ownedIds = [...owned];

    // 入手した種族のぶんだけ、特技と耐性を読む
    const [speciesSkills, matchups, elementOverrides, statusRes, typeRes] = ownedIds.length
      ? await Promise.all([
          supabase
            .from("Species_Skills")
            .select("species_id, slot, skill:Skills(id, name, description, category, mp_cost, slot_cost, element_id, skill_type_id, attack_stat, stat_ref_percent)")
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
    const typeNameOf = new Map((skillTypes.data ?? []).map((t) => [t.id, t.name]));
    const entries: DexEntry[] = (species.data ?? []).map((s): DexEntry => {
      // 出没エリアは、出会ったことのある種族だけ見せる
      if (!owned.has(s.id))
        return seen.has(s.id)
          ? { id: s.id, status: "seen", name: s.name, recipes: recipesOf(s.id), habitats: habitats.get(s.id) ?? [], drops: dropsOf(s.id) }
          : { id: s.id, status: "unknown", name: s.name, recipes: recipesOf(s.id), habitats: [], drops: { normal: [], rare: [] } };
      const elementBase = speciesElementResist(s, matchups.data ?? [], (elementOverrides.data ?? []) as { species_id: number; element_id: number; level: string }[]);
      const level = (list: { level: string }[] | null | undefined, match: (x: never) => boolean) =>
        ((list ?? []).find((x) => match(x as never))?.level ?? "normal") as ResistanceLevelCode;
      return {
        id: s.id,
        status: "owned",
        name: s.name,
        recipes: recipesOf(s.id),
        habitats: habitats.get(s.id) ?? [],
        drops: dropsOf(s.id),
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
            slotCost: r.skill!.slot_cost,
            typeName: r.skill!.skill_type_id == null ? null : (typeNameOf.get(r.skill!.skill_type_id) ?? null),
            statText: skillStatText(r.skill!),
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
    // ランクの絞り込みは、管理画面「ランク」の並び順で
    const rankOrder = (ranks.data ?? []).map((r) => r.code);
    return { entries, names, rankOrder };
  });
  return <Loaded state={state}>{(d) => <DexBook entries={d.entries} names={d.names} rankOrder={d.rankOrder} />}</Loaded>;
}

export default function DexPage() {
  return (
    <GameScreen screen="dex" fill>
      <DexContent />
    </GameScreen>
  );
}
