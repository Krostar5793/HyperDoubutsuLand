import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * シーン（テキストと立ち絵の会話）を読み込む。ブラウザからでも管理画面からでも使う。
 *   台詞の {player} はプレイヤーの名前に置き換える
 */

type Client = SupabaseClient<Database>;
export type ScenePosition = "left" | "center" | "right";

/** 画面に出す台詞 1 行 */
export type SceneLine = {
  /** 名前の欄（空ならナレーション） */
  name: string | null;
  /** 立ち絵（Images バケットのパス）。null なら、その位置の立ち絵は今のまま */
  imagePath: string | null;
  /** 立ち絵を出す位置 */
  position: ScenePosition;
  /** 立ち絵を出すキャラクター（同じキャラクターが別の位置に移ったら、前の位置からは消す） */
  characterId: number | null;
  text: string;
};
export type SceneData = { id: number; name: string; lines: SceneLine[] };

/** 決まった場面のきっかけ（管理画面の「表示する場所」） */
export const SCENE_TRIGGERS = [
  { key: "tutorial.intro", label: "チュートリアル: 始まったとき" },
  { key: "tutorial.explore", label: "チュートリアル: 探索の説明" },
  { key: "tutorial.loot", label: "チュートリアル: はじめて落とし物を拾ったとき" },
  { key: "tutorial.starter", label: "チュートリアル: 最初の仲間を選ぶ前" },
  { key: "tutorial.battle", label: "チュートリアル: はじめての戦闘" },
  { key: "tutorial.recruit", label: "チュートリアル: 戦闘に勝ったあと" },
  { key: "tutorial.party", label: "チュートリアル: 探索が終わったとき（編成）" },
  { key: "tutorial.finish", label: "チュートリアル: おわり" },
  { key: "shop.open", label: "ショップを開いたとき" },
  { key: "black_market.open", label: "闇市を開いたとき" },
  { key: "forge.open", label: "鍛冶工房を開いたとき" },
  { key: "fusion.open", label: "合成の画面を開いたとき" },
  { key: "arena.open", label: "闘技場を開いたとき" },
] as const;

/** エリアの中で出すタイミング */
export const AREA_SCENE_TIMINGS = {
  start: "出発したとき",
  square: "マスに着いたとき",
  boss: "ボスの前",
  clear: "クリアしたとき",
} as const;
export type AreaSceneTiming = keyof typeof AREA_SCENE_TIMINGS;

/** シーンをまとめて読み込む（id → シーン） */
export async function loadScenes(supabase: Client, ids: number[]): Promise<Record<number, SceneData>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return {};
  const [{ data: scenes, error: e1 }, { data: lines, error: e2 }] = await Promise.all([
    supabase.from("Scenes").select("id, name").in("id", unique),
    supabase
      .from("Scene_Lines")
      .select("scene_id, sort_order, position, speaker, text, character:Characters(id, name), portrait:Character_Portraits(image_path)")
      .in("scene_id", unique)
      .order("sort_order"),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  return Object.fromEntries(
    (scenes ?? []).map((s) => [
      s.id,
      {
        id: s.id,
        name: s.name,
        lines: (lines ?? [])
          .filter((l) => l.scene_id === s.id)
          .map(
            (l): SceneLine => ({
              name: l.speaker ?? l.character?.name ?? null,
              imagePath: l.portrait?.image_path ?? null,
              position: l.position as ScenePosition,
              characterId: l.character?.id ?? null,
              text: l.text,
            }),
          ),
      },
    ]),
  );
}

/** 見たことのある（once で 2 回目は出さない）シーン */
export async function loadSeenScenes(supabase: Client): Promise<Set<number>> {
  const { data, error } = await supabase.from("Player_Scene_Views").select("scene_id");
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.scene_id));
}

export async function markSceneSeen(supabase: Client, sceneId: number) {
  await supabase.rpc("mark_scene_seen", { p_scene_id: sceneId });
}

/** プレイヤーの名前（台詞の {player}） */
export async function loadPlayerName(supabase: Client, userId: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  return data?.display_name ?? "あなた";
}

/** 決まった場面のシーン（なければ・once で見たことがあれば null） */
export async function loadTriggerScene(
  supabase: Client,
  trigger: string,
): Promise<{ scene: SceneData; once: boolean } | null> {
  const { data, error } = await supabase.from("Scene_Triggers").select("scene_id, once").eq("trigger", trigger).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  if (data.once && (await loadSeenScenes(supabase)).has(data.scene_id)) return null;
  const scene = (await loadScenes(supabase, [data.scene_id]))[data.scene_id];
  return scene ? { scene, once: data.once } : null;
}

/** いくつかのきっかけのシーンをまとめて読み込む（チュートリアル用。once で見たものは除く） */
export async function loadTriggerScenes(supabase: Client, triggers: string[]): Promise<Record<string, SceneData>> {
  const { data, error } = await supabase.from("Scene_Triggers").select("trigger, scene_id, once").in("trigger", triggers);
  if (error) throw new Error(error.message);
  const seen = (data ?? []).some((t) => t.once) ? await loadSeenScenes(supabase) : new Set<number>();
  const rows = (data ?? []).filter((t) => !(t.once && seen.has(t.scene_id)));
  const scenes = await loadScenes(supabase, rows.map((r) => r.scene_id));
  return Object.fromEntries(rows.filter((r) => scenes[r.scene_id]).map((r) => [r.trigger, scenes[r.scene_id]]));
}

export type AreaScene = { timing: AreaSceneTiming; position: number | null; once: boolean; scene: SceneData };

/** エリアの中で出すシーン（once で見たものは除く） */
export async function loadAreaScenes(supabase: Client, areaId: number): Promise<AreaScene[]> {
  const { data, error } = await supabase
    .from("Area_Scenes")
    .select("timing, position, scene_id, once")
    .eq("area_id", areaId)
    .order("sort_order");
  if (error) throw new Error(error.message);
  if (!data?.length) return [];
  const seen = data.some((r) => r.once) ? await loadSeenScenes(supabase) : new Set<number>();
  const rows = data.filter((r) => !(r.once && seen.has(r.scene_id)));
  const scenes = await loadScenes(supabase, rows.map((r) => r.scene_id));
  return rows
    .filter((r) => scenes[r.scene_id])
    .map((r) => ({ timing: r.timing as AreaSceneTiming, position: r.position, once: r.once, scene: scenes[r.scene_id] }));
}

/** 台詞の {player} を置き換える */
export const fillText = (text: string, player: string) => text.replaceAll("{player}", player);
