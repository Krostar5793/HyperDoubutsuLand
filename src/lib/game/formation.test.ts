import { describe, expect, it } from "vitest";
import { cellRow, normalizeLayout, PARTY_GROUPS, placeMember, type CellMember } from "./formation";

const m = (id: string, size: number, slot: number | null, locked = false): CellMember => ({ id, size, slot, ...(locked ? { locked } : {}) });
const slots = (list: CellMember[]) => Object.fromEntries(list.map((x) => [x.id, x.slot]));
const place = (list: CellMember[], id: string, slot: number | null) => {
  const r = placeMember(list, PARTY_GROUPS, id, slot);
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("編成のマス", () => {
  it("昔の並び（マスが重なっている）は、左から詰め直す", () => {
    // サイズ 2 が枠 1、サイズ 1 が枠 2（重なっている）→ 枠 1・3
    expect(slots(normalizeLayout([m("A", 2, 1), m("B", 1, 2), m("C", 1, 4)], PARTY_GROUPS))).toEqual({ A: 1, B: 3, C: 4 });
  });

  it("控えのサイズ 2 を、サイズ 1 が並んだマスに置くと、重なった 2 体が控えへ出る", () => {
    const list = [m("B", 1, 1), m("C", 1, 2), m("D", 1, 3), m("E", 1, 4), m("A", 2, null)];
    const r = place(list, "A", 2);
    expect(slots(r.members)).toEqual({ B: 1, A: 2, D: null, E: 4, C: null });
    expect(r.removed.sort()).toEqual(["C", "D"]);
  });

  it("右端のマスに置くと、はみ出さないよう左へずらす", () => {
    const r = place([m("B", 1, 1), m("A", 2, null)], "A", 4);
    expect(slots(r.members)).toEqual({ B: 1, A: 3 });
  });

  it("スタンバイのサイズ 2 とバトルのサイズ 1 を入れ替えると、重なったものはスタンバイの元の場所へ移る", () => {
    const list = [m("B", 1, 1), m("C", 1, 2), m("D", 1, 3), m("E", 1, 4), m("A", 2, 5)];
    const r = place(list, "A", 1);
    // A が 1〜2 に入り、B・C がスタンバイの A のいた場所（5・6）へ
    expect(slots(r.members)).toEqual({ A: 1, D: 3, E: 4, B: 5, C: 6 });
    expect(r.removed).toEqual([]);
  });

  it("サイズ 2 の場所にサイズ 1 を置くと、サイズ 2 は元の場所へ（入らなければ外へ）", () => {
    const list = [m("A", 2, 1), m("C", 1, 3), m("D", 1, 4), m("B", 1, 5)];
    const r = place(list, "B", 1);
    // A は B の元の場所（スタンバイ 5〜6）へ
    expect(slots(r.members)).toEqual({ B: 1, C: 3, D: 4, A: 5 });
  });

  it("同じグループの中で動かすと、ほかは左から詰め直す", () => {
    const r = place([m("A", 2, 1), m("B", 1, 3), m("C", 1, 4)], "C", 1);
    expect(slots(r.members)).toEqual({ C: 1, A: 2, B: 4 });
    expect(r.removed).toEqual([]);
  });

  it("バトルの S1 をスタンバイの S4 に重ねると、並びはそのままでバトルとスタンバイが入れ替わる", () => {
    const list = [m("A", 1, 1), m("B", 1, 2), m("C", 1, 3), m("D", 1, 4), m("X", 4, 5)];
    const r = place(list, "A", 5);
    expect(slots(r.members)).toEqual({ X: 1, A: 5, B: 6, C: 7, D: 8 });
    expect(r.removed).toEqual([]);
    // S4 の右端を押しても、並びはそのまま
    expect(slots(place(list, "A", 8).members)).toEqual({ X: 1, A: 5, B: 6, C: 7, D: 8 });
    // S1 と S2 のバトル → S4 と入れ替え
    const r2 = place([m("A", 1, 1), m("B", 2, 2), m("X", 4, 5)], "A", 5);
    expect(slots(r2.members)).toEqual({ X: 1, A: 5, B: 6 });
  });

  it("1 マスあけて並んだ右のモンスターを、2 マス目へ動かせる", () => {
    const r = place([m("A", 1, 1), m("B", 1, 3)], "B", 2);
    expect(slots(r.members)).toEqual({ A: 1, B: 2 });
  });

  it("動かせないモンスターには重ねられない", () => {
    const r = placeMember([m("A", 1, 1, true), m("B", 1, null)], PARTY_GROUPS, "B", 1);
    expect("error" in r).toBe(true);
  });

  it("マスの並び（空きのマスとモンスター）", () => {
    const row = cellRow(normalizeLayout([m("A", 2, 2)], PARTY_GROUPS), PARTY_GROUPS[0]);
    expect(row.map((c) => (c.kind === "member" ? c.member.id : `空${c.slot}`))).toEqual(["空1", "A", "空4"]);
  });
});
