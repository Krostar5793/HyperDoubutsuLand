"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { SpeciesImages } from "./SpeciesImages";

/** 図鑑（管理者のみ）: 種族ごとの画像と、初期の特技 */
export default function SpeciesImagesPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: species }, { data: skills }, { data: speciesSkills }, { data: sizeRules }] = await Promise.all([
      supabase.from("Monster_Species").select("id, name, rank, image_path, size").order("id"),
      supabase.from("Skills").select("id, name, slot_cost, mp_cost").order("id"),
      supabase.from("Species_Skills").select("species_id, slot, skill_id").order("slot"),
      supabase.from("Size_Rules").select("size, skill_slots"),
    ]);
    const slotsBySize = new Map((sizeRules ?? []).map((r) => [r.size, r.skill_slots]));
    const list = (species ?? []).map((s) => ({
      ...s,
      // 枠の数はサイズの決まり（Size_Rules）から。決まりがなければ 5（DB の skill_slots_for_species と同じ）
      skillSlots: (s.size !== null && slotsBySize.get(s.size)) || 5,
      skillIds: (speciesSkills ?? []).filter((x) => x.species_id === s.id).map((x) => x.skill_id),
    }));

    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="species" />
          <p className="text-sm opacity-70">
            画像を選ぶ（またはドラッグ＆ドロップする）と、Storage の Images/monsters/ にアップロードして、図鑑の image_path に設定します。
            カードの中のアイコンの位置・大きさは、UIエディタの「カード: …」で調整できます。「特技」ボタンで最初から覚えている特技を編集できます。
            サイズを変えると、特技の枠の数とステータスの倍率（「サイズ」タブで設定）も変わります。
          </p>
        </header>
        <SpeciesImages species={list} skills={(skills ?? []).map((k) => ({ ...k, name: k.name ?? `#${k.id}` }))} />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
