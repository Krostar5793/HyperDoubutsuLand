/** 曜日の名前（0 = 日 … 6 = 土。DB の Areas.weekdays と同じ） */
export const WEEKDAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** 1 日の区切り: 日本時間の朝 6 時（DB の game_day() と同じ）。日本時間 −6 時間 = UTC +3 時間 */
const DAY_OFFSET_MS = (9 - 6) * 60 * 60 * 1000;

/** ゲームの「今日」の日付（YYYY-MM-DD）。日本時間の朝 6 時に切り替わる */
export function gameDay(now: Date = new Date()): string {
  return new Date(now.getTime() + DAY_OFFSET_MS).toISOString().slice(0, 10);
}

/** ゲームの「今日」の曜日（0 = 日 … 6 = 土）。日本時間の朝 6 時に切り替わる */
export function gameWeekday(now: Date = new Date()): number {
  return new Date(now.getTime() + DAY_OFFSET_MS).getUTCDay();
}

/** 曜日クエストか（曜日が決まっているか） */
export function isWeekdayQuest(weekdays: readonly number[] | null | undefined): boolean {
  return !!weekdays && weekdays.length > 0;
}

/** 今日挑戦できるか（曜日の決まりがなければいつでも挑戦できる） */
export function openToday(weekdays: readonly number[] | null | undefined, today: number = gameWeekday()): boolean {
  return !isWeekdayQuest(weekdays) || weekdays!.includes(today);
}

/** 「月・水」のような曜日の表示 */
export function formatWeekdays(weekdays: readonly number[]): string {
  return [...weekdays].sort((a, b) => a - b).map((d) => WEEKDAY_NAMES[d] ?? "?").join("・");
}
