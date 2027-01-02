import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 図鑑の画像を設定する（DB 関数が管理者かどうかを確認する）。path が null なら画像を外す */
export async function setSpeciesImageAction(speciesId: number, path: string | null): Promise<{ error?: string }> {
  if (path !== null && !path.startsWith("monsters/")) return { error: "画像のパスが不正です" };
  const { error } = await createClient().rpc("set_species_image", { p_species_id: speciesId, p_path: path as string });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 種族のサイズを変える（DB 関数が管理者かどうかを確認する）。編成からはみ出して控えへ移したモンスターの数を返す */
export async function setSpeciesSizeAction(speciesId: number, size: number): Promise<{ error?: string; moved?: number }> {
  const { data, error } = await createClient().rpc("set_species_size", { p_species_id: speciesId, p_size: size });
  if (error) return { error: error.message };
  notifyChanged();
  return { moved: data ?? 0 };
}

/** 種族の「倒したときの経験値の倍率」を変える（DB 関数が管理者かどうかを確認する） */
export async function setSpeciesExpMultiplierAction(speciesId: number, multiplier: number): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("set_species_exp_multiplier", { p_species_id: speciesId, p_multiplier: multiplier });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 種族のステータス（初期値）を変える（DB 関数が管理者かどうかを確認する） */
export async function setSpeciesStatsAction(speciesId: number, stats: Record<string, number>): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("set_species_stats", { p_species_id: speciesId, p_stats: stats as never });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 図鑑にモンスター（種族）を追加する。ステータスの初期値は同じランクの平均。新しい種族の id を返す */
export async function createSpeciesAction(name: string, rank: string | null, size: number): Promise<{ error?: string; id?: number }> {
  const { data, error } = await createClient().rpc("create_species", { p_name: name, p_rank: rank as string, p_size: size });
  if (error) return { error: error.message };
  notifyChanged();
  return { id: Number(data) };
}

/** 名前・ランク・属性・説明文を変える */
export async function updateSpeciesProfileAction(
  speciesId: number,
  p: { name: string; rank: string | null; elementId: number | null; description: string },
): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("update_species_profile", {
    p_species_id: speciesId,
    p_name: p.name,
    p_rank: p.rank as string,
    p_element_id: p.elementId as number,
    p_description: p.description,
  });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 削除する（プレイヤーが持っていれば消せない） */
export async function deleteSpeciesAction(speciesId: number): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("delete_species", { p_species_id: speciesId });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

export type DropRow = { item_id: number; chance: number; min_quantity: number; max_quantity: number; rarity: "normal" | "rare" };

/** 種族のドロップアイテムをまとめて置き換える（DB 関数が管理者かどうかを確認する） */
export async function setSpeciesDropsAction(speciesId: number, drops: DropRow[]): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("set_species_drops", { p_species_id: speciesId, p_drops: drops as never });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}
