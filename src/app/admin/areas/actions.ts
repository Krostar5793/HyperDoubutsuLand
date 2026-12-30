import { notifyChanged } from "@/lib/session";
import type { AreaBossLine, AreaBossPattern, RouteEventKind } from "@/lib/game/explore";
import { createClient } from "@/lib/supabase/client";

/** エリアエディタの画面の URL */
export const areaEditPath = (id: number) => `/admin/areas/edit?id=${id}`;

/** 選択イベント（分かれ道）の設定（save_area_routes） */
export type ChoicePayload = {
  settings: { route_choices: number; fishing_miss_rate: number; gathering_miss_rate: number };
  /** loot: その道の釣り・採取の候補 */
  routes: { name: string; description: string; events: { kind: RouteEventKind; weight: number }[]; loot: ChoiceLoot[] }[];
  /** モンスターハウスの敵 */
  encounters: { species_id: number; weight: number; min_level: number; max_level: number }[];
  /** 特別な宝箱の中身（kind = special_chest。エリアごと） */
  loot: ChoiceLoot[];
};

/** 特別な宝箱・釣り・採取の中身の候補 */
export type ChoiceLoot = {
  kind: "special_chest" | "fishing" | "gathering";
  item_id: number | null;
  currency_code: string | null;
  weight: number;
  min_quantity: number;
  max_quantity: number;
  /** 釣りの難しさ（1〜5。3 以上はファイトあり） */
  difficulty?: number;
};

export type AreaPayload = {
  area: {
    name: string;
    description: string;
    clear_currency_code: string;
    clear_amount: number;
    min_enemies: number;
    max_enemies: number;
    is_active: boolean;
    is_tutorial: boolean;
    /** ストーリー探索 / イベント探索 */
    kind: "story" | "event";
    sort_order: number;
    /** ストーリーの章（ストーリー探索だけ。null なら章なし） */
    chapter_id: number | null;
    /** 挑戦できる曜日（イベント探索だけ。0 = 日 … 6 = 土。空ならいつでも） */
    weekdays: number[];
    /** ダメージチャレンジのターン数（イベント探索だけ。null なら普通のボス戦） */
    challenge_turns: number | null;
  };
  squares: { monster_rate: number; item_rate: number; chest_rate: number; choice_rate: number }[];
  encounters: { species_id: number; weight: number; min_level: number; max_level: number }[];
  loot: {
    source: "field" | "chest";
    item_id: number | null;
    currency_code: string | null;
    weight: number;
    min_quantity: number;
    max_quantity: number;
  }[];
  /** skill_ids: ボスの特技（空なら図鑑の特技） */
  bosses: { species_id: number; level: number; skill_ids?: number[] | null; lines?: AreaBossLine[] | null; pattern?: AreaBossPattern | null }[];
  /** 選択イベントの設定（省略すると変えない） */
  choice?: ChoicePayload;
  /** エリアの中で出すシーン（省略すると変えない） */
  scenes?: { timing: "start" | "square" | "boss" | "clear"; position: number | null; scene_id: number; once: boolean }[];
};

/** ダメージチャレンジのランキングを消す（管理者のみ）。消した記録の数を返す */
export async function resetChallengeAction(areaId: number): Promise<{ count?: number; error?: string }> {
  const { data, error } = await createClient().rpc("reset_challenge_scores", { p_area_id: areaId });
  if (error) return { error: error.message };
  return { count: data as number };
}

/** エリアをまとめて保存する（DB 関数が管理者かどうかを確認する）。id が null なら新しく作る */
export async function saveAreaAction(id: number | null, payload: AreaPayload): Promise<{ id?: number; error?: string }> {
  const { data, error } = await createClient().rpc("save_area", {
    p_area_id: id as number,
    p_area: payload.area as never,
    p_squares: payload.squares as never,
    p_encounters: payload.encounters as never,
    p_loot: payload.loot as never,
    p_bosses: payload.bosses as never,
  });
  if (error) return { error: error.message };
  if (payload.choice) {
    const res = await createClient().rpc("save_area_routes", {
      p_area_id: data as number,
      p_settings: payload.choice.settings as never,
      // イベント候補にない釣り・採取の候補は保存しない
      p_routes: payload.choice.routes.map((r) => ({ ...r, loot: r.loot.filter((l) => r.events.some((e) => e.kind === l.kind)) })) as never,
      p_encounters: payload.choice.encounters as never,
      p_loot: payload.choice.loot as never,
    });
    if (res.error) return { error: `選択イベントを保存できませんでした: ${res.error.message}` };
  }
  if (payload.scenes) {
    const res = await createClient().rpc("save_area_scenes", { p_area_id: data as number, p_scenes: payload.scenes as never });
    if (res.error) return { error: `シーンを保存できませんでした: ${res.error.message}` };
  }
  notifyChanged();
  return { id: data as number };
}

/** 新しいエリアを作る。作ったエリアの id を返す */
export async function createAreaAction(): Promise<{ id?: number; error?: string }> {
  const { data, error } = await createClient().rpc("save_area", {
    p_area_id: null as unknown as number,
    p_area: { name: "新しいエリア", is_active: false } as never,
    p_squares: [{ monster_rate: 50, item_rate: 20, chest_rate: 10, choice_rate: 0 }] as never,
    p_encounters: [] as never,
    p_loot: [] as never,
    p_bosses: [] as never,
  });
  if (error) return { error: error.message };
  return { id: data as number };
}

/** エリアを削除する（画面の移動は呼び出し側で） */
export async function deleteAreaAction(id: number): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("delete_area", { p_area_id: id });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

export type ChapterPayload = { id: number | null; title: string; description: string; sort_order: number };

/** ストーリーの章をまとめて保存する（一覧にない章は消え、その章のエリアは「章なし」になる） */
export async function saveChaptersAction(chapters: ChapterPayload[]): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("save_story_chapters", { p_chapters: chapters as never });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}
