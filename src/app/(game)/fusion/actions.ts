/** 合成の操作（ブラウザから Edge Function「game」を呼ぶ） */
import type { FusionPreview, FusionSearch } from "@/lib/game/fusion-server";
import { tryGame } from "@/lib/game/api";
import { notifyChanged } from "@/lib/session";

export async function searchFusionAction(): Promise<{ search?: FusionSearch; error?: string }> {
  const res = await tryGame("fusion_search", {});
  return res.error ? { error: res.error } : { search: res.result };
}

export async function previewFusionAction(a: string, b: string): Promise<{ preview?: FusionPreview; error?: string }> {
  const res = await tryGame("fusion_preview", { a, b });
  return res.error ? { error: res.error } : { preview: res.result };
}

export async function fuseAction(
  a: string,
  b: string,
  childSpeciesId: number,
  skillIds: number[],
): Promise<{ monsterId?: string; inStorage?: boolean; error?: string }> {
  const res = await tryGame("fusion_perform", { a, b, childSpeciesId, skillIds });
  if (res.error) return { error: res.error };
  notifyChanged();
  return res.result!;
}
