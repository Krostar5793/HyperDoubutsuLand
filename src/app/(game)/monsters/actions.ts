/**
 * 編成・育成の操作（ブラウザから DB 関数を呼ぶ。本人のモンスターかどうかは DB 関数が確認する）
 */
import type { Stat } from "@/lib/game/growth";
import { currentUserId, notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { BoardMonster } from "./MonsterBoard";
import { sizeOf } from "@/lib/game/size";

export type ActionResult = { error?: string };

/** モンスター詳細の画面の URL */
export const monsterPath = (id: string) => `/monsters/detail?id=${encodeURIComponent(id)}`;

const done = (error: { message: string } | null): ActionResult => {
  if (error) return { error: error.message };
  notifyChanged();
  return {};
};

/** 編成の並び（左端のマス）をまとめて保存する。ここにいないパーティのモンスターは控えへ */
export type LayoutSlot = { monster_id: string; slot: number };
export async function setPartyLayoutAction(slots: LayoutSlot[]): Promise<ActionResult> {
  const { error } = await createClient().rpc("set_party_layout", { p_slots: slots });
  return done(error);
}

export async function withdrawAction(monsterId: string): Promise<ActionResult> {
  const { error } = await createClient().rpc("withdraw_from_storage", { p_monster_id: monsterId });
  return done(error);
}

/** リリースする（画面の移動は呼び出し側で） */
export async function releaseMonsterAction(monsterId: string): Promise<ActionResult> {
  const { error } = await createClient().rpc("release_monster", { p_monster_id: monsterId });
  return done(error);
}

export async function allocateLimitPointAction(monsterId: string, stat: Stat): Promise<ActionResult> {
  const { error } = await createClient().rpc("allocate_limit_point", { p_monster_id: monsterId, p_stat: stat });
  return done(error);
}

/** 編成画面に出すモンスターの一覧 */
export async function loadBoardAction(): Promise<{ monsters: BoardMonster[]; boxCapacity: number }> {
  const supabase = createClient();
  const userId = await currentUserId();
  const [{ data: monsters, error }, { data: profile }] = await Promise.all([
    supabase
      .from("Player_Monsters")
      .select("id, nickname, level, party_slot, in_storage, in_daycare, locked, species_id, species:Monster_Species(name, rank, image_path, size)")
      .eq("owner_id", userId)
      .order("obtained_at"),
    supabase.from("profiles").select("box_capacity").eq("id", userId).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  return {
    monsters: (monsters ?? []).map((m) => ({
      id: m.id,
      name: m.nickname ?? m.species?.name ?? "？",
      speciesName: m.species?.name ?? "？",
      rank: m.species?.rank ?? null,
      imagePath: m.species?.image_path ?? null,
      level: m.level,
      slot: m.party_slot,
      inStorage: m.in_storage,
      inDaycare: m.in_daycare,
      size: sizeOf(m.species ?? {}),
    speciesId: m.species_id,
      locked: m.locked,
    })),
    boxCapacity: profile?.box_capacity ?? 0,
  };
}

/** 編成のプリセット（今の編成に名前を付けて保存し、あとで呼び出す） */
export type PartyPreset = { id: number; name: string; slots: LayoutSlot[] };
export const PARTY_PRESET_LIMIT = 10;

export async function listPartyPresets(): Promise<PartyPreset[]> {
  const { data, error } = await createClient().from("Party_Presets").select("id, name, slots").order("sort_order").order("id");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({ id: p.id, name: p.name, slots: (Array.isArray(p.slots) ? p.slots : []) as LayoutSlot[] }));
}

/** 今の編成を保存する（id が null なら新しく作る、あれば上書き） */
export async function savePartyPresetAction(id: number | null, name: string): Promise<ActionResult> {
  const { error } = await createClient().rpc("save_party_preset", { p_id: id as number, p_name: name });
  return error ? { error: error.message } : {};
}

/** 呼び出す（編成をその並びにする）。skipped: 編成できなかったモンスターの数 */
export async function loadPartyPresetAction(id: number): Promise<ActionResult & { skipped?: number }> {
  const { data, error } = await createClient().rpc("load_party_preset", { p_id: id });
  if (error) return { error: error.message };
  notifyChanged();
  return { skipped: data as number };
}

export async function renamePartyPresetAction(id: number, name: string): Promise<ActionResult> {
  const { error } = await createClient().rpc("rename_party_preset", { p_id: id, p_name: name });
  return error ? { error: error.message } : {};
}

export async function deletePartyPresetAction(id: number): Promise<ActionResult> {
  const { error } = await createClient().rpc("delete_party_preset", { p_id: id });
  return error ? { error: error.message } : {};
}
