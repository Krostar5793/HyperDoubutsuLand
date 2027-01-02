/**
 * 敵のドロップアイテム（種族ごと。Species_Drops）。
 * 探索の戦闘に勝つと、倒した敵 1 体ごと・候補ごとに確率（%）で判定し、当たれば個数の範囲からランダムに決める
 */
/** rarity: 通常ドロップ（normal）・レアドロップ（rare）。図鑑で分けて見せ、戦闘の結果でレアは目立たせる */
export type SpeciesDrop = { species_id: number; item_id: number; chance: number; min_quantity: number; max_quantity: number; rarity?: "normal" | "rare" | string };

/** 落としたアイテム（同じアイテムはまとめる）。from は落とした敵の名前（出た順） */
export type DropGain = {
  item_id: number;
  quantity: number;
  from: string[];
  /** 落とした敵の種族（図鑑の「手に入れたことのあるもの」の記録に使う） */
  speciesIds: number[];
  /** レアドロップとして落としたものがあるか */
  rare: boolean;
};

export function rollDrops(
  enemies: { speciesId: number; name: string }[],
  drops: SpeciesDrop[],
  random: () => number = Math.random,
  /** ドロップ率アップの倍率（確率にかける。100 % まで） */
  rate = 1,
): DropGain[] {
  const out = new Map<number, DropGain>();
  for (const e of enemies) {
    for (const d of drops) {
      if (d.species_id !== e.speciesId) continue;
      if (random() * 100 >= Math.min(100, Number(d.chance) * Math.max(0, rate))) continue;
      const min = Math.max(1, d.min_quantity);
      const max = Math.max(min, d.max_quantity);
      const quantity = min + Math.floor(random() * (max - min + 1));
      const g = out.get(d.item_id) ?? { item_id: d.item_id, quantity: 0, from: [], speciesIds: [], rare: false };
      g.quantity += quantity;
      if (!g.from.includes(e.name)) g.from.push(e.name);
      if (!g.speciesIds.includes(e.speciesId)) g.speciesIds.push(e.speciesId);
      if (d.rarity === "rare") g.rare = true;
      out.set(d.item_id, g);
    }
  }
  return [...out.values()];
}
