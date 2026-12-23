import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Command } from "@/lib/game/battle";
import { fleeFromBattle, submitBattleTurn } from "@/lib/game/battle-server";
import { advanceExpedition, chooseRoute, fightFish, hookFish, retreatExpedition, skipExpedition, startExpedition } from "@/lib/game/expedition";
import type { FightInput } from "@/lib/game/fishing";
import { exploreParty, applyExploreItem } from "@/lib/game/explore-items";
import { performFusion, previewFusion, searchFusion } from "@/lib/game/fusion-server";
import { chooseStarter, completeTutorialIfEnded, skipTutorial, startTutorial } from "@/lib/game/tutorial";
import { check, one, rows } from "@/lib/game/db";
import { placeInBattleIfRoom } from "@/lib/game/size";
import {
  arenaCancel,
  arenaChallenge,
  arenaCommand,
  arenaCreate,
  arenaCurrent,
  arenaJoin,
  arenaList,
  arenaPartyDetail,
  arenaPublish,
  arenaSaveParty,
  arenaSurrender,
  arenaTick,
} from "@/lib/game/arena-server";

/**
 * Edge Function「game」の中身。ブラウザから { action, args } を受け取り、ゲームの処理を行う。
 *   admin : 管理者クライアント（service role。RLS を通らない）
 *   userId: 認証済みのユーザー ID（呼び出し元で JWT を確認してから渡す）
 * 戻り値はそのまま JSON でブラウザに返す。失敗したら例外を投げる（呼び出し元で { error } にする）
 */

type Admin = SupabaseClient<Database>;

export type GameActions = {
  start_expedition: { areaId: number };
  skip_expedition: { areaId: number };
  advance: { expeditionId: string };
  choose_route: { expeditionId: string; routeId: number };
  fish_hook: { expeditionId: string; reactionMs: number };
  fish_fight: { expeditionId: string; inputs: FightInput[] };
  retreat: { expeditionId: string };
  battle_turn: { battleId: string; commands: Command[] };
  flee: { battleId: string };
  explore_party: { expeditionId: string };
  explore_use_item: { expeditionId: string; itemId: number; monsterId?: string | null };
  fusion_preview: { a: string; b: string };
  fusion_search: Record<string, never>;
  fusion_perform: { a: string; b: string; childSpeciesId: number; skillIds: number[] };
  tutorial_start: Record<string, never>;
  tutorial_skip: Record<string, never>;
  choose_starter: { speciesId: number };
  arena_current: Record<string, never>;
  arena_create: Record<string, never>;
  arena_cancel: { matchId: string };
  arena_join: { code: string };
  arena_command: { matchId: string; turn: number; commands: Command[] };
  arena_tick: { matchId: string };
  arena_surrender: { matchId: string };
  arena_list: Record<string, never>;
  arena_party_detail: { partyId: number };
  arena_challenge: { partyId: number };
  arena_save_party: { partyId: number | null; name: string };
  arena_publish: { partyId: number; listed: boolean };
  dev_grant_monster: Record<string, never>;
  dev_grant_perica: Record<string, never>;
  dev_grant_items: Record<string, never>;
};
export type GameAction = keyof GameActions;

export type HandlerOptions = {
  /** 開発用の操作（モンスター・お金・アイテムを受け取る）を許すか */
  allowDev?: boolean;
};

const str = (v: unknown, name: string) => {
  if (typeof v !== "string" || !v) throw new Error(`${name} が不正です`);
  return v;
};
const int = (v: unknown, name: string) => {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${name} が不正です`);
  return v;
};

export async function handleGameAction(
  admin: Admin,
  userId: string,
  action: string,
  args: Record<string, unknown>,
  options: HandlerOptions = {},
): Promise<unknown> {
  switch (action as GameAction) {
    case "skip_expedition":
      return skipExpedition(admin, userId, int(args.areaId, "areaId"));
    case "start_expedition": {
      // バトルメンバー（枠 1〜4）が 1 体もいなければ出発できない
      const { count, error } = await admin
        .from("Player_Monsters")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", userId)
        .gte("party_slot", 1)
        .lte("party_slot", 4);
      if (error) throw new Error(error.message);
      if (!count) throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
      return startExpedition(admin, userId, int(args.areaId, "areaId"));
    }
    case "advance": {
      const expeditionId = str(args.expeditionId, "expeditionId");
      const result = await advanceExpedition(admin, userId, expeditionId);
      if (result.finish) await completeTutorialIfEnded(admin, userId, expeditionId);
      return result;
    }
    case "choose_route":
      return chooseRoute(admin, userId, str(args.expeditionId, "expeditionId"), int(args.routeId, "routeId"));
    case "fish_hook":
      return hookFish(admin, userId, str(args.expeditionId, "expeditionId"), Number(args.reactionMs));
    case "fish_fight":
      if (!Array.isArray(args.inputs)) throw new Error("inputs が不正です");
      return fightFish(admin, userId, str(args.expeditionId, "expeditionId"), args.inputs as FightInput[]);
    case "retreat": {
      const expeditionId = str(args.expeditionId, "expeditionId");
      await retreatExpedition(admin, userId, expeditionId);
      await completeTutorialIfEnded(admin, userId, expeditionId);
      return {};
    }
    case "battle_turn": {
      const battleId = str(args.battleId, "battleId");
      if (!Array.isArray(args.commands)) throw new Error("commands が不正です");
      const result = await submitBattleTurn(admin, userId, battleId, args.commands as Command[]);
      if (result.finished) {
        const b = one(await admin.from("Battles").select("expedition_id").eq("id", battleId).single());
        await completeTutorialIfEnded(admin, userId, b.expedition_id);
      }
      return result;
    }
    case "flee":
      return fleeFromBattle(admin, userId, str(args.battleId, "battleId"));
    case "explore_party":
      return exploreParty(admin, userId, str(args.expeditionId, "expeditionId"));
    case "explore_use_item":
      return applyExploreItem(
        admin,
        userId,
        str(args.expeditionId, "expeditionId"),
        int(args.itemId, "itemId"),
        typeof args.monsterId === "string" ? args.monsterId : null,
      );
    case "fusion_search":
      return searchFusion(admin, userId);
    case "fusion_preview":
      return previewFusion(admin, userId, str(args.a, "a"), str(args.b, "b"));
    case "fusion_perform": {
      if (!Array.isArray(args.skillIds) || !args.skillIds.every((x) => Number.isInteger(x))) throw new Error("skillIds が不正です");
      return performFusion(
        admin,
        userId,
        str(args.a, "a"),
        str(args.b, "b"),
        int(args.childSpeciesId, "childSpeciesId"),
        args.skillIds as number[],
      );
    }
    case "tutorial_start":
      return { expeditionId: await startTutorial(admin, userId) };
    case "tutorial_skip":
      await skipTutorial(admin, userId);
      return {};
    case "choose_starter":
      return { monsterId: await chooseStarter(admin, userId, int(args.speciesId, "speciesId")) };
    case "arena_current":
      return arenaCurrent(admin, userId);
    case "arena_create":
      return arenaCreate(admin, userId);
    case "arena_cancel":
      return arenaCancel(admin, userId, str(args.matchId, "matchId"));
    case "arena_join":
      return arenaJoin(admin, userId, str(args.code, "code"));
    case "arena_command":
      if (!Array.isArray(args.commands)) throw new Error("commands が不正です");
      return arenaCommand(admin, userId, str(args.matchId, "matchId"), int(args.turn, "turn"), args.commands as Command[]);
    case "arena_tick":
      return arenaTick(admin, userId, str(args.matchId, "matchId"));
    case "arena_surrender":
      return arenaSurrender(admin, userId, str(args.matchId, "matchId"));
    case "arena_list":
      return arenaList(admin, userId);
    case "arena_party_detail":
      return arenaPartyDetail(admin, int(args.partyId, "partyId"));
    case "arena_challenge":
      return arenaChallenge(admin, userId, int(args.partyId, "partyId"));
    case "arena_save_party":
      return arenaSaveParty(admin, userId, args.partyId === null || args.partyId === undefined ? null : int(args.partyId, "partyId"), typeof args.name === "string" ? args.name : "");
    case "arena_publish":
      return arenaPublish(admin, userId, int(args.partyId, "partyId"), args.listed === true);
    case "dev_grant_monster":
    case "dev_grant_perica":
    case "dev_grant_items":
      if (!options.allowDev) throw new Error("開発用の機能は使えません");
      return devAction(admin, userId, action as "dev_grant_monster" | "dev_grant_perica" | "dev_grant_items");
    default:
      throw new Error(`不明な操作です: ${action}`);
  }
}

/** 開発用（テストプレイ用）の操作 */
async function devAction(admin: Admin, userId: string, action: "dev_grant_monster" | "dev_grant_perica" | "dev_grant_items") {
  if (action === "dev_grant_perica") {
    check(await admin.rpc("grant_currency", { p_owner_id: userId, p_currency_code: "perica", p_amount: 1000 }));
    return {};
  }
  if (action === "dev_grant_items") {
    // 装備も 1 つずつ
    for (const eq of rows(await admin.from("Equipments").select("id"))) {
      check(await admin.rpc("grant_equipment", { p_owner_id: userId, p_equipment_id: eq.id, p_plus: 0 }));
    }
    for (const item of rows(await admin.from("Items").select("id"))) {
      check(await admin.rpc("grant_item", { p_owner_id: userId, p_item_id: item.id, p_quantity: 5 }));
    }
    return {};
  }
  // 図鑑からランダムに 1 体。バトルメンバーに空きがあればそこへ入れる
  const species = rows(await admin.from("Monster_Species").select("id"));
  if (!species.length) throw new Error("図鑑（Monster_Species）にモンスターがいません");
  const pick = species[Math.floor(Math.random() * species.length)];
  const granted = check(
    await admin.rpc("grant_monster", { p_owner_id: userId, p_species_id: pick.id, p_level: 1, p_source: "dev" }),
  )?.[0];
  if (granted && !granted.in_storage) await placeInBattleIfRoom(admin, userId, granted.monster_id);
  return {};
}
