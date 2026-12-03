import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** ステータスの上下のアイコン（key: atk_down など → Storage のパス。null なら仮のアイコン） */
export type StatusIconMap = Record<string, string | null>;

export const ICON_STATS = ["atk", "def", "int", "spd"] as const;
export type IconStat = (typeof ICON_STATS)[number];

export const iconKey = (stat: string, dir: "up" | "down") => `${stat}_${dir}`;

export async function loadStatusIcons(supabase: SupabaseClient<Database>): Promise<StatusIconMap> {
  const { data, error } = await supabase.from("Status_Icons").select("key, image_path");
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.image_path]));
}

// めったに変わらないので、ページを移動するたびに読み直さないよう覚えておく（管理画面で変えたら消す）
let cache: Promise<StatusIconMap> | null = null;

export function loadStatusIconsCached(supabase: SupabaseClient<Database>): Promise<StatusIconMap> {
  if (!cache) {
    cache = loadStatusIcons(supabase);
    cache.catch(() => (cache = null));
  }
  return cache;
}

export function clearStatusIconCache() {
  cache = null;
}
