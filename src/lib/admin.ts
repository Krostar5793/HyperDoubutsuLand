import "server-only";
import { requireUser } from "@/lib/auth";

/** ログイン中のユーザーが管理者かどうか（ゲストは管理者として扱わない） */
export async function requireAdmin() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  return { supabase, user, isAdmin: !!data?.is_admin && !user.is_anonymous };
}
