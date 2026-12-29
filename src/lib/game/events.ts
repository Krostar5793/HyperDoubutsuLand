import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** 期間限定イベント（Events）。期間は starts_at <= 今 < ends_at */
export type EventRow = {
  id: number;
  name: string;
  summary: string;
  description: string;
  banner_path: string | null;
  wiki_page_id: number | null;
  /** 予告の開始（この時刻から開始までバナーだけ出す。null なら予告なし） */
  announce_at: string | null;
  starts_at: string;
  ends_at: string;
  sort_order: number;
};

export const EVENT_COLUMNS = "id, name, summary, description, banner_path, wiki_page_id, announce_at, starts_at, ends_at, sort_order";

/** 開催中か（管理者には期間外のイベントも読めるので、画面ではこれで確かめる） */
export const isEventOpen = (e: Pick<EventRow, "starts_at" | "ends_at">, now = Date.now()) =>
  Date.parse(e.starts_at) <= now && now < Date.parse(e.ends_at);

/** 予告中か（予告の開始は過ぎたが、まだ始まっていない） */
export const isEventAnnounced = (e: Pick<EventRow, "announce_at" | "starts_at">, now = Date.now()) =>
  !!e.announce_at && Date.parse(e.announce_at) <= now && now < Date.parse(e.starts_at);

/** バナーを出すイベント: 開催中と予告中（開催中が先 → 並び順 → 早く始まる順） */
export async function loadOpenEvents(supabase: SupabaseClient<Database>): Promise<EventRow[]> {
  const { data, error } = await supabase.from("Events").select(EVENT_COLUMNS).order("sort_order").order("starts_at");
  if (error) throw new Error(error.message);
  const list = (data ?? []) as EventRow[];
  return [...list.filter((e) => isEventOpen(e)), ...list.filter((e) => isEventAnnounced(e))];
}

export const eventPath = (id: number) => `/event?id=${id}`;

const JST = 9 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, "0");

/** 日本時間で「2027/1/1 0:00」 */
export function formatJst(iso: string): string {
  const d = new Date(Date.parse(iso) + JST);
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()} ${d.getUTCHours()}:${pad(d.getUTCMinutes())}`;
}

/** 期間の表示「2027/1/1 0:00 〜 2027/1/8 0:00（日本時間）」 */
export const formatPeriod = (e: Pick<EventRow, "starts_at" | "ends_at">) => `${formatJst(e.starts_at)} 〜 ${formatJst(e.ends_at)}`;

/** 残り時間「あと 3 日 4 時間」「あと 25 分」 */
export function timeLeft(iso: string, now = Date.now()): string {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return "終了しました";
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d > 0) return `あと ${d} 日 ${h} 時間`;
  if (h > 0) return `あと ${h} 時間 ${min % 60} 分`;
  return `あと ${Math.max(1, min)} 分`;
}

/** <input type="datetime-local"> の値（日本時間として扱う）⇔ ISO 文字列 */
export function toJstInput(iso: string): string {
  const d = new Date(Date.parse(iso) + JST);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
export const fromJstInput = (v: string): string => new Date(`${v}:00+09:00`).toISOString();

/** 報酬（特別交換・ミッション） */
export type RewardKind = "item" | "equipment" | "monster" | "perica";
export type Reward = { reward_kind: RewardKind; reward_id: number | null; reward_quantity: number; reward_level: number | null };
export type RewardNames = { items: Record<number, string>; equipments: Record<number, string>; species: Record<number, string> };

export function describeReward(r: Reward, names: RewardNames): string {
  switch (r.reward_kind) {
    case "item":
      return `${names.items[r.reward_id ?? 0] ?? "（消えたアイテム）"} ×${r.reward_quantity}`;
    case "equipment":
      return `${names.equipments[r.reward_id ?? 0] ?? "（消えた装備）"} ×${r.reward_quantity}`;
    case "monster":
      return `${names.species[r.reward_id ?? 0] ?? "（消えたモンスター）"} Lv${r.reward_level ?? 1}${r.reward_quantity > 1 ? ` ×${r.reward_quantity}` : ""}`;
    case "perica":
      return `${r.reward_quantity.toLocaleString()} P`;
  }
}

/** ミッション */
export type MissionMetric = "clear" | "win" | "gain_item" | "exchange" | "raid_damage";
export type AreaScope = "any" | "event" | "area";
export const MISSION_METRICS: Record<MissionMetric, string> = {
  clear: "探索をクリアする（回）",
  win: "戦闘に勝つ（回。ボスを含む）",
  gain_item: "アイテムを手に入れる（個）",
  exchange: "特別交換をする（回）",
  raid_damage: "レイドでダメージを与える（合計）",
};
export const AREA_SCOPES: Record<AreaScope, string> = {
  event: "このイベントのエリア",
  any: "どのエリアでも",
  area: "エリアを指定",
};

/** レイド（共有 HP。Event_Raids） */
export type RaidRow = {
  id: number;
  event_id: number;
  area_id: number;
  name: string;
  hp: number;
  starts_at: string | null;
  damage_total: number;
  defeated_at: string | null;
};
export const RAID_COLUMNS = "id, event_id, area_id, name, hp, starts_at, damage_total, defeated_at";

/** レイドの状態: 始まる前 / 挑戦できる / 倒された */
export type RaidStatus = "before" | "open" | "defeated";
export function raidStatus(r: Pick<RaidRow, "starts_at" | "defeated_at">, now = Date.now()): RaidStatus {
  if (r.defeated_at) return "defeated";
  if (r.starts_at && Date.parse(r.starts_at) > now) return "before";
  return "open";
}
/** 残り HP（0 未満にはしない） */
export const raidHpLeft = (r: Pick<RaidRow, "hp" | "damage_total">) => Math.max(0, r.hp - r.damage_total);
