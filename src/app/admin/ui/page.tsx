import { AdminOnly } from "@/components/admin/AdminOnly";
import { requireAdmin } from "@/lib/admin";
import { loadAllLayouts } from "@/lib/ui/load";
import { UiEditor } from "./UiEditor";

export default async function UiEditorPage() {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return <AdminOnly />;

  const [layouts, { data: sample }] = await Promise.all([
    loadAllLayouts(supabase),
    // カードの見本に使う画像（図鑑で画像が登録されている種族があれば）
    supabase.from("Monster_Species").select("image_path").not("image_path", "is", null).limit(1).maybeSingle(),
  ]);
  return <UiEditor initialLayouts={layouts} sampleImage={sample?.image_path ?? null} />;
}
