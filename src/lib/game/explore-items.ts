import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { check, one, rows } from "./db";
import { statsAt } from "./growth";
import { applySizeRates, loadSizeRules, sizeOf } from "./size";
import { toRankTable, type RankData } from "./ranks";
import { healAmount } from "./items";
import { applyPassiveStats, loadUnitSkills } from "./passives";

/**
 * 探索のポーズ中に使うアイテム（回復・経験値アップ）。supabase は管理者クライアント。
 * userId がログイン中のユーザー本人であることを呼び出し側で確認する。
 */

type Admin = SupabaseClient<Database>;
type PartyState = Record<string, { hp: number; mp: number }>;

export type ExploreMember = {
  monsterId: string;
  name: string;
  slot: number;
  imagePath: string | null;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
};

export type ExploreParty = { members: ExploreMember[]; expMultiplier: number };

async function loadExpedition(supabase: Admin, userId: string, expeditionId: string) {
  const exp = one(
    await supabase
      .from("Expeditions")
      .select("id, owner_id, status, battle_id, party_state, exp_multiplier")
      .eq("id", expeditionId)
      .single(),
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  return exp;
}

/** パーティ（枠 1〜8）の今の HP・MP。探索中の持ち越しがなければ満タン */
async function loadMembers(supabase: Admin, userId: string, state: PartyState): Promise<ExploreMember[]> {
  const party = rows(
    await supabase
      .from("Player_Monsters")
      .select("*, species:Monster_Species(*)")
      .eq("owner_id", userId)
      .not("party_slot", "is", null)
      .order("party_slot"),
  );
  // 最大 HP・MP は、パッシブ特技のステータスの変化も入れる（戦闘と同じ）
  const units = await loadUnitSkills(
    supabase,
    party.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id })),
  );
  const [sizeRules, rankRows] = await Promise.all([
    loadSizeRules(supabase),
    supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate"),
  ]);
  const ranks = toRankTable(rows(rankRows) as RankData[]);
  return party.flatMap((m) => {
    if (!m.species) return [];
    // サイズの倍率 → パッシブ特技（戦闘と同じ順）
    const sized = applySizeRates(statsAt(m.species, m, ranks), sizeOf(m.species), sizeRules);
    const max = applyPassiveStats(sized, units.get(m.id)?.passives ?? []);
    const cur = state[m.id];
    return [
      {
        monsterId: m.id,
        name: m.nickname ?? m.species.name,
        slot: m.party_slot!,
        imagePath: m.species.image_path,
        hp: Math.min(cur?.hp ?? max.hp, max.hp),
        maxHp: max.hp,
        mp: Math.min(cur?.mp ?? max.mp, max.mp),
        maxMp: max.mp,
      },
    ];
  });
}

export async function exploreParty(supabase: Admin, userId: string, expeditionId: string): Promise<ExploreParty> {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  return {
    members: await loadMembers(supabase, userId, (exp.party_state ?? {}) as PartyState),
    expMultiplier: Number(exp.exp_multiplier),
  };
}

/** ポーズ中にアイテムを使う。monsterId は 1 体に使う回復アイテムのときだけ */
export async function applyExploreItem(
  supabase: Admin,
  userId: string,
  expeditionId: string,
  itemId: number,
  monsterId: string | null,
): Promise<ExploreParty & { message: string }> {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中は、戦闘のコマンドからアイテムを使ってください");
  const item = check(
    await supabase
      .from("Items")
      .select("id, name, usable_in_explore, effect_type, effect_value, effect_mode, effect_target")
      .eq("id", itemId)
      .maybeSingle(),
  );
  if (!item || !item.usable_in_explore) throw new Error("このアイテムは探索中には使えません");
  const value = Number(item.effect_value ?? 0);

  if (item.effect_type === "exp_boost") {
    if (Number(exp.exp_multiplier) > 1) throw new Error("経験値アップはすでに効いています");
    check(
      await supabase.rpc("apply_expedition_item", {
        p_owner_id: userId,
        p_expedition_id: expeditionId,
        p_item_id: item.id,
        p_exp_multiplier: value,
      }),
    );
    const party = await exploreParty(supabase, userId, expeditionId);
    return { ...party, message: `${item.name} を使った！ この探索の間、経験値が ${value} 倍になる。` };
  }

  if (item.effect_type !== "heal_hp" && item.effect_type !== "heal_mp") throw new Error("このアイテムは探索中には使えません");
  const key = item.effect_type === "heal_hp" ? "hp" : "mp";
  const state = { ...((exp.party_state ?? {}) as PartyState) };
  const members = await loadMembers(supabase, userId, state);
  // 倒れているモンスター（HP 0）には効かない
  const targets =
    item.effect_target === "all"
      ? members.filter((m) => m.hp > 0)
      : members.filter((m) => m.monsterId === monsterId);
  if (item.effect_target !== "all") {
    const t = targets[0];
    if (!t) throw new Error("使う相手を選んでください");
    if (t.hp <= 0) throw new Error(`${t.name} は倒れているので使えません`);
  }
  if (targets.length === 0) throw new Error("使える相手がいません");

  const lines: string[] = [];
  for (const m of targets) {
    const max = key === "hp" ? m.maxHp : m.maxMp;
    const now = key === "hp" ? m.hp : m.mp;
    const gained = Math.max(0, Math.min(healAmount(max, value, item.effect_mode), max - now));
    state[m.monsterId] = { hp: m.hp, mp: m.mp, [key]: now + gained } as { hp: number; mp: number };
    lines.push(`${m.name} の ${key.toUpperCase()} が ${gained} 回復した。`);
  }
  check(
    await supabase.rpc("apply_expedition_item", {
      p_owner_id: userId,
      p_expedition_id: expeditionId,
      p_item_id: item.id,
      p_party_state: state as never,
    }),
  );
  const party = await exploreParty(supabase, userId, expeditionId);
  return { ...party, message: `${item.name} を使った！ ${lines.join(" ")}` };
}
