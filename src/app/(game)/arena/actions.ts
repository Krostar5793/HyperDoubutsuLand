import { sizeOf } from "@/lib/game/size";
import { currentUserId, notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { BoardMonster } from "../monsters/MonsterBoard";

/** 対戦用パーティの編成画面に出すモンスターの一覧（slot は対戦用パーティの枠） */
export async function loadArenaBoard(): Promise<BoardMonster[]> {
  const supabase = createClient();
  const userId = await currentUserId();
  const [{ data: monsters, error }, { data: party, error: partyError }] = await Promise.all([
    supabase
      .from("Player_Monsters")
      .select("id, nickname, level, in_storage, in_daycare, species_id, species:Monster_Species(name, rank, image_path, size)")
      .eq("owner_id", userId)
      .order("obtained_at"),
    supabase.from("Arena_Party").select("slot, monster_id").eq("owner_id", userId),
  ]);
  if (error) throw new Error(error.message);
  if (partyError) throw new Error(partyError.message);
  const slotOf = new Map((party ?? []).map((p) => [p.monster_id, p.slot]));
  return (monsters ?? []).map((m) => ({
    id: m.id,
    name: m.nickname ?? m.species?.name ?? "？",
    speciesName: m.species?.name ?? "？",
    rank: m.species?.rank ?? null,
    imagePath: m.species?.image_path ?? null,
    level: m.level,
    slot: slotOf.get(m.id) ?? null,
    inStorage: m.in_storage,
    inDaycare: m.in_daycare,
    size: sizeOf(m.species ?? {}),
    speciesId: m.species_id,
  }));
}

/** 対戦用パーティの並び（左端のマス）をまとめて保存する */
export async function setArenaLayoutAction(slots: { monster_id: string; slot: number }[]): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("set_arena_layout", { p_slots: slots });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 保存したパーティ（slots は保存したときの並び。公開中なら listedAt にいつの状態か） */
export type SavedParty = { id: number; name: string; slots: { slot: number; monster_id: string }[]; listed: boolean; listedAt: string | null };

export async function loadSavedParties(supabase: ReturnType<typeof createClient>, userId: string): Promise<SavedParty[]> {
  const { data, error } = await supabase
    .from("Arena_Saved_Parties")
    .select("id, name, slots, listed, listed_at")
    .eq("owner_id", userId)
    .order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    slots: p.slots as SavedParty["slots"],
    listed: p.listed,
    listedAt: p.listed_at,
  }));
}
