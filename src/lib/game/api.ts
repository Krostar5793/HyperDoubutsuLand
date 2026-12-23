import type { ArenaListEntry, ArenaPartyMember } from "@/lib/game/arena-server";
import type { TurnResult } from "@/lib/game/battle-server";
import type { AdvanceResult, FishHookResult, SkipResult } from "@/lib/game/expedition";
import type { ExploreParty } from "@/lib/game/explore-items";
import type { FusionPreview, FusionSearch } from "@/lib/game/fusion-server";
import type { GameAction, GameActions } from "@/edge/handlers";
import { createClient } from "@/lib/supabase/client";

/**
 * ゲームの処理（探索・戦闘・合成など）を、Supabase の Edge Function「game」に頼む。
 * 中身は src/edge/handlers.ts。
 */

type Results = {
  start_expedition: { expeditionId: string; resumed: boolean };
  skip_expedition: { expeditionId: string; result: SkipResult };
  advance: AdvanceResult;
  choose_route: AdvanceResult;
  fish_hook: FishHookResult;
  fish_fight: AdvanceResult;
  retreat: Record<string, never>;
  battle_turn: TurnResult;
  flee: TurnResult;
  explore_party: ExploreParty;
  explore_use_item: ExploreParty & { message: string };
  fusion_preview: FusionPreview;
  fusion_search: FusionSearch;
  fusion_perform: { monsterId: string; inStorage: boolean };
  tutorial_start: { expeditionId: string | null };
  tutorial_skip: Record<string, never>;
  choose_starter: { monsterId: string | undefined };
  arena_current: { match: { id: string; status: string; code: string } | null };
  arena_create: { matchId: string; code: string };
  arena_cancel: Record<string, never>;
  arena_join: { matchId: string };
  arena_command: Record<string, never>;
  arena_tick: Record<string, never>;
  arena_surrender: Record<string, never>;
  arena_list: { entries: ArenaListEntry[] };
  arena_party_detail: { partyName: string; ownerName: string; listedAt: string | null; members: ArenaPartyMember[] };
  arena_challenge: { matchId: string };
  arena_save_party: { partyId: number };
  arena_publish: Record<string, never>;
  dev_grant_monster: Record<string, never>;
  dev_grant_perica: Record<string, never>;
  dev_grant_items: Record<string, never>;
};

/** 失敗したら例外を投げる */
export async function callGame<A extends GameAction>(action: A, args: GameActions[A]): Promise<Results[A]> {
  const { data, error } = await createClient().functions.invoke("game", { body: { action, args } });
  if (error) {
    // 401 などのときは、本文の { error } を読む
    let message = error.message;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) message = body.error;
    } catch {
      // 本文が読めなければ、そのままのメッセージ
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data?.result as Results[A];
}

/** 失敗しても例外を投げず、{ error } で返す（画面のボタンから呼ぶとき用） */
export async function tryGame<A extends GameAction>(
  action: A,
  args: GameActions[A],
): Promise<{ result?: Results[A]; error?: string }> {
  try {
    return { result: await callGame(action, args) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
