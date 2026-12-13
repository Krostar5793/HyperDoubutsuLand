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
  // まだ入らなければ、グループどうしの入れ替えにする: 元いたグループのほかのモンスターを、置いた先のグループの
  // あいたマスへ（左から順に）移していき、入りきらなかったモンスターが元いたグループに入れば、それで決める
  if (removed.length > 0 && fromGroup && fromGroup !== g) {
    const swapped = swapGroups(list, fromGroup, g, me, removed, members);
    if (swapped) return { members: normalizeLayout(swapped, groups), removed: [] };
  }
  return { members: normalizeLayout(list, groups), removed };
}

/** グループどうしの入れ替え（placeMember の続き）。できなければ null */
function swapGroups<T extends CellMember>(list: T[], from: CellGroup, to: CellGroup, me: T, pending: string[], original: T[]): T[] | null {
  const work = list.map((m) => ({ ...m }));
  const byId = (id: string) => work.find((m) => m.id === id)!;
  const before = new Map(original.map((m) => [m.id, m.slot]));
  const others = work
    .filter((m) => m.id !== me.id && !pending.includes(m.id) && groupOf([from], m.slot) === from)
    .sort((a, b) => a.slot! - b.slot!);
  // 入りきらなかったモンスターを、置いた先のグループで並んでいた位置に近いところへ
  const fits = (): boolean => {
    const trial = work.map((m) => ({ ...m }));
    for (const id of [...pending].sort((a, b) => (before.get(a) ?? 0) - (before.get(b) ?? 0))) {
      const m = trial.find((x) => x.id === id)!;
      const rel = Math.max(0, (before.get(id) ?? to.start) - to.start);
      const pos = freeStart(usedCells(trial, from, id), from, sizeOf(m), Math.min(rel, from.cells - 1));
      if (pos === null) return false;
      m.slot = from.start + pos;
    }
    for (const m of trial) byId(m.id).slot = m.slot;
    return true;
  };
  for (const o of others) {
    if (o.locked) return null;
    const pos = freeStart(usedCells(work, to, o.id), to, sizeOf(o), 0);
    if (pos === null) return null;
    o.slot = to.start + pos;
    if (fits()) return keepOrder(work, from, to, [me.id, ...others.slice(0, others.indexOf(o) + 1).map((x) => x.id)], before);
  }
  return null;
}

/** グループどうしで入れ替えたとき、移ったモンスターをできるだけ元の並び（元のグループでの位置）のまま置き直す */
function keepOrder<T extends CellMember>(work: T[], from: CellGroup, to: CellGroup, moved: string[], before: Map<string, number | null>): T[] {
  const trial = work.map((m) => ({ ...m }));
  for (const m of trial) if (moved.includes(m.id)) m.slot = null;
  for (const id of [...moved].sort((a, b) => (before.get(a) ?? 0) - (before.get(b) ?? 0))) {
    const m = trial.find((x) => x.id === id)!;
    const rel = (before.get(id) ?? from.start) - from.start;
    const used = usedCells(trial, to, id);
    if (rel + sizeOf(m) > to.cells || [...Array(sizeOf(m)).keys()].some((d) => used.has(rel + d))) return work;
    m.slot = to.start + rel;
  }
  return trial;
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
