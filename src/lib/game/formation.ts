/**
 * 編成の「マス」の考え方（編成画面・戦闘中の入れ替えで使う）。
 *   ・グループ（バトルメンバー・スタンバイ・戦闘の場）はそれぞれ cells 個のマスを持つ。枠番号 start〜start+cells-1
 *   ・サイズ k のモンスターは、枠番号 slot から k マスを使う（slot〜slot+k-1。グループの外にははみ出さない）
 *   ・モンスターをマスに置くと、そのマスに重なるモンスターは、置いたモンスターが元いた場所へ移る（入りきらなければ外へ。slot = null）
 * DB の party_slot は「左端のマス」。昔の並び（マスが重なっているもの）は normalizeLayout で左から詰め直す
 */
export type CellGroup = { start: number; cells: number };
export type CellMember = {
  id: string;
  size: number;
  /** 左端のマスの枠番号（null ならどのグループにもいない） */
  slot: number | null;
  /** 動かせない（戦闘で行動できないモンスターなど）。重なる置き方もできない */
  locked?: boolean;
};

/** 編成のグループ（バトルメンバー 1〜4・スタンバイ 5〜8） */
export const PARTY_GROUPS: CellGroup[] = [
  { start: 1, cells: 4 },
  { start: 5, cells: 4 },
];

const sizeOf = (m: CellMember) => Math.max(1, m.size);
export const groupOf = (groups: CellGroup[], slot: number | null) =>
  slot === null ? undefined : groups.find((g) => slot >= g.start && slot < g.start + g.cells);

/** そのグループで、ほかのモンスターが使っているマス（0 始まり） */
function usedCells(members: CellMember[], g: CellGroup, except?: string): Set<number> {
  const used = new Set<number>();
  for (const m of members) {
    if (m.id === except || groupOf([g], m.slot) !== g) continue;
    for (let i = 0; i < sizeOf(m); i++) used.add(m.slot! - g.start + i);
  }
  return used;
}

/** size マスがあいている、いちばん左の位置（from から右へ探し、なければ左端から）。なければ null */
function freeStart(used: Set<number>, g: CellGroup, size: number, from = 0): number | null {
  const order = [...Array(g.cells).keys()].filter((i) => i >= from).concat([...Array(g.cells).keys()].filter((i) => i < from));
  for (const i of order) {
    if (i + size > g.cells) continue;
    if ([...Array(size).keys()].every((d) => !used.has(i + d))) return i;
  }
  return null;
}

/**
 * マスの並びを整える: グループごとに枠番号の順に、重ならないよう右へずらして置き直す（入りきらなければ左から詰める）。
 * グループの外の枠番号・入りきらないモンスターは slot = null にする
 */
export function normalizeLayout<T extends CellMember>(members: T[], groups: CellGroup[]): T[] {
  const out = members.map((m) => ({ ...m }));
  for (const g of groups) {
    const list = out.filter((m) => groupOf([g], m.slot) === g).sort((a, b) => a.slot! - b.slot!);
    const used = new Set<number>();
    for (const m of list) {
      const want = Math.min(m.slot! - g.start, g.cells - sizeOf(m));
      const at = freeStart(used, g, sizeOf(m), Math.max(0, want));
      if (at === null) {
        m.slot = null;
        continue;
      }
      m.slot = g.start + at;
      for (let i = 0; i < sizeOf(m); i++) used.add(at + i);
    }
  }
  for (const m of out) if (m.slot !== null && !groupOf(groups, m.slot)) m.slot = null;
  return out;
}

/**
 * モンスター id を枠番号 slot のマスに置く（slot が null ならグループの外へ）。
 * サイズのぶん右にはみ出すときは、はみ出さない位置までずらす。重なったモンスターは、id が元いたグループのあいたマス
 * （元の位置から右へ、なければ左から）へ移し、入らなければ外（null）へ。
 * 返り値: 新しい並び（normalizeLayout 済み）と、外へ出たモンスター。置けなければ error
 */
export function placeMember<T extends CellMember>(
  members: T[],
  groups: CellGroup[],
  id: string,
  slot: number | null,
): { members: T[]; removed: string[] } | { error: string } {
  const list = normalizeLayout(members, groups);
  const me = list.find((m) => m.id === id);
  if (!me) return { error: "モンスターが見つかりません" };
  if (me.locked) return { error: `${"name" in me ? (me as { name: string }).name : "このモンスター"}は動かせません` };
  const from = me.slot;
  const fromGroup = groupOf(groups, from);
  if (slot === null) {
    me.slot = null;
    return { members: list, removed: [] };
  }
  const g = groupOf(groups, slot);
  if (!g) return { error: "その枠には置けません" };
  if (sizeOf(me) > g.cells) return { error: "大きすぎて入りません" };
  const at = Math.min(slot - g.start, g.cells - sizeOf(me));
  const cells = new Set([...Array(sizeOf(me)).keys()].map((d) => at + d));
  // 重なるモンスター（自分以外）
  const hit = list.filter(
    (m) => m.id !== me.id && groupOf([g], m.slot) === g && [...Array(sizeOf(m)).keys()].some((d) => cells.has(m.slot! - g.start + d)),
  );
  const locked = hit.find((m) => m.locked);
  if (locked) return { error: `${"name" in locked ? (locked as { name: string }).name : "動かせないモンスター"}がいるマスには置けません` };
  me.slot = g.start + at;
  for (const m of hit) m.slot = null;
  // 重なったモンスターを、自分が元いたグループのあいたマスへ（元の位置から右へ）。入らなければ外へ
  const removed: string[] = [];
  for (const m of hit.sort((a, b) => sizeOf(b) - sizeOf(a))) {
    if (fromGroup && from !== null) {
      const pos = freeStart(usedCells(list, fromGroup, m.id), fromGroup, sizeOf(m), from - fromGroup.start);
      if (pos !== null) {
        m.slot = fromGroup.start + pos;
        continue;
      }
    }
    removed.push(m.id);
  }
  // 入りきらなかったら、元いたグループを左から詰め直してみる（置いたモンスターはそのまま）
  if (removed.length > 0 && fromGroup) {
    const before = new Map(members.map((m) => [m.id, m.slot]));
    const others = list
      .filter((m) => m.id !== me.id && (removed.includes(m.id) || groupOf([fromGroup], m.slot) === fromGroup))
      .sort((a, b) => (before.get(a.id) ?? 0) - (before.get(b.id) ?? 0));
    const used = groupOf([fromGroup], me.slot) === fromGroup ? usedCells([me], fromGroup) : new Set<number>();
    const placed = new Map<string, number>();
    for (const m of others) {
      const pos = freeStart(used, fromGroup, sizeOf(m));
      if (pos === null) break;
      placed.set(m.id, fromGroup.start + pos);
      for (let i = 0; i < sizeOf(m); i++) used.add(pos + i);
    }
    if (placed.size === others.length) {
      for (const m of others) m.slot = placed.get(m.id)!;
      removed.length = 0;
    }
  }
  return { members: normalizeLayout(list, groups), removed };
}

/** グループのマスの並び（画面に出す用）: 左から、モンスター（size マスぶん）か空きのマス */
export function cellRow<T extends CellMember>(members: T[], g: CellGroup): ({ kind: "member"; member: T } | { kind: "empty"; slot: number })[] {
  const row: ({ kind: "member"; member: T } | { kind: "empty"; slot: number })[] = [];
  for (let i = 0; i < g.cells; ) {
    const m = members.find((x) => x.slot === g.start + i);
    if (m) {
      row.push({ kind: "member", member: m });
      i += sizeOf(m);
    } else {
      row.push({ kind: "empty", slot: g.start + i });
      i++;
    }
  }
  return row;
}
