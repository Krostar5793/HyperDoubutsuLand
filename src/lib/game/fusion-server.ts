import { skillStatText } from "./names";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { check, rows } from "./db";
import { statsAt, type Stats } from "./growth";
import type { PassiveRow } from "./passives";
import { toRankTable, type RankData } from "./ranks";
import { applySizeRates, loadSizeRules, sizeOf } from "./size";
import {
  FUSION,
  checkParents,
  checkSkillChoice,
  fusionBonuses,
  fusionCandidates,
  usedRecipeIds,
  type FusionParent,
  type FusionSpecies,
} from "./fusion";

/**
 * 合成のサーバー側の処理。supabase は管理者クライアント。
 * userId がログイン中のユーザー本人であることを呼び出し側で確認する。
 */

type Admin = SupabaseClient<Database>;

const SPECIES_COLUMNS = "id, name, rank, element_id, fusion_selectable, hp, mp, atk, def, int, spd, size";

async function loadParents(supabase: Admin, userId: string, ids: [string, string]) {
  const monsters = rows(
    await supabase
      .from("Player_Monsters")
      .select(`*, species:Monster_Species(${SPECIES_COLUMNS})`)
      .eq("owner_id", userId)
      .in("id", ids),
  );
  const skillRows = rows(
    await supabase.from("Monster_Skills").select("monster_id, slot, skill_id").in("monster_id", ids).order("slot"),
  );
  const speciesSkills = rows(
    await supabase
      .from("Species_Skills")
      .select("species_id, slot, skill_id")
      .in("species_id", monsters.map((m) => m.species_id))
      .order("slot"),
  );
  const toParent = (id: string): FusionParent => {
    const m = monsters.find((x) => x.id === id);
    if (!m || !m.species) throw new Error("モンスターが見つかりません");
    const own = skillRows.filter((r) => r.monster_id === id).map((r) => r.skill_id);
    return {
      ...m,
      species: m.species as FusionSpecies,
      skillIds: own.length ? own : speciesSkills.filter((r) => r.species_id === m.species_id).map((r) => r.skill_id),
    };
  };
  return [toParent(ids[0]), toParent(ids[1])];
}

async function loadRules(supabase: Admin) {
  const [species, recipes, quad, ranks, sizes] = await Promise.all([
    supabase.from("Monster_Species").select(SPECIES_COLUMNS),
    supabase.from("Fusion_Recipes").select("id, parent_a_species_id, parent_b_species_id, child_species_id"),
    supabase.from("Fusion_Quad_Recipes").select("id, a1_species_id, a2_species_id, b1_species_id, b2_species_id, child_species_id"),
    supabase.from("Ranks").select("code, fusion_rankup_level_sum, fusion_item_id, fusion_item_quantity, exp_rate, recruit_rate, growth_rate, item:Items!Ranks_fusion_item_id_fkey(name)"),
    supabase.from("Size_Rules").select("size, skill_slots"),
  ]);
  return { species: rows(species), recipes: rows(recipes), quad: rows(quad), ranks: rows(ranks), sizes: rows(sizes) };
}

const slotsFor = (size: number | null, sizes: { size: number; skill_slots: number }[]) =>
  sizes.find((s) => s.size === size)?.skill_slots ?? 5;

export type FusionPreview = {
  error: string | null;
  candidates: {
    speciesId: number;
    name: string;
    rank: string | null;
    elementId: number | null;
    kind: "normal" | "rankup" | "recipe" | "quad";
    skillSlots: number;
    /** 生まれたときと Lv50 のステータス（合成のボーナス・サイズの倍率込み。パッシブ特技はまだかけていない） */
    stats: { lv1: Stats; lv50: Stats };
    /** 特技を選ばなかったときの特技（図鑑の特技） */
    defaultSkillIds: number[];
    cost: { itemId: number; itemName: string; quantity: number; owned: number } | null;
  }[];
  /** 子が覚えられる特技の候補（両親の特技 fromParents と、候補の子の初期の特技 defaultSkillIds） */
  skills: {
    id: number;
    name: string;
    slotCost: number;
    fromParents: boolean;
    /** 選ぶときに内容が分かるように: 説明・パッシブか・消費 MP（パッシブの効果は skillPassives） */
    description?: string | null;
    /** 攻撃・回復の特技が参照するステータス（「参照: 攻撃」） */
    statText?: string | null;
    /** 特技のタイプの名前（なければ null） */
    typeName?: string | null;
    /** 特技の属性の名前（なければ null） */
    elementName?: string | null;
    passive?: boolean;
    mpCost?: number;
  }[];
  /** 特技ごとのパッシブの効果（選んだ特技を考えたステータスを画面で出すため） */
  skillPassives: Record<number, PassiveRow[]>;
  bonus: { bestStat: string; growthRate: number; statBonus: Record<string, number> };
};

/** 合成の候補・特技・ボーナスを調べる */
export async function previewFusion(supabase: Admin, userId: string, a: string, b: string): Promise<FusionPreview> {
  const [pa, pb] = await loadParents(supabase, userId, [a, b]);
  const rules = await loadRules(supabase);
  const err = checkParents(pa, pb);
  const bonus = fusionBonuses(pa, pb);

  const skillIds = [...new Set([...pa.skillIds, ...pb.skillIds])];

  const owned = rows(await supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", userId));
  const rankTable = toRankTable(rules.ranks as unknown as RankData[]);
  const sizeRules = await loadSizeRules(supabase);
  const noAlloc = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
  const statsOf = (sp: (typeof rules.species)[number], level: number) =>
    applySizeRates(
      statsAt(sp, { level, ...noAlloc, growth_bonus: bonus.growth_bonus, stat_bonus: bonus.stat_bonus }, rankTable),
      sizeOf(sp),
      sizeRules,
    );
  const candidates = err
    ? []
    : fusionCandidates(pa, pb, rules.species, rules.recipes, rules.ranks, rules.quad).map((c) => {
        const s = rules.species.find((x) => x.id === c.speciesId)!;
        const rank = rules.ranks.find((r) => r.code === s.rank);
        return {
          speciesId: s.id,
          name: s.name,
          rank: s.rank,
          elementId: s.element_id,
          kind: c.kind,
          skillSlots: slotsFor(s.size, rules.sizes),
          stats: { lv1: statsOf(s, 1), lv50: statsOf(s, 50) },
          defaultSkillIds: [] as number[],
          cost: rank?.fusion_item_id
            ? {
                itemId: rank.fusion_item_id,
                itemName: rank.item?.name ?? "アイテム",
                quantity: rank.fusion_item_quantity,
                owned: owned.find((o) => o.item_id === rank.fusion_item_id)?.quantity ?? 0,
              }
            : null,
        };
      });

  // 候補の図鑑の特技と、すべての特技のパッシブの効果
  if (candidates.length) {
    const defaults = rows(
      await supabase
        .from("Species_Skills")
        .select("species_id, slot, skill_id")
        .in("species_id", candidates.map((c) => c.speciesId))
        .order("slot"),
    );
    for (const c of candidates) c.defaultSkillIds = defaults.filter((d) => d.species_id === c.speciesId).map((d) => d.skill_id);
  }
  // 覚えられる特技: 両親の特技と、候補の子の初期の特技
  const passiveSkillIds = [...new Set([...skillIds, ...candidates.flatMap((c) => c.defaultSkillIds)])];
  const skills = passiveSkillIds.length
    ? rows(await supabase.from("Skills").select("id, name, slot_cost, description, category, mp_cost, attack_stat, stat_ref_percent, skill_type_id, type:Skill_Types(name), element:Elements(name)").in("id", passiveSkillIds))
    : [];
  const passiveRows = passiveSkillIds.length
    ? rows(await supabase.from("Skill_Passives").select("*").in("skill_id", passiveSkillIds).order("sort_order"))
    : [];
  const skillPassives: Record<number, PassiveRow[]> = {};
  for (const r of passiveRows) (skillPassives[r.skill_id] ??= []).push(r as unknown as PassiveRow);

  return {
    skillPassives,
    error: err ?? (candidates.length === 0 ? "この 2 体の組み合わせで生まれるモンスターがいません" : null),
    candidates,
    skills: passiveSkillIds
      .map((id) => skills.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => !!s)
      .map((s) => ({
        id: s.id,
        name: s.name ?? "特技",
        slotCost: s.slot_cost,
        fromParents: skillIds.includes(s.id),
        description: s.description ?? null,
        statText: skillStatText(s),
        typeName: s.type?.name ?? null,
        elementName: s.element?.name ?? null,
        passive: s.category === "passive",
        mpCost: s.mp_cost,
      })),
    bonus: { bestStat: bonus.bestStat, growthRate: bonus.growth_bonus[bonus.bestStat] ?? 0, statBonus: bonus.stat_bonus as Record<string, number> },
  };
}

/** 合成する。候補・特技・アイテムを検証してから DB 関数を呼ぶ */
export async function performFusion(
  supabase: Admin,
  userId: string,
  a: string,
  b: string,
  childSpeciesId: number,
  skillIds: number[],
): Promise<{ monsterId: string; inStorage: boolean }> {
  const preview = await previewFusion(supabase, userId, a, b);
  if (preview.error) throw new Error(preview.error);
  const child = preview.candidates.find((c) => c.speciesId === childSpeciesId);
  if (!child) throw new Error("そのモンスターは、この 2 体からは生まれません");

  const [pa, pb] = await loadParents(supabase, userId, [a, b]);
  const cost = (id: number) => preview.skills.find((s) => s.id === id)?.slotCost ?? 1;
  const skillErr = checkSkillChoice(skillIds, pa, pb, cost, child.skillSlots, child.defaultSkillIds);
  if (skillErr) throw new Error(skillErr);
  if (child.cost && child.cost.owned < child.cost.quantity) {
    throw new Error(`${child.cost.itemName} が足りません（必要 ${child.cost.quantity}、所持 ${child.cost.owned}）`);
  }

  const bonus = fusionBonuses(pa, pb);
  const result = check(
    await supabase.rpc("fuse_monsters", {
      p_owner_id: userId,
      p_parent_a: a,
      p_parent_b: b,
      p_child_species_id: childSpeciesId,
      p_skill_ids: skillIds,
      p_growth_bonus: bonus.growth_bonus as never,
      p_stat_bonus: bonus.stat_bonus as never,
      p_item_id: child.cost?.itemId as number,
      p_item_quantity: child.cost?.quantity ?? 1,
    }),
  );
  const row = result?.[0];
  if (!row) throw new Error("合成に失敗しました");

  // 特別な組み合わせを使ったら、図鑑に「合成したことのある組み合わせ」として残す
  if (child.kind === "recipe" || child.kind === "quad") {
    const rules = await loadRules(supabase);
    const used = usedRecipeIds(pa, pb, childSpeciesId, rules.recipes, rules.quad);
    if (used.recipeIds.length) {
      check(
        await supabase
          .from("Player_Fusion_Recipes")
          .upsert(used.recipeIds.map((recipe_id) => ({ owner_id: userId, recipe_id })), { ignoreDuplicates: true }),
      );
    }
    if (used.quadIds.length) {
      check(
        await supabase
          .from("Player_Fusion_Quad_Recipes")
          .upsert(used.quadIds.map((recipe_id) => ({ owner_id: userId, recipe_id })), { ignoreDuplicates: true }),
      );
    }
  }
  return { monsterId: row.monster_id, inStorage: row.in_storage };
}

/** 検索合成: 親の 1 体（名前が null なら、まだ合成したことのない組み合わせ） */
export type SearchRecipeParent = { name: string | null; rank: string | null; elementId: number | null };

export type FusionSearch = {
  /**
   * 選べる子の種族。今の仲間で作れるもの（必要な親がそろっている）と、図鑑で出会ったことのあるものだけ。
   * まだ出会っていない種族は、今作れなければ出さない（ネタばれにならないように）
   */
  species: {
    id: number;
    name: string;
    rank: string | null;
    elementId: number | null;
    size: number;
    imagePath: string | null;
    /** 今の仲間でできる親の組み合わせ（Player_Monsters.id の 2 体。最大 SEARCH_PAIR_LIMIT 組） */
    pairs: { a: string; b: string; kind: "normal" | "rankup" | "recipe" | "quad" }[];
    /** 組み合わせの数（pairs は切り詰めることがある） */
    pairTotal: number;
    /** 作り方の目安（今作れないとき用） */
    hints: {
      /** 通常の合成で生まれる（fusion_selectable） */
      normal: boolean;
      recipes: [SearchRecipeParent, SearchRecipeParent][];
      quads: [[SearchRecipeParent, SearchRecipeParent], [SearchRecipeParent, SearchRecipeParent]][];
    };
  }[];
  /** ランクアップに必要なレベル合計（親のランク → 合計。なければランクアップできない） */
  rankupSums: Record<string, number | null>;
};

const SEARCH_PAIR_LIMIT = 100;

/** 検索合成: 子の種族ごとに、今の仲間でできる親の組み合わせと、作り方の目安を調べる */
export async function searchFusion(supabase: Admin, userId: string): Promise<FusionSearch> {
  const [monsters, rules, dex, knownRecipes, knownQuads, extra] = await Promise.all([
    supabase
      .from("Player_Monsters")
      .select(`*, species:Monster_Species(${SPECIES_COLUMNS})`)
      .eq("owner_id", userId),
    loadRules(supabase),
    supabase.from("Player_Dex").select("species_id").eq("owner_id", userId),
    supabase.from("Player_Fusion_Recipes").select("recipe_id").eq("owner_id", userId),
    supabase.from("Player_Fusion_Quad_Recipes").select("recipe_id").eq("owner_id", userId),
    supabase.from("Monster_Species").select("id, image_path"),
  ]);
  const parents: FusionParent[] = rows(monsters)
    // ロックしているモンスターは親の候補にしない
    .filter((m) => m.species && m.level >= FUSION.minParentLevel && !m.locked)
    .map((m) => ({ ...m, species: m.species as FusionSpecies, skillIds: [] }));

  // すべての 2 体の組み合わせで、生まれる子を調べる
  const found = new Map<number, { a: string; b: string; kind: FusionSearch["species"][number]["pairs"][number]["kind"]; sum: number }[]>();
  for (let i = 0; i < parents.length; i++) {
    for (let j = i + 1; j < parents.length; j++) {
      const a = parents[i];
      const b = parents[j];
      for (const c of fusionCandidates(a, b, rules.species, rules.recipes, rules.ranks, rules.quad)) {
        const list = found.get(c.speciesId) ?? [];
        list.push({ a: a.id, b: b.id, kind: c.kind, sum: a.level + b.level });
        found.set(c.speciesId, list);
      }
    }
  }

  const seen = new Set(rows(dex).map((d) => d.species_id));
  const known = new Set(rows(knownRecipes).map((r) => r.recipe_id));
  const knownQ = new Set(rows(knownQuads).map((r) => r.recipe_id));
  const image = new Map(rows(extra).map((s) => [s.id, s.image_path]));
  const byId = new Map(rules.species.map((s) => [s.id, s]));
  const parentOf = (ok: boolean, id: number): SearchRecipeParent => {
    const s = byId.get(id);
    return { name: ok ? (s?.name ?? "？？？") : null, rank: s?.rank ?? null, elementId: s?.element_id ?? null };
  };

  return {
    species: rules.species
      .filter((s) => found.has(s.id) || seen.has(s.id))
      .sort((x, y) => x.id - y.id)
      .map((s) => {
        // レベルの低い組み合わせ（育てた仲間を残しやすい）から
        const pairs = (found.get(s.id) ?? []).sort((x, y) => x.sum - y.sum);
        return {
          id: s.id,
          name: s.name,
          rank: s.rank,
          elementId: s.element_id,
          size: sizeOf(s),
          imagePath: image.get(s.id) ?? null,
          pairs: pairs.slice(0, SEARCH_PAIR_LIMIT).map(({ a, b, kind }) => ({ a, b, kind })),
          pairTotal: pairs.length,
          hints: {
            normal: s.fusion_selectable,
            recipes: rules.recipes
              .filter((r) => r.child_species_id === s.id)
              .map((r) => [parentOf(known.has(r.id), r.parent_a_species_id), parentOf(known.has(r.id), r.parent_b_species_id)]),
            quads: rules.quad
              .filter((r) => r.child_species_id === s.id)
              .map((r) => [
                [parentOf(knownQ.has(r.id), r.a1_species_id), parentOf(knownQ.has(r.id), r.a2_species_id)],
                [parentOf(knownQ.has(r.id), r.b1_species_id), parentOf(knownQ.has(r.id), r.b2_species_id)],
              ]),
          },
        };
      }),
    rankupSums: Object.fromEntries(rules.ranks.map((r) => [r.code, r.fusion_rankup_level_sum])),
  };
}
