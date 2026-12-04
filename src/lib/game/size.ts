import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { STATS, type Stats } from "./growth";

/**
 * サイズ: 編成の枠とステータスの倍率。
 *   ・バトルメンバー（枠 1〜4）・スタンバイ（枠 5〜8）は、それぞれサイズの合計が PARTY_SIZE_LIMIT まで（DB でも確かめる）
 *   ・戦闘の場に出られるのも合計 PARTY_SIZE_LIMIT まで
 *   ・Size_Rules のサイズごと・ステータスごとの倍率をかける（登録のないサイズは 1 倍。敵にもかかる）
 */
export const PARTY_SIZE_LIMIT = 4;

export type SizeRule = {
  size: number;
  skill_slots: number;
  hp_rate: number;
  mp_rate: number;
  atk_rate: number;
  def_rate: number;
  int_rate: number;
  spd_rate: number;
};

/** サイズが空の種族は 1 */
export const sizeOf = (species: { size?: number | null }) => Math.max(1, Number(species.size ?? 1));

/** サイズの倍率をかける（切り捨て。HP は 1 未満にならない） */
export function applySizeRates(stats: Stats, size: number, rules: SizeRule[] | Map<number, SizeRule>): Stats {
  const rule = rules instanceof Map ? rules.get(size) : rules.find((r) => r.size === size);
  if (!rule) return stats;
  const result = { ...stats };
  for (const stat of STATS) {
    result[stat] = Math.max(stat === "hp" ? 1 : 0, Math.floor(stats[stat] * Number(rule[`${stat}_rate`] ?? 1)));
  }
  return result;
}

type Client = SupabaseClient<Database>;

export async function loadSizeRules(supabase: Client): Promise<Map<number, SizeRule>> {
  const { data, error } = await supabase.from("Size_Rules").select("*");
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r) => [r.size, { ...r, hp_rate: Number(r.hp_rate), mp_rate: Number(r.mp_rate), atk_rate: Number(r.atk_rate), def_rate: Number(r.def_rate), int_rate: Number(r.int_rate), spd_rate: Number(r.spd_rate) }]));
}

/**
 * 新しく手に入れたモンスターを、バトルメンバーの空いた枠に入れる（サイズの合計が収まるときだけ。入らなければ控えのまま）
 */
export async function placeInBattleIfRoom(supabase: Client, userId: string, monsterId: string) {
  const { data, error } = await supabase
    .from("Player_Monsters")
    .select("id, party_slot, species:Monster_Species(size)")
    .eq("owner_id", userId)
    .not("party_slot", "is", null);
  if (error) throw new Error(error.message);
  const { data: me, error: meError } = await supabase.from("Player_Monsters").select("species:Monster_Species(size)").eq("id", monsterId).single();
  if (meError) throw new Error(meError.message);
  const party = (data ?? []).map((m) => ({ slot: m.party_slot, size: sizeOf(m.species ?? {}) }));
  const used = new Set(party.map((m) => m.slot));
  const free = [1, 2, 3, 4].find((s) => !used.has(s));
  if (!free || groupSize(party, true) + sizeOf(me.species ?? {}) > PARTY_SIZE_LIMIT) return;
  const res = await supabase.from("Player_Monsters").update({ party_slot: free }).eq("id", monsterId);
  if (res.error) throw new Error(res.error.message);
}

/** 編成のグループ（バトル / スタンバイ）のサイズの合計 */
export function groupSize(members: { slot: number | null; size: number }[], battle: boolean): number {
  return members.filter((m) => m.slot !== null && m.slot <= 4 === battle).reduce((sum, m) => sum + m.size, 0);
}
