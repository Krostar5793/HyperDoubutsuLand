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
