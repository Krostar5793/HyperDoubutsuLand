import { describe, expect, it } from "vitest";
import { formatWeekdays, jstWeekday, openToday } from "./weekdays";

describe("曜日クエスト", () => {
  it("日本時間の 0 時で曜日が変わる", () => {
    // 2026-12-20 は日曜。UTC 14:59 は日本時間 23:59（土）、UTC 15:00 は日本時間 0:00（日）
    expect(jstWeekday(new Date("2026-12-19T14:59:00Z"))).toBe(6);
    expect(jstWeekday(new Date("2026-12-19T15:00:00Z"))).toBe(0);
  });
  it("曜日が決まっていなければいつでも挑戦できる", () => {
    expect(openToday(null, 3)).toBe(true);
    expect(openToday([], 3)).toBe(true);
    expect(openToday([1, 3], 3)).toBe(true);
    expect(openToday([1, 3], 2)).toBe(false);
  });
  it("曜日の表示", () => {
    expect(formatWeekdays([3, 1])).toBe("月・水");
  });
});
