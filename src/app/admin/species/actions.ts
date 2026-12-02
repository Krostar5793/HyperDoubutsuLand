"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** 図鑑の画像を設定する（管理者のみ）。path が null なら画像を外す */
export async function setSpeciesImageAction(speciesId: number, path: string | null): Promise<{ error?: string }> {
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!profile?.is_admin) return { error: "管理者だけが設定できます" };
  if (path !== null && !path.startsWith("monsters/")) return { error: "画像のパスが不正です" };

  const { error } = await createAdminClient().from("Monster_Species").update({ image_path: path }).eq("id", speciesId);
  revalidatePath("/", "layout");
  return error ? { error: error.message } : {};
}
