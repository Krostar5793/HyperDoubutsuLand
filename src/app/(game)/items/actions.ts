import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** フィールドでアイテムを使う（DB 関数が所持数・使えるかを確認する） */
export async function applyFieldItemAction(itemId: number): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("use_field_item", { p_item_id: itemId });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}
