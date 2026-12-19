/** 曜日の名前（0 = 日 … 6 = 土。DB の Areas.weekdays と同じ） */
export const WEEKDAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** 日本時間の曜日（0 = 日 … 6 = 土）。曜日クエストは日本時間の 0 時に切り替わる */
export function jstWeekday(now: Date = new Date()): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCDay();
}

/** 曜日クエストか（曜日が決まっているか） */
export function isWeekdayQuest(weekdays: readonly number[] | null | undefined): boolean {
  return !!weekdays && weekdays.length > 0;
}

/** 今日挑戦できるか（曜日の決まりがなければいつでも挑戦できる） */
export function openToday(weekdays: readonly number[] | null | undefined, today: number = jstWeekday()): boolean {
  return !isWeekdayQuest(weekdays) || weekdays!.includes(today);
}

/** 「月・水」のような曜日の表示 */
export function formatWeekdays(weekdays: readonly number[]): string {
  return [...weekdays].sort((a, b) => a - b).map((d) => WEEKDAY_NAMES[d] ?? "?").join("・");
}
