/**
 * 探索・戦闘の操作（ブラウザから Edge Function「game」を呼ぶ）
 */
import type { BattleState, Command } from "@/lib/game/battle";
import type { TurnResult } from "@/lib/game/battle-server";
import type { AdvanceResult, FishHookResult } from "@/lib/game/expedition";
import type { FightInput } from "@/lib/game/fishing";
import { tryGame } from "@/lib/game/api";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 探索の画面の URL */
export const expeditionPath = (id: string | string[]) =>
  `/explore/run?id=${(Array.isArray(id) ? id : [id]).map(encodeURIComponent).join(",")}`;

/** 探索を始める。成功したら探索の ID を返す（画面の移動は呼び出し側で） */
export async function startExpeditionAction(areaId: number): Promise<{ expeditionId?: string; error?: string }> {
  const res = await tryGame("start_expedition", { areaId });
  return res.error ? { error: res.error } : { expeditionId: res.result!.expeditionId };
}

/** 探索スキップ（クリア済みのエリアをチケット 1 枚で一気に終わらせる）。成功したら探索の ID を返す */
export async function skipExpeditionAction(areaId: number): Promise<{ expeditionId?: string; error?: string }> {
  const res = await tryGame("skip_expedition", { areaId });
  notifyChanged();
  return res.error ? { error: res.error } : { expeditionId: res.result!.expeditionId };
}

export async function advanceAction(expeditionId: string): Promise<{ result?: AdvanceResult; error?: string }> {
  const res = await tryGame("advance", { expeditionId });
  if (res.result?.finish) notifyChanged();
  return res;
}

/** 選択イベントで道を選ぶ（選んだ道のイベントが起きる） */
export async function chooseRouteAction(expeditionId: string, routeId: number): Promise<{ result?: AdvanceResult; error?: string }> {
  return tryGame("choose_route", { expeditionId, routeId });
}

export async function fishHookAction(expeditionId: string, reactionMs: number): Promise<{ result?: FishHookResult; error?: string }> {
  return tryGame("fish_hook", { expeditionId, reactionMs });
}

export async function fishFightAction(expeditionId: string, inputs: FightInput[]): Promise<{ result?: AdvanceResult; error?: string }> {
  return tryGame("fish_fight", { expeditionId, inputs });
}

export async function retreatAction(expeditionId: string): Promise<{ error?: string }> {
  const res = await tryGame("retreat", { expeditionId });
  if (!res.error) notifyChanged();
  return { error: res.error };
}

export async function battleTurnAction(battleId: string, commands: Command[]): Promise<{ result?: TurnResult; error?: string }> {
  const res = await tryGame("battle_turn", { battleId, commands });
  if (res.result?.finished) notifyChanged();
  return res;
}

/** 戦闘から逃げる（探索をあきらめる。拾ったアイテム・通貨は失う） */
export async function fleeAction(battleId: string): Promise<{ result?: TurnResult; error?: string }> {
  const res = await tryGame("flee", { battleId });
  if (res.result) notifyChanged();
  return res;
}

/** 探索中の戦闘の状態を読み込む（画面の再読み込みや、探索の途中から戻ったとき） */
export async function loadBattleAction(battleId: string): Promise<{ state?: BattleState; error?: string }> {
  const { data, error } = await createClient().from("Battles").select("state").eq("id", battleId).maybeSingle();
  if (error || !data) return { error: error?.message ?? "戦闘が見つかりません" };
  return { state: data.state as unknown as BattleState };
}
