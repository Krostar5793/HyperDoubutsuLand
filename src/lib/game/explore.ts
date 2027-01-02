
/**
 * 探索の 1 マス分の抽選（サーバー側で使う。結果は commit_expedition_step で保存する）
 *
 *   ・position（進んだマス数）がマス数より少なければ、次のマスのイベントを抽選する
 *     - monster: 敵 1〜4 体との戦闘を始める（戦闘は battle.ts。勝てば次のマスへ）。
 *                敵のサイズの合計はプレイヤーのバトルメンバーと同じ PARTY_SIZE_LIMIT まで（収まらないモンスターは出ない）
 *     - item   : 落とし物（エリアの field 候補から 1 つ）
 *     - chest  : 宝箱（エリアの chest 候補から 1 つ。中身は隠したまま持ち歩き、クリアしたら開けられる）
 *     - choice : 選択イベント。エリアのルートから route_choices 本を見せ、選んだルートのイベント候補から重みで 1 つ決まる
 *                （special_chest: 特別な宝箱 / monster_house: モンスターハウス / fishing: 釣り / gathering: 採取。planRoute）
 *     - nothing: 何も起きない
 *   ・全マスを進んだらボス戦。勝てばクリア（ボスも枠の順にサイズの合計 PARTY_SIZE_LIMIT までが出る）
 *   ・戦闘に負けたら全滅（探索で拾ったものは消える。仲間になったモンスターは残る）
 *   ・戦闘の勝ち負け・仲間になる判定・経験値は、戦闘の終わりに battle-server.ts で処理する
 */

import { PARTY_SIZE_LIMIT, sizeOf } from "./size";
import { FISH_WAIT_MAX, FISH_WAIT_MIN, toDifficulty, type FishDifficulty } from "./fishing";

export type SquareEvent = "monster" | "item" | "chest" | "choice" | "nothing";

export type AreaSquare = {
  position: number;
  monster_rate: number;
  item_rate: number;
  chest_rate: number;
  choice_rate: number;
};

export type AreaEncounter = {
  species_id: number;
  weight: number;
  min_level: number;
  max_level: number;
  /** 種族のサイズ（空なら 1） */
  size?: number | null;
};

export type AreaLoot = {
  source: "field" | "chest";
  item_id: number | null;
  currency_code: string | null;
  weight: number;
  min_quantity: number;
  max_quantity: number;
};

/** 選択イベントのイベントの種類 */
export type RouteEventKind = "special_chest" | "monster_house" | "fishing" | "gathering";
export const ROUTE_EVENT_KINDS: RouteEventKind[] = ["special_chest", "monster_house", "fishing", "gathering"];

/** 選択イベントのルート（エリアエディタで設定。Area_Routes） */
export type AreaRoute = { id: number; name: string; description: string; events: { kind: RouteEventKind; weight: number }[] };

/** 特別な宝箱（エリアごと）・釣りと採取（道ごと。route_id）の中身の候補（Area_Event_Loot） */
export type AreaEventLoot = {
  kind: "special_chest" | "fishing" | "gathering";
  /** 釣り・採取の候補の道（特別な宝箱は null） */
  route_id?: number | null;
  /** 釣りの難しさ（1〜5） */
  difficulty?: number | null;
  item_id: number | null;
  currency_code: string | null;
  weight: number;
  min_quantity: number;
  max_quantity: number;
};

/** ボス。skill_ids があれば、図鑑の特技の代わりにその特技（パッシブ特技も）を使う */
/** ボスのセリフ（エリアエディタで設定。Area_Bosses.lines） */
export type AreaBossLine = { trigger: "start" | "hp" | "won" | "lost"; hp_percent?: number | null; text: string };

/**
 * ボスの行動の決まり（エリアエディタで設定。Area_Bosses.pattern）。戦闘では BossPattern（battle.ts）にする
 */
export type AreaBossRule = {
  when: "turn" | "hp";
  from?: number | null;
  every?: number | null;
  hp_percent?: number | null;
  skill_id: number | null;
  charge?: boolean;
  text?: string | null;
};
/** ボスのフェーズ移行（skill_ids・rules・smart は null なら今のまま） */
export type AreaBossPhase = {
  hp_percent: number;
  name?: string | null;
  text?: string | null;
  skill_ids?: number[] | null;
  rules?: AreaBossRule[] | null;
  smart?: boolean | null;
  cleanse?: boolean;
  heal_percent?: number | null;
  stats?: Partial<Record<"atk" | "def" | "int" | "spd", number>> | null;
};
/** 核の守り（slots: 核になるボスの枠。エリアエディタのボスの並び順 1〜4） */
export type AreaBossShield = { percent: number; slots: number[]; break_percent?: number | null };
/** ターン制限（mode: lose なら時間切れで負け / skill なら次のターンから毎ターン skill_id の特技） */
export type AreaBossLimit = { turns: number; mode: "lose" | "skill"; skill_id?: number | null; text?: string | null };
/**
 * 怒り（element_ids・type_ids: 数える攻撃の属性・特技のタイプ。どちらも空ならどんな攻撃でも。
 * count 回たまると怒る / stats: 上げる % / skill_id: すぐ反撃する特技 / max: 怒る上限（0 なら何度でも））
 */
export type AreaBossRage = {
  element_ids?: number[];
  type_ids?: number[];
  count?: number | null;
  skill_id?: number | null;
  stats?: Partial<Record<"atk" | "def" | "int" | "spd", number>> | null;
  max?: number | null;
  text?: string | null;
};
export type AreaBossPattern = {
  smart?: boolean;
  rules?: AreaBossRule[];
  phases?: AreaBossPhase[];
  shield?: AreaBossShield | null;
  limit?: AreaBossLimit | null;
  rages?: AreaBossRage[];
};

export type AreaBoss = {
  slot: number;
  species_id: number;
  level: number;
  skill_ids?: number[] | null;
  size?: number | null;
  lines?: AreaBossLine[] | null;
  pattern?: AreaBossPattern | null;
};

export type AreaConfig = {
  id: number;
  /** チュートリアル用のエリア */
  isTutorial?: boolean;
  min_enemies: number;
  max_enemies: number;
  squares: AreaSquare[];
  encounters: AreaEncounter[];
  loot: AreaLoot[];
  bosses: AreaBoss[];
  /** 選択イベントのルート・一度に見せる数 */
  routes?: AreaRoute[];
  routeChoices?: number;
  /** モンスターハウスの敵の候補 */
  eventEncounters?: AreaEncounter[];
  /** 特別な宝箱・釣り・採取の中身の候補 */
  eventLoot?: AreaEventLoot[];
  /** 釣り・採取で何も取れない確率（%） */
  fishingMissRate?: number;
  gatheringMissRate?: number;
  /** ダメージチャレンジのターン数（ボス戦が、HP の減らない的に決めたターン数で与えたダメージを競う戦闘になる） */
  challengeTurns?: number | null;
};

export type Enemy = {
  id: string;
  species_id: number;
  level: number;
  isBoss: boolean;
  /** ボスの特技（エリアエディタで設定）。なければ図鑑の特技 */
  skill_ids?: number[];
  /** ボスのセリフ */
  lines?: AreaBossLine[];
  /** ボスの行動の決まり */
  pattern?: AreaBossPattern;
};

export type LootGain = (
  | { item_id: number; quantity: number }
  | { currency_code: string; quantity: number }
) & {
  /** chest: 宝箱の中身（DB では Treasure_Chests に入る） */
  source?: "chest";
  /** 特別な宝箱 */
  special?: boolean;
};

export type FishFail = "early" | "late" | "snapped" | "escaped";

/** 選択イベントで見せるルート（名前と説明だけ） */
export type RouteOption = { id: number; name: string; description: string };

export type StepEvent =
  /** route: 選択イベントで、イベント候補のない道を選んだ（何も起きない） */
  | { type: "nothing" | "choice"; position: number; route?: string }
  /** 選択イベント: ルートを選んでもらう（記録には残さない。選ぶまでマスは進まない） */
  | { type: "choice_offer"; position: number; routes: RouteOption[] }
  /**
   * 選んだルートで起きたこと（特別な宝箱・釣り・採取）。特別な宝箱の中身は記録に残さない（gain は null。found で見つけたか）。
   * モンスターハウスは battle_start（house: true）になる
   */
  | {
      type: "route";
      position: number;
      route: string;
      kind: Exclude<RouteEventKind, "monster_house">;
      gain: LootGain | null;
      found?: boolean;
      /** 釣りで逃げられた理由（early: 早すぎ / late: 遅すぎ / snapped: 糸が切れた / escaped: 逃げられた） */
      fail?: FishFail;
    }
  /** 釣りの始まり（記録には残さない。釣りの結果が route として残る）。何がかかったかは釣り上げるまで分からない */
  | { type: "fishing"; position: number; route: string; difficulty: FishDifficulty; seed: number; waitMs: number }
  /**
   * 落とし物・宝箱。宝箱の中身は記録に残さない（gain は null。found で見つけたかどうか）。
   * 以前の記録には、宝箱にも gain が入っている
   */
  | { type: "loot"; source: "field" | "chest"; position: number; gain: LootGain | null; found?: boolean }
  /** 戦闘の開始（house: モンスターハウス。route: 選んだルートの名前） */
  | { type: "battle_start"; position: number; boss: boolean; enemies: Enemy[]; house?: boolean; route?: string }
  /** 戦闘の終わり */
  | {
      type: "battle_end";
      position: number;
      boss: boolean;
      /** flee: 逃げた（探索をあきらめた） */
      outcome: "win" | "lose" | "flee";
      recruited: { species_id: number; level: number } | null;
      /** モンスターハウスに勝って、特別な宝箱を手に入れた */
      houseChest?: boolean;
      /** 敵が落としたアイテム（落とし物と同じく、クリア・引き返したときに受け取る） */
      drops?: { item_id: number; quantity: number }[];
    }
  /** 以前の版の記録（戦闘を自動で勝ちにしていたころ）。表示のためだけに残す */
  | {
      type: "battle";
      position: number;
      boss: boolean;
      enemies: Enemy[];
      outcome: "win" | "lose";
      recruited: { species_id: number; level: number } | null;
    };

export type StepPlan = {
  /** マスを 1 つ進めるか（戦闘は勝ってから進める） */
  advance: boolean;
  event: StepEvent;
  loot: LootGain[];
  /** 戦闘が始まる場合の敵（house: モンスターハウス） */
  encounter: { enemies: Enemy[]; boss: boolean; house?: boolean } | null;
  /** 選択イベント: 見せるルート（選ぶまでマスは進まない） */
  choice?: RouteOption[];
  /** 釣り: かかったもの（ミニゲームで釣り上げたら手に入る。マスは結果が出てから進む） */
  fishing?: { route: string; gain: LootGain; difficulty: FishDifficulty; seed: number; waitMs: number };
  finish: "cleared" | null;
};

export type StepContext = {
  random?: () => number;
};

/** 重み付きで 1 つ選ぶ（候補がなければ null） */
export function pickWeighted<T extends { weight: number }>(
  items: readonly T[],
  random: () => number,
): T | null {
  const total = items.reduce((sum, i) => sum + Number(i.weight), 0);
  if (items.length === 0 || total <= 0) return null;
  let r = random() * total;
  for (const item of items) {
    r -= Number(item.weight);
    if (r < 0) return item;
  }
  return items[items.length - 1];
}

/** min 以上 max 以下の整数 */
export function randomInt(min: number, max: number, random: () => number): number {
  return min + Math.floor(random() * (max - min + 1));
}

/** マスのイベントを抽選する（確率は %。合計 100 未満の残りは何も起きない） */
export function rollSquareEvent(square: AreaSquare, random: () => number): SquareEvent {
  let r = random() * 100;
  const table: [SquareEvent, number][] = [
    ["monster", Number(square.monster_rate)],
    ["item", Number(square.item_rate)],
    ["chest", Number(square.chest_rate)],
    ["choice", Number(square.choice_rate)],
  ];
  for (const [event, rate] of table) {
    r -= rate;
    if (r < 0) return event;
  }
  return "nothing";
}

export function rollEnemies(area: AreaConfig, random: () => number): Enemy[] {
  const count = randomInt(area.min_enemies, area.max_enemies, random);
  const enemies: Enemy[] = [];
  let load = 0;
  for (let i = 0; i < count; i++) {
    // サイズの合計がプレイヤーと同じ上限に収まるモンスターだけから選ぶ（収まるものがなければそこまで）
    const e = pickWeighted(area.encounters.filter((x) => load + sizeOf(x) <= PARTY_SIZE_LIMIT), random);
    if (!e) break;
    load += sizeOf(e);
    enemies.push({
      id: `e${i + 1}`,
      species_id: e.species_id,
      level: randomInt(e.min_level, e.max_level, random),
      isBoss: false,
    });
  }
  return enemies;
}

/** モンスターハウスの敵: サイズの合計が上限に収まるだけ、最大 4 体まで詰める */
export function rollHouseEnemies(area: AreaConfig, random: () => number): Enemy[] {
  const enemies: Enemy[] = [];
  let load = 0;
  for (let i = 0; i < PARTY_SIZE_LIMIT; i++) {
    const e = pickWeighted((area.eventEncounters ?? []).filter((x) => load + sizeOf(x) <= PARTY_SIZE_LIMIT), random);
    if (!e) break;
    load += sizeOf(e);
    enemies.push({ id: `e${i + 1}`, species_id: e.species_id, level: randomInt(e.min_level, e.max_level, random), isBoss: false });
  }
  return enemies;
}

/** 特別な宝箱・釣り・採取の中身を 1 つ選ぶ（釣り・採取は routeId の道の候補から） */
export function rollEventLoot(area: AreaConfig, kind: AreaEventLoot["kind"], random: () => number, routeId: number | null = null): LootGain | null {
  return rollEventLootRow(area, kind, random, routeId)?.gain ?? null;
}

/** rollEventLoot と同じ。選んだ候補の難しさも返す */
export function rollEventLootRow(
  area: AreaConfig,
  kind: AreaEventLoot["kind"],
  random: () => number,
  routeId: number | null = null,
): { gain: LootGain; difficulty: FishDifficulty } | null {
  const row = pickWeighted(
    (area.eventLoot ?? []).filter((l) => l.kind === kind && (kind === "special_chest" || l.route_id === routeId)),
    random,
  );
  if (!row) return null;
  return { gain: lootOf(row, random), difficulty: toDifficulty(row.difficulty) };
}

function lootOf(row: AreaEventLoot, random: () => number): LootGain {
  const quantity = randomInt(row.min_quantity, row.max_quantity, random);
  return row.item_id !== null ? { item_id: row.item_id, quantity } : { currency_code: row.currency_code!, quantity };
}

/** 選択イベントで見せられるルート（イベント候補のない道も出る。選ぶと何も起きない） */
export function usableRoutes(area: AreaConfig): AreaRoute[] {
  return area.routes ?? [];
}

/** 選択イベントで見せるルートを選ぶ（route_choices 本。足りなければあるだけ。順番はエリアエディタの並び） */
export function pickRoutes(area: AreaConfig, random: () => number): RouteOption[] {
  const pool = usableRoutes(area);
  const n = Math.min(Math.max(1, area.routeChoices ?? 2), pool.length);
  // 先頭から n 本ぶんだけ混ぜて選ぶ（同じ道は 2 回出ない）
  const order = pool.map((r) => r.id);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(random() * (order.length - i));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chosen = new Set(order.slice(0, n));
  return pool.filter((r) => chosen.has(r.id)).map((r) => ({ id: r.id, name: r.name, description: r.description }));
}

/**
 * 選んだルートで起きることを抽選する
 * @param position 今までに進んだマス数（このマスは position + 1）
 */
export function planRoute(area: AreaConfig, route: AreaRoute, position: number, ctx: StepContext = {}): StepPlan {
  const random = ctx.random ?? Math.random;
  const at = position + 1;
  const kind = pickWeighted(route.events.filter((e) => Number(e.weight) > 0), random)?.kind ?? null;
  const done = (event: StepEvent, loot: LootGain[]): StepPlan => ({ advance: true, event, loot, encounter: null, finish: null });
  if (kind === "monster_house") {
    const enemies = rollHouseEnemies(area, random);
    // 敵が設定されていなければ、特別な宝箱だけ（エリアエディタで警告する）
    if (enemies.length) {
      return {
        advance: false,
        event: { type: "battle_start", position: at, boss: false, enemies, house: true, route: route.name },
        loot: [],
        encounter: { enemies, boss: false, house: true },
        finish: null,
      };
    }
  }
  if (kind === "special_chest" || kind === "monster_house") {
    const gain = rollEventLoot(area, "special_chest", random);
    return done(
      { type: "route", position: at, route: route.name, kind: "special_chest", gain: null, found: !!gain },
      gain ? [{ ...gain, source: "chest", special: true }] : [],
    );
  }
  if (kind === "fishing") {
    // 何がかかるかを先に決めて、ミニゲームで釣り上げたら手に入る（失敗はミニゲームで決まる）
    const hooked = rollEventLootRow(area, "fishing", random, route.id);
    if (!hooked) return done({ type: "route", position: at, route: route.name, kind, gain: null }, []);
    const seed = Math.floor(random() * 2 ** 31);
    const waitMs = FISH_WAIT_MIN + Math.floor(random() * (FISH_WAIT_MAX - FISH_WAIT_MIN));
    return {
      advance: false,
      event: { type: "fishing", position: at, route: route.name, difficulty: hooked.difficulty, seed, waitMs },
      loot: [],
      encounter: null,
      fishing: { route: route.name, gain: hooked.gain, difficulty: hooked.difficulty, seed, waitMs },
      finish: null,
    };
  }
  if (kind === "gathering") {
    const miss = Number(area.gatheringMissRate) || 0;
    const gain = random() * 100 < miss ? null : rollEventLoot(area, kind, random, route.id);
    return done({ type: "route", position: at, route: route.name, kind, gain }, gain ? [gain] : []);
  }
  // イベント候補のない道（出やすさがすべて 0 の道も）: 何も起きない
  return done({ type: "nothing", position: at, route: route.name }, []);
}

export function rollLoot(
  area: AreaConfig,
  source: "field" | "chest",
  random: () => number,
): LootGain | null {
  const row = pickWeighted(area.loot.filter((l) => l.source === source), random);
  if (!row) return null;
  const quantity = randomInt(row.min_quantity, row.max_quantity, random);
  return row.item_id !== null
    ? { item_id: row.item_id, quantity }
    : { currency_code: row.currency_code!, quantity };
}

function encounter(enemies: Enemy[], position: number, boss: boolean): StepPlan {
  return {
    advance: false,
    event: { type: "battle_start", position, boss, enemies },
    loot: [],
    encounter: { enemies, boss },
    finish: null,
  };
}

/**
 * 次の 1 マス（またはボス戦）を抽選する
 * @param position 今までに進んだマス数
 */
export function planStep(area: AreaConfig, position: number, ctx: StepContext = {}): StepPlan {
  const random = ctx.random ?? Math.random;
  const squares = [...area.squares].sort((a, b) => a.position - b.position);

  // ボス戦
  if (position >= squares.length) {
    let load = 0;
    const enemies = [...area.bosses]
      .sort((a, b) => a.slot - b.slot)
      // サイズの合計がプレイヤーと同じ上限に収まるぶんだけ（エリアエディタでも保存前に確かめる）
      .filter((b) => {
        if (load + sizeOf(b) > PARTY_SIZE_LIMIT) return false;
        load += sizeOf(b);
        return true;
      })
      .map((b) => ({
        id: `boss${b.slot}`,
        species_id: b.species_id,
        level: b.level,
        isBoss: true,
        ...(b.skill_ids?.length ? { skill_ids: b.skill_ids } : {}),
        ...(b.lines?.length ? { lines: b.lines } : {}),
        ...(b.pattern ? { pattern: b.pattern } : {}),
      }));
    if (enemies.length === 0) {
      // ボスが設定されていなければそのままクリア
      return {
        advance: false,
        event: { type: "nothing", position: squares.length + 1 },
        loot: [],
        encounter: null,
        finish: "cleared",
      };
    }
    return encounter(enemies, squares.length + 1, true);
  }

  const square = squares[position];
  const event = rollSquareEvent(square, random);

  switch (event) {
    case "monster": {
      const enemies = rollEnemies(area, random);
      if (enemies.length === 0) break; // 出現モンスターが未設定
      return encounter(enemies, square.position, false);
    }
    case "item":
    case "chest": {
      const source = event === "item" ? "field" : "chest";
      const gain = rollLoot(area, source, random);
      if (source === "chest") {
        // 宝箱の中身は、開けるまで分からないようにする（記録にも残さない）
        return {
          advance: true,
          event: { type: "loot", source, position: square.position, gain: null, found: !!gain },
          loot: gain ? [{ ...gain, source: "chest" }] : [],
          encounter: null,
          finish: null,
        };
      }
      return {
        advance: true,
        event: { type: "loot", source, position: square.position, gain },
        loot: gain ? [gain] : [],
        encounter: null,
        finish: null,
      };
    }
    case "choice": {
      // ルートが設定されていなければ何も起きない
      const routes = pickRoutes(area, random);
      if (!routes.length) break;
      return {
        advance: false,
        event: { type: "choice_offer", position: square.position, routes },
        loot: [],
        encounter: null,
        choice: routes,
        finish: null,
      };
    }
  }

  return {
    advance: true,
    event: { type: "nothing", position: square.position },
    loot: [],
    encounter: null,
    finish: null,
  };
}
