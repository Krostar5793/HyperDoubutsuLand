import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildBattle, winExpeditionBattle } from "./battle-server";
import type { BattleState } from "./battle";
import { check, one, rows } from "./db";
import {
  planRoute,
  planStep,
  type AreaBossLine,
  type AreaBossPattern,
  type AreaConfig,
  type AreaEventLoot,
  type AreaLoot,
  type AreaRoute,
  type FishFail,
  type LootGain,
  type RouteOption,
  type StepEvent,
  type StepPlan,
} from "./explore";
import { partyPericaRate } from "./passives";
import { loadDish } from "./dish";
import { FIGHT_TICK, FISH_LEVELS, simulateFight, toDifficulty, type FightInput, type FishDifficulty } from "./fishing";

/**
 * 探索の進行（サーバー専用）。引数の supabase は管理者クライアント（createAdminClient）を渡す。
 * 呼び出し側（Server Action など）で、userId がログイン中のユーザー本人であることを確認してから使う。
 *
 * 画面側は advanceExpedition を繰り返し呼んで自動で進め、
 * ポーズ中は呼ぶのを止める。引き返すときは retreatExpedition を呼ぶ。
 */

type Admin = SupabaseClient<Database>;

export async function loadAreaConfig(supabase: Admin, areaId: number): Promise<AreaConfig> {
  // エリアと、その中身（マス・敵・落とし物・ボス）は同時に読む
  const [areaRow, squares, encounters, loot, bosses, routes, eventEncounters, eventLoot] = await Promise.all([
    supabase
      .from("Areas")
      .select("id, min_enemies, max_enemies, is_active, is_tutorial, challenge_turns, route_choices, fishing_miss_rate, gathering_miss_rate")
      .eq("id", areaId)
      .single(),
    supabase.from("Area_Squares").select("position, monster_rate, item_rate, chest_rate, choice_rate").eq("area_id", areaId),
    supabase.from("Area_Encounters").select("species_id, weight, min_level, max_level, species:Monster_Species(size)").eq("area_id", areaId),
    supabase.from("Area_Loot").select("source, item_id, currency_code, weight, min_quantity, max_quantity").eq("area_id", areaId),
    supabase.from("Area_Bosses").select("slot, species_id, level, skill_ids, lines, pattern, species:Monster_Species(size)").eq("area_id", areaId),
    supabase.from("Area_Routes").select("id, name, description, events").eq("area_id", areaId).order("sort_order"),
    supabase.from("Area_Event_Encounters").select("species_id, weight, min_level, max_level, species:Monster_Species(size)").eq("area_id", areaId),
    supabase.from("Area_Event_Loot").select("kind, route_id, item_id, currency_code, weight, min_quantity, max_quantity, difficulty").eq("area_id", areaId),
  ]);
  const area = one(areaRow);
  if (!area.is_active && !area.is_tutorial) throw new Error("このエリアは現在探索できません");
  return {
    id: area.id,
    isTutorial: area.is_tutorial,
    challengeTurns: area.challenge_turns,
    min_enemies: area.min_enemies,
    max_enemies: area.max_enemies,
    squares: rows(squares),
    encounters: rows(encounters).map(({ species, ...e }) => ({ ...e, size: species?.size ?? null })),
    loot: rows(loot) as AreaLoot[],
    routes: rows(routes).map((r) => ({ ...r, events: (Array.isArray(r.events) ? r.events : []) as AreaRoute["events"] })),
    routeChoices: area.route_choices,
    eventEncounters: rows(eventEncounters).map(({ species, ...e }) => ({ ...e, size: species?.size ?? null })),
    eventLoot: rows(eventLoot) as AreaEventLoot[],
    fishingMissRate: Number(area.fishing_miss_rate),
    gatheringMissRate: Number(area.gathering_miss_rate),
    bosses: rows(bosses).map(({ species, lines, pattern, ...b }) => ({
      ...b,
      size: species?.size ?? null,
      lines: Array.isArray(lines) ? (lines as AreaBossLine[]) : null,
      pattern: pattern && typeof pattern === "object" && !Array.isArray(pattern) ? (pattern as AreaBossPattern) : null,
    })),
  };
}

/** 探索を始める。すでに探索中なら、その探索を返す */
export async function startExpedition(supabase: Admin, userId: string, areaId: number) {
  const active = check(
    await supabase.from("Expeditions").select("id, area_id").eq("owner_id", userId).eq("status", "exploring").maybeSingle(),
  );
  if (active) return { expeditionId: active.id as string, resumed: true };

  const area = await loadAreaConfig(supabase, areaId); // エリアが探索できるか確認
  if (area.isTutorial) throw new Error("このエリアはチュートリアル専用です");
  // セットした料理があれば 1 個消費して持っていく（create_expedition）
  const id = check(await supabase.rpc("create_expedition", { p_owner_id: userId, p_area_id: areaId })) as string;
  return { expeditionId: id, resumed: false };
}

export type AdvanceResult = {
  /** need_starter: チュートリアルで、戦闘の前に最初のモンスターを選ぶ必要がある（マスは進んでいない） */
  event: StepEvent | { type: "need_starter"; position: number };
  finish: "cleared" | null;
  position: number;
  totalSquares: number;
  /** 戦闘が始まったときの戦闘 ID */
  battleId: string | null;
  /** 戦闘が始まったときの戦闘の状態（読み直さずに表示できるように一緒に返す） */
  battleState?: BattleState;
};

type ExpeditionRow = {
  id: string;
  owner_id: string;
  area_id: number;
  status: string;
  position: number;
  battle_id: string | null;
  party_state: unknown;
  dish_item_id: number | null;
  pending_choice: unknown;
};

/** 選択待ちのルート（Expeditions.pending_choice）。at: そのときの position（違えば古いので使わない） */
type PendingChoice = { at: number; routes: number[] };

async function loadExpedition(supabase: Admin, userId: string, expeditionId: string): Promise<ExpeditionRow> {
  const exp = one(
    await supabase
      .from("Expeditions")
      .select("id, owner_id, area_id, status, position, battle_id, party_state, dish_item_id, pending_choice")
      .eq("id", expeditionId)
      .single(),
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中です");
  return exp;
}

/** 今の選択待ち（古いものは null） */
function pendingOf(exp: ExpeditionRow): PendingChoice | null {
  const p = exp.pending_choice as PendingChoice | null;
  return p && p.at === exp.position && Array.isArray(p.routes) ? p : null;
}

/** 選択待ちのルートを、見せる形にする（あとで消されたルートは出さない） */
function offerOf(area: AreaConfig, pending: PendingChoice): RouteOption[] {
  return pending.routes.flatMap((id) => {
    const r = (area.routes ?? []).find((x) => x.id === id);
    return r ? [{ id: r.id, name: r.name, description: r.description }] : [];
  });
}

/** 1 マス進める（モンスターやボスに出会ったら戦闘を始める。選択イベントならルートを見せて待つ） */
export async function advanceExpedition(
  supabase: Admin,
  userId: string,
  expeditionId: string,
  options: { random?: () => number } = {},
): Promise<AdvanceResult> {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  const area = await loadAreaConfig(supabase, exp.area_id);

  // 釣りの最中なら、続きから（ウキが沈む前なら残りの時間で。過ぎていれば逃げられた）
  const fishing = await loadFishing(supabase, exp);
  if (fishing) {
    const elapsed = Date.now() - fishing.issuedAt;
    if (!fishing.hookedAt && elapsed < fishing.waitMs) {
      return {
        event: {
          type: "fishing",
          position: exp.position + 1,
          route: fishing.route,
          difficulty: fishing.difficulty,
          seed: fishing.seed,
          waitMs: fishing.waitMs - elapsed,
        },
        finish: null,
        position: exp.position,
        totalSquares: area.squares.length,
        battleId: null,
      };
    }
    // 合わせる前・ファイトの途中で離れたら、逃げられたことにする
    return resolveFishing(supabase, userId, exp, area, fishing, fishing.hookedAt ? "escaped" : "late");
  }

  // 選択待ちなら、同じルートをもう一度見せる（読み込み直しで選び直せないように）
  const pending = pendingOf(exp);
  if (pending) {
    const routes = offerOf(area, pending);
    if (routes.length) {
      return {
        event: { type: "choice_offer", position: exp.position + 1, routes },
        finish: null,
        position: exp.position,
        totalSquares: area.squares.length,
        battleId: null,
      };
    }
  }

  const plan = planStep(area, exp.position, { random: options.random });

  if (plan.choice) {
    const saved: PendingChoice = { at: exp.position, routes: plan.choice.map((r) => r.id) };
    const { data, error } = await supabase
      .from("Expeditions")
      .update({ pending_choice: saved as never })
      .eq("id", expeditionId)
      .eq("status", "exploring")
      .eq("position", exp.position)
      .is("battle_id", null)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("探索の状態が変わっています。もう一度読み込んでください");
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId: null };
  }

  if (plan.encounter && area.isTutorial) {
    // チュートリアル: 初めての戦闘の前に、最初のモンスターを選んでもらう
    const profile = one(await supabase.from("profiles").select("starter_chosen").eq("id", userId).single());
    if (!profile.starter_chosen) {
      return {
        event: { type: "need_starter", position: exp.position + 1 },
        finish: null,
        position: exp.position,
        totalSquares: area.squares.length,
        battleId: null,
      };
    }
  }

  return executePlan(supabase, userId, exp, area, plan);
}

/** 選択イベントでルートを選ぶ。選んだルートのイベント候補から 1 つ決まって、そのまま起きる */
export async function chooseRoute(
  supabase: Admin,
  userId: string,
  expeditionId: string,
  routeId: number,
  options: { random?: () => number } = {},
): Promise<AdvanceResult> {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  const pending = pendingOf(exp);
  if (!pending) throw new Error("いまは道を選べません");
  if (!pending.routes.includes(routeId)) throw new Error("その道は選べません");
  const area = await loadAreaConfig(supabase, exp.area_id);
  const route = (area.routes ?? []).find((r) => r.id === routeId);
  if (!route) throw new Error("その道は選べません");
  const plan = planRoute(area, route, exp.position, { random: options.random });
  if (plan.fishing) {
    // 釣り: かかったものは釣り上げるまでサーバーだけが持つ（Expedition_Fishing）
    const data: Fishing = { ...plan.fishing, issuedAt: Date.now(), hookedAt: null };
    check(await supabase.from("Expedition_Fishing").upsert({ expedition_id: expeditionId, at: exp.position, data: data as never }));
    check(await supabase.from("Expeditions").update({ pending_choice: null }).eq("id", expeditionId));
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId: null };
  }
  const result = await executePlan(supabase, userId, exp, area, plan);
  // 起きたことを保存できてから、選択待ちを消す（途中で失敗しても、もう一度選べる）
  check(await supabase.from("Expeditions").update({ pending_choice: null }).eq("id", expeditionId));
  return result;
}

/** 釣りの最中の状態（Expedition_Fishing.data） */
type Fishing = {
  route: string;
  gain: LootGain;
  difficulty: FishDifficulty;
  seed: number;
  waitMs: number;
  /** 釣りを始めた時刻（サーバーの時計。ミリ秒） */
  issuedAt: number;
  /** 合わせた時刻（ファイト中。ファイトがなければ使わない） */
  hookedAt: number | null;
};

/** 通信の遅れなどで許すずれ（ミリ秒） */
const FISH_EARLY_TOLERANCE = 250;
const FISH_LATE_TOLERANCE = 5000;

async function loadFishing(supabase: Admin, exp: ExpeditionRow): Promise<Fishing | null> {
  const row = check(await supabase.from("Expedition_Fishing").select("at, data").eq("expedition_id", exp.id).maybeSingle());
  if (!row || row.at !== exp.position) return null;
  const d = row.data as Fishing;
  return { ...d, difficulty: toDifficulty(d.difficulty) };
}

/** 釣りの結果を保存する（釣れたら手に入れてマスを進める。逃げられてもマスは進む） */
async function resolveFishing(
  supabase: Admin,
  userId: string,
  exp: ExpeditionRow,
  area: AreaConfig,
  fishing: Fishing,
  fail: FishFail | null,
): Promise<AdvanceResult> {
  const plan: StepPlan = {
    advance: true,
    event: {
      type: "route",
      position: exp.position + 1,
      route: fishing.route,
      kind: "fishing",
      gain: fail ? null : fishing.gain,
      ...(fail ? { fail } : {}),
    },
    loot: fail ? [] : [fishing.gain],
    encounter: null,
    finish: null,
  };
  const result = await executePlan(supabase, userId, exp, area, plan);
  check(await supabase.from("Expedition_Fishing").delete().eq("expedition_id", exp.id));
  return result;
}

/** 釣りの「合わせる」の結果。fight: ファイトが始まった（まだマスは進まない） */
export type FishHookResult = { fight: true; result?: undefined } | { fight: false; result: AdvanceResult };

async function loadFishingFor(supabase: Admin, userId: string, expeditionId: string) {
  const exp = await loadExpedition(supabase, userId, expeditionId);
  const fishing = await loadFishing(supabase, exp);
  if (!fishing) throw new Error("いまは釣りをしていません");
  return { exp, fishing };
}

/**
 * 釣り: ウキが沈んでから「合わせる」を押すまでの時間（reactionMs。沈む前に押したら -1）を送ってもらう。
 * 時刻はサーバーの時計でも確かめる（沈む前に届いた・受付を大きく過ぎて届いたものは失敗）
 */
export async function hookFish(supabase: Admin, userId: string, expeditionId: string, reactionMs: number): Promise<FishHookResult> {
  const { exp, fishing } = await loadFishingFor(supabase, userId, expeditionId);
  if (fishing.hookedAt) throw new Error("もう合わせています");
  const area = await loadAreaConfig(supabase, exp.area_id);
  const level = FISH_LEVELS[fishing.difficulty];
  const elapsed = Date.now() - fishing.issuedAt;
  const reaction = Number.isFinite(reactionMs) ? reactionMs : Infinity;
  let fail: FishFail | null = null;
  if (reaction < 0 || elapsed < fishing.waitMs + Math.max(0, reaction) - FISH_EARLY_TOLERANCE) fail = "early";
  else if (reaction > level.hookMs || elapsed > fishing.waitMs + level.hookMs + FISH_LATE_TOLERANCE) fail = "late";
  if (fail || !level.fight) return { fight: false, result: await resolveFishing(supabase, userId, exp, area, fishing, fail) };
  const data: Fishing = { ...fishing, hookedAt: Date.now() };
  check(await supabase.from("Expedition_Fishing").update({ data: data as never }).eq("expedition_id", exp.id));
  return { fight: true };
}

/**
 * 釣りのファイト: 押した・離した時刻の記録（ファイトの始まりからのミリ秒）を送ってもらい、サーバーで同じ計算をして結果を決める。
 * 計算で終わった時刻より実際の時間が短ければ（速く送りすぎ）、受け付けない
 */
export async function fightFish(supabase: Admin, userId: string, expeditionId: string, inputs: FightInput[]): Promise<AdvanceResult> {
  const { exp, fishing } = await loadFishingFor(supabase, userId, expeditionId);
  const spec = FISH_LEVELS[fishing.difficulty].fight;
  if (!fishing.hookedAt || !spec) throw new Error("ファイト中ではありません");
  if (!Array.isArray(inputs) || inputs.length > 2000) throw new Error("記録が不正です");
  const clean = inputs.map((i) => ({ t: Number(i?.t), down: !!i?.down })).filter((i) => Number.isFinite(i.t));
  const sim = simulateFight(spec, fishing.seed, clean);
  const endMs = sim.tick * FIGHT_TICK;
  if (Date.now() - fishing.hookedAt < endMs - 500) throw new Error("記録が早すぎます。もう一度送ってください");
  const area = await loadAreaConfig(supabase, exp.area_id);
  return resolveFishing(supabase, userId, exp, area, fishing, sim.result === "caught" ? null : sim.result === "snapped" ? "snapped" : "escaped");
}

/** 探索スキップの釣り: ミニゲームなしで、難しさに応じた確率で釣れる */
async function autoFish(supabase: Admin, userId: string, expeditionId: string, random: () => number): Promise<AdvanceResult> {
  const { exp, fishing } = await loadFishingFor(supabase, userId, expeditionId);
  const area = await loadAreaConfig(supabase, exp.area_id);
  const ok = random() * 100 < FISH_LEVELS[fishing.difficulty].skipRate;
  return resolveFishing(supabase, userId, exp, area, fishing, ok ? null : "escaped");
}

/** 抽選したことを起こす（戦闘を始める・拾ったものとマスを進めたことを保存する） */
async function executePlan(supabase: Admin, userId: string, exp: ExpeditionRow, area: AreaConfig, plan: StepPlan): Promise<AdvanceResult> {
  const expeditionId = exp.id;
  // 探索に持っていった料理（戦闘の味方全員と、拾ったペリーカに効く）
  const dish = plan.encounter || plan.loot.length ? await loadDish(supabase, exp.dish_item_id) : null;

  if (plan.encounter) {
    const state = await buildBattle(
      supabase,
      userId,
      plan.encounter.enemies,
      plan.encounter.boss,
      exp.party_state as Record<string, { hp: number; mp: number }>,
      dish,
      plan.encounter.boss ? area.challengeTurns : null,
    );
    if (plan.encounter.house) state.house = true;
    const battleId = check(
      await supabase.rpc("begin_expedition_battle", {
        p_expedition_id: expeditionId,
        p_expected_position: exp.position,
        p_state: state as never,
        p_event: plan.event as never,
      }),
    ) as string;
    return { event: plan.event, finish: null, position: exp.position, totalSquares: area.squares.length, battleId, battleState: state };
  }

  // 拾ったペリーカ（落とし物・宝箱の中身）に、パッシブ特技のペリーカの倍率をかける
  const hasCurrency = plan.loot.some((l) => "currency_code" in l);
  const rate = hasCurrency ? await partyPericaRate(supabase, userId, dish?.effects) : 1;
  const loot = plan.loot.map((l) =>
    "currency_code" in l && l.currency_code === "perica" ? { ...l, quantity: Math.max(1, Math.floor(l.quantity * rate)) } : l,
  );
  check(
    await supabase.rpc("commit_expedition_step", {
      p_expedition_id: expeditionId,
      p_expected_position: exp.position,
      p_advance: plan.advance,
      p_event: plan.event as never,
      p_loot: loot as never,
      p_recruit: null as never,
      p_finish: plan.finish as string,
    }),
  );

  return {
    event: plan.event,
    finish: plan.finish,
    position: exp.position + (plan.advance ? 1 : 0),
    totalSquares: area.squares.length,
    battleId: null,
  };
}

/** 引き返す（拾ったものは受け取れる。クリア報酬はなし） */
export async function retreatExpedition(supabase: Admin, userId: string, expeditionId: string) {
  const exp = one(
    await supabase.from("Expeditions").select("owner_id, status, position, battle_id").eq("id", expeditionId).single(),
  );
  if (exp.owner_id !== userId) throw new Error("探索が見つかりません");
  if (exp.status !== "exploring") throw new Error("この探索はすでに終わっています");
  if (exp.battle_id) throw new Error("戦闘中は引き返せません");

  check(
    await supabase.rpc("commit_expedition_step", {
      p_expedition_id: expeditionId,
      p_expected_position: exp.position,
      p_advance: false,
      p_event: { type: "retreat", position: exp.position },
      p_loot: [],
      p_recruit: null as never,
      p_finish: "retreated",
    }),
  );
}

/** 探索スキップのリザルト（Expeditions.skip_result。リザルト画面で表示する） */
export type SkipResult = {
  /** 勝った戦闘の数（ボスを含む） */
  battles: number;
  /** モンスターごとの獲得経験値と、上がったレベルの合計 */
  exp: { monster_id: string; name: string; amount: number; levels: number }[];
  /** 仲間になったモンスター（in_storage: 保管庫に送られた） */
  recruited: { species_id: number; level: number; in_storage: boolean }[];
  /** 拾ったもの（宝箱の中身は除く。宝箱はリザルト画面で開ける） */
  loot: ({ item_id: number; quantity: number } | { currency_code: string; quantity: number })[];
  /** クリア報酬 */
  clear: { currency_code: string; amount: number } | null;
};

/**
 * 探索スキップ: クリアしたことのあるエリアを、探索スキップチケット 1 枚で最後まで一気に進める。
 * マスの出来事・拾うもの・宝箱・仲間になる判定はふつうの探索と同じで、戦闘はパーティに関係なくすべて勝ちにする。
 * 途中で失敗したときは、もう一度呼ぶと（チケットを使わずに）続きから進める
 */
export async function skipExpedition(
  supabase: Admin,
  userId: string,
  areaId: number,
  options: { random?: () => number } = {},
): Promise<{ expeditionId: string; result: SkipResult }> {
  const random = options.random ?? Math.random;
  const active = check(
    await supabase.from("Expeditions").select("id, area_id, skipped, battle_id").eq("owner_id", userId).eq("status", "exploring").maybeSingle(),
  );
  if (active && (!active.skipped || active.area_id !== areaId)) {
    throw new Error("探索中です。いまの探索を終えてからスキップしてください");
  }
  let expeditionId: string;
  if (active) {
    expeditionId = active.id;
  } else {
    const area = await loadAreaConfig(supabase, areaId); // エリアが探索できるか確認
    if (area.isTutorial) throw new Error("このエリアはチュートリアル専用です");
    if (area.challengeTurns) throw new Error("ダメージチャレンジはスキップできません");
    // チケットを使う前に、バトルメンバーがいるか確かめる（経験値はパーティのモンスターに入る）
    const { count } = await supabase
      .from("Player_Monsters")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId)
      .gte("party_slot", 1)
      .lte("party_slot", 4);
    if (!count) throw new Error("バトルメンバーが 1 体もいません。モンスター画面で編成してください");
    expeditionId = check(await supabase.rpc("create_skip_expedition", { p_owner_id: userId, p_area_id: areaId })) as string;
  }

  // 途中から続けるときは、それまでの結果を引き継ぐ
  const prev = one(await supabase.from("Expeditions").select("skip_result").eq("id", expeditionId).single()).skip_result as SkipResult | null;
  const result: SkipResult = prev ?? { battles: 0, exp: [], recruited: [], loot: [], clear: null };
  const save = async () => check(await supabase.from("Expeditions").update({ skip_result: result as never }).eq("id", expeditionId));

  const win = async (battleId: string) => {
    const r = await winExpeditionBattle(supabase, userId, battleId, random);
    const d = r.details as {
      exp?: { monster_id: string; amount: number }[];
      levels_gained?: Record<string, number>;
      recruit?: { species_id: number; level: number } | null;
      recruited_in_storage?: boolean;
      clear_currency_code?: string;
      clear_amount?: number;
    };
    result.battles++;
    for (const e of d.exp ?? []) {
      const levels = d.levels_gained?.[e.monster_id] ?? 0;
      const row = result.exp.find((x) => x.monster_id === e.monster_id);
      if (row) {
        row.amount += e.amount;
        row.levels += levels;
      } else {
        const name = r.state.fighters.find((f) => f.monsterId === e.monster_id)?.name ?? "？";
        result.exp.push({ monster_id: e.monster_id, name, amount: e.amount, levels });
      }
    }
    if (d.recruit) result.recruited.push({ ...d.recruit, in_storage: !!d.recruited_in_storage });
    if (d.clear_currency_code) result.clear = { currency_code: d.clear_currency_code, amount: Number(d.clear_amount ?? 0) };
    await save();
    return r.state.boss;
  };

  if (active?.battle_id) await win(active.battle_id);
  // マスの数 + ボス。念のため上限を付ける
  for (let guard = 0; guard < 1000; guard++) {
    const exp = one(await supabase.from("Expeditions").select("status").eq("id", expeditionId).single());
    if (exp.status !== "exploring") break;
    let step = await advanceExpedition(supabase, userId, expeditionId, { random });
    // 選択イベント: 見せられたルートからランダムに選ぶ
    if (step.event.type === "choice_offer") {
      const routes = step.event.routes;
      step = await chooseRoute(supabase, userId, expeditionId, routes[Math.floor(random() * routes.length)].id, { random });
    }
    if (step.event.type === "fishing") step = await autoFish(supabase, userId, expeditionId, random);
    if (step.battleId) await win(step.battleId);
  }

  // 拾ったもの（クリアで受け取ったもの）
  const loot = rows(
    await supabase.from("Expedition_Loot").select("item_id, currency_code, quantity").eq("expedition_id", expeditionId),
  );
  const sum = new Map<string, SkipResult["loot"][number]>();
  for (const l of loot) {
    const key = l.item_id != null ? `i${l.item_id}` : `c${l.currency_code}`;
    const cur = sum.get(key);
    if (cur) cur.quantity += Number(l.quantity);
    else sum.set(key, l.item_id != null ? { item_id: l.item_id, quantity: Number(l.quantity) } : { currency_code: l.currency_code!, quantity: Number(l.quantity) });
  }
  result.loot = [...sum.values()];
  await save();
  return { expeditionId, result };
}
