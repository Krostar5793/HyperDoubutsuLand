"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { enemyExp } from "@/lib/game/battle";
import { statsAt } from "@/lib/game/growth";
import { toRankTable, type RankData } from "@/lib/game/ranks";
import { applySizeRates, loadSizeRules, sizeOf } from "@/lib/game/size";
import { Loaded, useLoad } from "@/lib/session";
import { SpeciesImages } from "./SpeciesImages";

/** 図鑑（管理者のみ）: 種族ごとの画像と、初期の特技 */
export default function SpeciesImagesPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: species }, { data: skills }, { data: speciesSkills }, sizeRules, { data: ranks }, { data: elements }, { data: items }, { data: drops }] = await Promise.all([
      supabase.from("Monster_Species").select("id, name, rank, image_path, size, hp, mp, atk, def, int, spd, exp_multiplier, element_id, description").order("id"),
      supabase.from("Skills").select("id, name, slot_cost, mp_cost").order("id"),
      supabase.from("Species_Skills").select("species_id, slot, skill_id").order("slot"),
      loadSizeRules(supabase),
      supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate, sort_order").order("sort_order"),
      supabase.from("Elements").select("id, name").order("id"),
      supabase.from("Items").select("id, name").order("id"),
      supabase.from("Species_Drops").select("species_id, item_id, chance, min_quantity, max_quantity, rarity").order("sort_order"),
    ]);
    const rankTable = toRankTable((ranks ?? []) as RankData[]);
    const noAlloc = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
    const list = (species ?? []).map((s) => ({
      ...s,
      rank: s.rank,
      // 図鑑の値（Lv50 の目標値）
      baseStats: { hp: s.hp ?? 0, mp: s.mp ?? 0, atk: s.atk ?? 0, def: s.def ?? 0, int: s.int ?? 0, spd: s.spd ?? 0 },
      expMultiplier: Number(s.exp_multiplier),
      // Lv10 の敵として倒したときの経験値（倍率 1 のとき。ランクが空なら出さない）
      expAt10: s.rank ? enemyExp({ level: 10, rank: s.rank, expMultiplier: 1 }, rankTable) : null,
      // Lv50 のステータス（LP・合成のボーナスなし。ランクの成長倍率・サイズの倍率は入れる）
      lv50Stats: applySizeRates(statsAt(s, { level: 50, ...noAlloc }, rankTable), sizeOf(s), sizeRules),
      // 枠の数はサイズの決まり（Size_Rules）から。決まりがなければ 5（DB の skill_slots_for_species と同じ）
      skillSlots: sizeRules.get(sizeOf(s))?.skill_slots ?? 5,
      skillIds: (speciesSkills ?? []).filter((x) => x.species_id === s.id).map((x) => x.skill_id),
      drops: (drops ?? [])
        .filter((d) => d.species_id === s.id)
        .map((d) => ({ item_id: d.item_id, chance: Number(d.chance), min_quantity: d.min_quantity, max_quantity: d.max_quantity, rarity: d.rarity === "rare" ? ("rare" as const) : ("normal" as const) })),
    }));

    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="species" />
          <p className="text-sm opacity-70">
            画像を選ぶ（またはドラッグ＆ドロップする）と、Storage の Images/monsters/ にアップロードして、図鑑の image_path に設定します。
            カードの中のアイコンの位置・大きさは、UIエディタの「カード: …」で調整できます。「特技」ボタンで最初から覚えている特技を、「ドロップ」ボタンで倒したときに落とすアイテムを編集できます。
            サイズを変えると、特技の枠の数とステータスの倍率（「サイズ」タブで設定）も変わります。
            「＋ モンスターを追加」で新しい種族を作れます（ステータスは同じランクの平均から始まります）。名前・ランク・属性・説明文の変更と削除は各カードの「編集」から。
            「目標」の欄が図鑑のステータス（Lv50 でちょうどこの値になる）です。数字を入れると Lv1〜Lv50 の値がその場で変わり、Enter か「ステータスを保存」で保存します。
          </p>
        </header>
        <SpeciesImages species={list} rankCodes={(ranks ?? []).map((r) => r.code)} elements={elements ?? []} rankTable={rankTable} sizeRules={[...sizeRules.values()]} skills={(skills ?? []).map((k) => ({ ...k, name: k.name ?? `#${k.id}` }))} items={(items ?? []).map((it) => ({ id: it.id, name: it.name ?? `#${it.id}` }))} />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
