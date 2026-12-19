import { describe, expect, it } from "vitest";
import { formatWeekdays, gameDay, gameWeekday, openToday } from "./weekdays";

describe("曜日クエスト", () => {
  it("日本時間の朝 6 時で日付・曜日が変わる", () => {
    // 2026-12-20 は日曜。UTC 20:59 は日本時間 20 日 5:59（まだ土曜の扱い）、UTC 21:00 は日本時間 6:00（日曜）
    expect(gameWeekday(new Date("2026-12-19T15:30:00Z"))).toBe(6);
    expect(gameWeekday(new Date("2026-12-19T20:59:00Z"))).toBe(6);
    expect(gameDay(new Date("2026-12-19T20:59:00Z"))).toBe("2026-12-19");
    expect(gameWeekday(new Date("2026-12-19T21:00:00Z"))).toBe(0);
    expect(gameDay(new Date("2026-12-19T21:00:00Z"))).toBe("2026-12-20");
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
