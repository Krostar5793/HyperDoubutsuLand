import { describe, expect, it } from "vitest";
import {
  pickRoutes,
  pickWeighted,
  planRoute,
  planStep,
  rollEnemies,
  rollSquareEvent,
  type AreaConfig,
  type StepContext,
} from "./explore";

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

const area: AreaConfig = {
  id: 1,
  min_enemies: 1,
  max_enemies: 3,
  squares: [
    { position: 1, monster_rate: 50, item_rate: 20, chest_rate: 10, choice_rate: 0 },
    { position: 2, monster_rate: 0, item_rate: 0, chest_rate: 0, choice_rate: 0 },
  ],
  encounters: [
    { species_id: 1, weight: 3, min_level: 5, max_level: 8 },
    { species_id: 2, weight: 1, min_level: 60, max_level: 60 },
  ],
  loot: [
    { source: "field", item_id: 10, currency_code: null, weight: 1, min_quantity: 1, max_quantity: 3 },
    { source: "chest", item_id: null, currency_code: "perica", weight: 1, min_quantity: 100, max_quantity: 100 },
  ],
  bosses: [{ slot: 1, species_id: 9, level: 20 }],
};

const ctx = (over: Partial<StepContext> = {}): StepContext => ({ ...over });

describe("rollSquareEvent", () => {
  const sq = area.squares[0];
  it("確率（%）の順に判定し、残りは何も起きない", () => {
    expect(rollSquareEvent(sq, () => 0.49)).toBe("monster");
    expect(rollSquareEvent(sq, () => 0.5)).toBe("item");
    expect(rollSquareEvent(sq, () => 0.7)).toBe("chest");
    expect(rollSquareEvent(sq, () => 0.8)).toBe("nothing");
    expect(rollSquareEvent(area.squares[1], () => 0)).toBe("nothing");
  });
});

describe("pickWeighted", () => {
  it("重みの比率で選ぶ", () => {
    expect(pickWeighted(area.encounters, () => 0.74)?.species_id).toBe(1);
    expect(pickWeighted(area.encounters, () => 0.75)?.species_id).toBe(2);
    expect(pickWeighted([], () => 0)).toBeNull();
  });
});

describe("rollEnemies", () => {
  it("1〜3 体。レベルは範囲内", () => {
    const one = rollEnemies(area, () => 0);
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ species_id: 1, level: 5 });
    const three = rollEnemies(area, () => 0.99);
    expect(three).toHaveLength(3);
    expect(three.every((e) => e.species_id === 2 && e.level === 60)).toBe(true);
  });

  it("サイズの合計はプレイヤーと同じ 4 まで。収まらないモンスターは選ばれず、収まるものがなければそこまで", () => {
    const sized = (encounters: AreaConfig["encounters"]): AreaConfig => ({ ...area, min_enemies: 3, max_enemies: 3, encounters });
    // サイズ 3 が出たら、残り 1 にはサイズ 1 しか入らない
    const mixed = rollEnemies(
      sized([
        { species_id: 1, weight: 1, min_level: 1, max_level: 1, size: 1 },
        { species_id: 3, weight: 1, min_level: 1, max_level: 1, size: 3 },
      ]),
      () => 0.99,
    );
    expect(mixed.map((e) => e.species_id)).toEqual([3, 1]);
    // サイズ 1 だけなら 4 体まで出る
    expect(rollEnemies({ ...area, min_enemies: 4, max_enemies: 4 }, () => 0)).toHaveLength(4);
    // サイズ 2 だけなら 2 体まで
    expect(rollEnemies(sized([{ species_id: 4, weight: 1, min_level: 1, max_level: 1, size: 2 }]), () => 0)).toHaveLength(2);
  });
});

describe("planStep", () => {
  it("ボスも枠の順に、サイズの合計 4 までが出る", () => {
    const plan = planStep(
      {
        ...area,
        bosses: [
          { slot: 1, species_id: 7, level: 10, size: 3 },
          { slot: 2, species_id: 8, level: 10, size: 2 },
          { slot: 3, species_id: 9, level: 10, size: 1 },
        ],
      },
      area.squares.length,
    );
    expect(plan.encounter?.enemies.map((e) => e.species_id)).toEqual([7, 9]);
  });

  it("落とし物を拾う", () => {
    // マス抽選 0.6 → item、候補選択、個数 0.99 → 3
    const plan = planStep(area, 0, ctx({ random: seq(0.6, 0, 0.99) }));
    expect(plan).toMatchObject({ advance: true, finish: null, loot: [{ item_id: 10, quantity: 3 }] });
  });

  it("宝箱: 中身（ペリーカ）は宝箱として持ち歩き、記録には中身を残さない", () => {
    const plan = planStep(area, 0, ctx({ random: seq(0.75, 0, 0) }));
    expect(plan.loot).toEqual([{ currency_code: "perica", quantity: 100, source: "chest" }]);
    expect(plan.event).toEqual({ type: "loot", source: "chest", position: 1, gain: null, found: true });
  });

  it("モンスターのマスでは戦闘が始まる（マスは戦闘に勝ってから進む）", () => {
    const plan = planStep(area, 0, ctx({ random: () => 0 }));
    expect(plan.advance).toBe(false);
    expect(plan.event).toMatchObject({ type: "battle_start", boss: false, position: 1 });
    expect(plan.encounter?.enemies.length).toBeGreaterThan(0);
  });

  it("何も起きないマス", () => {
    expect(planStep(area, 1, ctx({ random: () => 0 }))).toMatchObject({
      advance: true,
      event: { type: "nothing", position: 2 },
    });
  });

  it("全マスを進んだらボス戦", () => {
    const plan = planStep(area, 2, ctx({ random: () => 0 }));
    expect(plan.event).toMatchObject({ type: "battle_start", boss: true, position: 3 });
    expect(plan.encounter).toMatchObject({ boss: true, enemies: [{ species_id: 9, level: 20, isBoss: true }] });
  });
});

describe("選択イベント", () => {
  const withRoutes: AreaConfig = {
    ...area,
    squares: [{ position: 1, monster_rate: 0, item_rate: 0, chest_rate: 0, choice_rate: 100 }],
    routeChoices: 2,
    routes: [
      { id: 1, name: "川", description: "", events: [{ kind: "fishing", weight: 1 }] },
      { id: 2, name: "森", description: "", events: [{ kind: "gathering", weight: 1 }] },
      { id: 3, name: "空き地", description: "", events: [] },
      { id: 4, name: "洞窟", description: "", events: [{ kind: "monster_house", weight: 1 }] },
    ],
    eventLoot: [
      { kind: "fishing", route_id: 1, item_id: 5, currency_code: null, weight: 1, min_quantity: 1, max_quantity: 1 },
      { kind: "fishing", route_id: 9, item_id: 6, currency_code: null, weight: 100, min_quantity: 1, max_quantity: 1 },
    ],
    fishingMissRate: 30,
  };
  it("道から route_choices 本（重ならず、エディタの並び順。イベント候補のない道も出る）", () => {
    const seen = new Set<number>();
    for (const r of [0, 0.5, 0.99]) {
      const picked = pickRoutes(withRoutes, () => r);
      expect(picked).toHaveLength(2);
      expect(new Set(picked.map((p) => p.id)).size).toBe(2);
      picked.forEach((p) => seen.add(p.id));
      expect(picked.map((p) => p.id)).toEqual([...picked.map((p) => p.id)].sort((a, b) => a - b));
    }
    expect(seen.has(3)).toBe(true);
  });
  it("イベント候補のない道を選ぶと、何も起きずに進む", () => {
    for (const events of [[], [{ kind: "fishing" as const, weight: 0 }]]) {
      const plan = planRoute(withRoutes, { id: 3, name: "空き地", description: "", events }, 0, ctx({ random: () => 0 }));
      expect(plan).toMatchObject({ advance: true, loot: [], encounter: null, event: { type: "nothing", position: 1, route: "空き地" } });
    }
  });
  it("道がなければ何も起きない。あれば選ぶまで進まない", () => {
    expect(planStep({ ...withRoutes, routes: [] }, 0, ctx({ random: () => 0 })).event.type).toBe("nothing");
    const plan = planStep(withRoutes, 0, ctx({ random: () => 0 }));
    expect(plan).toMatchObject({ advance: false, event: { type: "choice_offer", position: 1 } });
    expect(plan.choice).toHaveLength(2);
  });
  it("釣り: かかったものと難しさを決め、ミニゲームが終わるまでマスは進まない", () => {
    const river = withRoutes.routes![0];
    const plan = planRoute(withRoutes, river, 0, ctx({ random: seq(0, 0, 0.5, 0.5) }));
    expect(plan.advance).toBe(false);
    expect(plan.loot).toEqual([]);
    expect(plan.event).toMatchObject({ type: "fishing", position: 1, route: river.name, difficulty: 1 });
    expect(plan.event).not.toHaveProperty("gain");
    expect(plan.fishing).toMatchObject({ gain: { item_id: 5, quantity: 1 }, difficulty: 1, waitMs: 4000 });
  });
  it("釣り・採取はその道の候補だけから選ぶ", () => {
    for (const r of [0, 0.5, 0.99]) {
      expect(planRoute(withRoutes, withRoutes.routes![0], 0, ctx({ random: seq(0, r) })).fishing).toMatchObject({ gain: { item_id: 5 } });
    }
    // 候補のない道では何も取れない
    const other = { id: 7, name: "別の川", description: "", events: [{ kind: "fishing" as const, weight: 1 }] };
    const none = planRoute(withRoutes, other, 0, ctx({ random: () => 0 }));
    expect(none.event).toMatchObject({ type: "route", kind: "fishing", gain: null });
    expect(none.advance).toBe(true);
  });
  it("モンスターハウスの敵がいなければ、特別な宝箱だけ", () => {
    const plan = planRoute(withRoutes, withRoutes.routes![3], 0, ctx({ random: () => 0 }));
    expect(plan.encounter).toBeNull();
    expect(plan.event).toMatchObject({ type: "route", kind: "special_chest", found: false });
  });
});
