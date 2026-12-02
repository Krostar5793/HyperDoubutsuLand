import { notFound } from "next/navigation";
import { AdminOnly } from "@/components/admin/AdminOnly";
import { requireAdmin } from "@/lib/admin";
import { AreaEditor } from "./AreaEditor";

/** エリアエディタ（管理者のみ） */
export default async function AreaEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return <AdminOnly />;

  const areaId = Number(id);
  const [{ data: area }, { data: species }, { data: items }, { data: currencies }, { count: playing }] = await Promise.all([
    supabase
      .from("Areas")
      .select(
        "*, squares:Area_Squares(position, monster_rate, item_rate, chest_rate, choice_rate), encounters:Area_Encounters(species_id, weight, min_level, max_level), loot:Area_Loot(source, item_id, currency_code, weight, min_quantity, max_quantity), bosses:Area_Bosses(slot, species_id, level)",
      )
      .eq("id", areaId)
      .maybeSingle(),
    supabase.from("Monster_Species").select("id, name, rank, image_path").order("id"),
    supabase.from("Items").select("id, name").order("id"),
    supabase.from("Currencies").select("code, name, short_name").order("sort_order"),
    supabase.from("Expeditions").select("id", { count: "exact", head: true }).eq("area_id", areaId).eq("status", "exploring"),
  ]);
  if (!area) notFound();

  return (
    <AreaEditor
      areaId={area.id}
      initial={{
        area: {
          name: area.name,
          description: area.description ?? "",
          clear_currency_code: area.clear_currency_code,
          clear_amount: area.clear_amount,
          min_enemies: area.min_enemies,
          max_enemies: area.max_enemies,
          is_active: area.is_active,
          is_tutorial: area.is_tutorial,
          sort_order: area.sort_order,
        },
        squares: [...(area.squares ?? [])]
          .sort((a, b) => a.position - b.position)
          .map((s) => ({
            monster_rate: Number(s.monster_rate),
            item_rate: Number(s.item_rate),
            chest_rate: Number(s.chest_rate),
            choice_rate: Number(s.choice_rate),
          })),
        encounters: (area.encounters ?? []).map((e) => ({ ...e, weight: Number(e.weight) })),
        loot: (area.loot ?? []).map((l) => ({ ...l, source: l.source as "field" | "chest", weight: Number(l.weight) })),
        bosses: [...(area.bosses ?? [])].sort((a, b) => a.slot - b.slot).map((b) => ({ species_id: b.species_id, level: b.level })),
      }}
      species={species ?? []}
      items={items ?? []}
      currencies={currencies ?? []}
      playingCount={playing ?? 0}
    />
  );
}
