import { describe, expect, it } from "vitest";
import { autoCommand, createBattle, runTurn, type FighterInput, type SkillDef } from "./battle";
import { gambleOutcomes, reelOffset, reelPosition, reelStrip, slotSpeed, spinSlot, symbolCounts, validStops, type GambleSpec } from "./gamble";

const stats = (o: Partial<Record<string, number>> = {}) => ({ hp: 100, mp: 50, atk: 50, def: 20, int: 30, spd: 10, ...o });
const ally = (slot: number, o: Partial<FighterInput> = {}): FighterInput => ({
  key: `a${slot}`, side: "ally", name: `味方${slot}`, speciesId: 1, monsterId: `m${slot}`, level: 10, rank: "C",
  expMultiplier: 1, isBoss: false, slot, stats: stats(), skillIds: [], elementResist: {}, statusResist: {}, ...o,
});
const enemy = (i: number, o: Partial<FighterInput> = {}): FighterInput => ({
  key: `e${i}`, side: "enemy", name: `敵${i}`, speciesId: 2, monsterId: null, level: 5, rank: "E",
  expMultiplier: 1, isBoss: false, slot: i, stats: stats({ spd: 1, hp: 1000 }), skillIds: [], elementResist: {}, statusResist: {}, ...o,
});
const base = { category: "attack" as const, attack_stat: "atk" as const, defense_stat: "def" as const, mp_cost: 0, target: "enemy" as const, accuracy: 100, element_id: null, effects: [] as SkillDef["effects"] };
const small: SkillDef = { ...base, id: 11, name: "こづく", power: 50 };
const big: SkillDef = { ...base, id: 12, name: "なぐる", power: 200 };
const heal: SkillDef = { ...base, id: 13, name: "いやし", category: "heal", attack_stat: "int" as const, power: 100, target: "ally" as const };
const dice: SkillDef = {
  ...base, id: 20, name: "ダイス", category: "support", power: 0, mp_cost: 5, target: "self",
  gamble: { kind: "dice", faces: [1, 2, 3, 4, 5, 6].map((face) => ({ face, weight: face === 6 ? 1 : 0, skillId: face === 6 ? 11 : null })) },
};
const slotSpec: Extract<GambleSpec, { kind: "slot" }> = {
  kind: "slot", reels: 3, speed: 6, powerRate: 200, chanceRate: 100,
  symbols: [
    { id: 1, name: "セブン", label: "７", color: null, count: 1, skillId: 12 },
    { id: 2, name: "チェリー", label: "C", color: null, count: 3, skillId: 11 },
  ],
  miss: [{ skillId: 11, weight: 1 }],
};
const slot: SkillDef = { ...base, id: 21, name: "スロット", category: "support", power: 0, mp_cost: 5, target: "self", gamble: slotSpec };

const battle = (a: FighterInput[], e: FighterInput[] = [enemy(1)]) =>
  createBattle({ allies: a, enemies: e, skills: [small, big, heal, dice, slot], statusEffects: [], boss: false, seed: 1234 });
const hpOf = (s: ReturnType<typeof battle>, key: string) => s.fighters.find((f) => f.key === key)!.hp;
const mid = () => 0.5;

describe("ダイス", () => {
  it("出目で決まった特技を使う。MP はダイスの特技のぶんだけ", () => {
    const s = runTurn(battle([ally(1, { skillIds: [20] })]), [{ actor: "a1", type: "skill", skillId: 20 }], mid);
    expect(s.log[0].join("\n")).toContain("出目は 6！");
    expect(s.log[0].join("\n")).toContain("味方1 の こづく！");
    expect(s.fighters.find((f) => f.key === "a1")!.mp).toBe(45);
    expect(hpOf(s, "e1")).toBeLessThan(1000);
    expect(s.events![0].some((g) => g.effects.some((e) => e.kind === "gamble" && e.dice === 6))).toBe(true);
  });
  it("個体の表があれば、表の特技を使う", () => {
    const s = runTurn(battle([ally(1, { skillIds: [20], diceTables: { "20": { "6": 12 } } })]), [{ actor: "a1", type: "skill", skillId: 20 }], mid);
    expect(s.log[0].join("\n")).toContain("味方1 の なぐる！");
  });
  it("何も出ない出目なら、何も起きない", () => {
    const d: SkillDef = { ...dice, gamble: { kind: "dice", faces: [{ face: 1, weight: 1, skillId: null }] } };
    const s = runTurn(createBattle({ allies: [ally(1, { skillIds: [20] })], enemies: [enemy(1)], skills: [d], statusEffects: [], boss: false }), [{ actor: "a1", type: "skill", skillId: 20 }], mid);
    expect(s.log[0].join("\n")).toContain("何も起きなかった");
    expect(hpOf(s, "e1")).toBe(1000);
  });
  it("出目ごとの威力の補正がかかる（個体の表で選んだ特技にも）", () => {
    const mk = (powerRate: number, table?: Record<string, number>) => {
      const d: SkillDef = { ...dice, gamble: { kind: "dice", faces: [{ face: 6, weight: 1, skillId: 12, powerRate }] } };
      const st = createBattle({ allies: [ally(1, { skillIds: [20], ...(table ? { diceTables: { "20": table } } : {}) })], enemies: [enemy(1)], skills: [small, big, d], statusEffects: [], boss: false });
      return 1000 - hpOf(runTurn(st, [{ actor: "a1", type: "skill", skillId: 20 }], mid), "e1");
    };
    expect(mk(300)).toBeGreaterThan(mk(100) * 2);
    expect(mk(300, { "6": 11 })).toBeGreaterThan(mk(100, { "6": 11 }) * 2);
  });
  it("固定の出目は、個体の表があっても特技エディタの特技", () => {
    const d: SkillDef = { ...dice, gamble: { kind: "dice", faces: [{ face: 6, weight: 1, skillId: 11, locked: true }] } };
    const st = createBattle({ allies: [ally(1, { skillIds: [20], diceTables: { "20": { "6": 12 } } })], enemies: [enemy(1)], skills: [small, big, d], statusEffects: [], boss: false });
    expect(runTurn(st, [{ actor: "a1", type: "skill", skillId: 20 }], mid).log[0].join("\n")).toContain("味方1 の こづく！");
    expect(gambleOutcomes(20, d.gamble!, undefined, { "6": 12 })[0].skillId).toBe(11);
  });
  it("パッシブで出目の出やすさが変わる", () => {
    const spec = { kind: "dice" as const, faces: [{ face: 1, weight: 1, skillId: 11 }, { face: 2, weight: 1, skillId: 12 }] };
    const o = gambleOutcomes(20, spec, { dice: [{ skillId: null, face: 2, percent: 200 }] });
    expect(o.map((x) => x.p)).toEqual([0.25, 0.75]);
    // ほかの特技向けのパッシブは効かない
    expect(gambleOutcomes(20, spec, { dice: [{ skillId: 99, face: 2, percent: 200 }] }).map((x) => x.p)).toEqual([0.5, 0.5]);
  });
});

describe("スロット", () => {
  it("止めた時刻から、同じ絵柄が計算できる（画面とサーバーで同じ）", () => {
    const counts = symbolCounts(21, slotSpec.symbols);
    const strip = reelStrip(1234, 21, 0, counts);
    expect(strip).toHaveLength(4);
    expect(reelStrip(1234, 21, 0, counts)).toEqual(strip);
    const off = reelOffset(1234, 1, "a1", 0, strip.length);
    const want = strip[Math.floor(reelPosition(off, 6, 500, strip.length))];
    const r1 = spinSlot(slotSpec, 21, { seed: 1234, turn: 1, actor: "a1" }, [500, 600, 700], () => 0);
    const r2 = spinSlot(slotSpec, 21, { seed: 1234, turn: 1, actor: "a1" }, [500, 600, 700], () => 0.99);
    expect(r1).toEqual(r2);
    expect(r1[0]).toBe(want);
  });
  it("止めた時刻が使えなければ、ランダムに止める", () => {
    expect(validStops([100, 50, 200], 3)).toBe(false);
    expect(validStops([100, 200], 3)).toBe(false);
    expect(validStops([0, 100, 100], 3)).toBe(true);
  });
  it("揃うと、その絵柄の特技を威力 powerRate % で使う。揃わなければ外れの特技", () => {
    // ランダムに止める: random が 0 なら 3 本とも並びの先頭
    const strips = [0, 1, 2].map((r) => reelStrip(1234, 21, r, symbolCounts(21, slotSpec.symbols)));
    const s = runTurn(battle([ally(1, { skillIds: [21] })]), [{ actor: "a1", type: "skill", skillId: 21 }], () => 0);
    const text = s.log[0].join("\n");
    if (strips.every((x) => x[0] === strips[0][0])) expect(text).toContain("が揃った！");
    else expect(text).toContain("揃わなかった");
  });
  it("揃ったとき威力が上がる", () => {
    const one: Extract<GambleSpec, { kind: "slot" }> = { ...slotSpec, symbols: [{ ...slotSpec.symbols[0], count: 1 }] };
    const mk = (powerRate: number) =>
      runTurn(
        createBattle({ allies: [ally(1, { skillIds: [21] })], enemies: [enemy(1)], skills: [big, { ...slot, gamble: { ...one, powerRate } }], statusEffects: [], boss: false, seed: 1 }),
        [{ actor: "a1", type: "skill", skillId: 21 }],
        mid,
      );
    const normal = 1000 - hpOf(mk(100), "e1");
    const boosted = 1000 - hpOf(mk(200), "e1");
    expect(mk(100).log[0].join("\n")).toContain("セブンが揃った！");
    expect(boosted).toBeGreaterThan(normal * 1.5);
  });
  it("絵柄ごとの威力の補正が「揃ったとき」の威力に掛かる", () => {
    const mk = (symbolRate: number | undefined) => {
      const one: Extract<GambleSpec, { kind: "slot" }> = { ...slotSpec, powerRate: 200, symbols: [{ ...slotSpec.symbols[0], count: 1, powerRate: symbolRate }] };
      return 1000 - hpOf(runTurn(
        createBattle({ allies: [ally(1, { skillIds: [21] })], enemies: [enemy(1)], skills: [big, { ...slot, gamble: one }], statusEffects: [], boss: false, seed: 1 }),
        [{ actor: "a1", type: "skill", skillId: 21 }],
        mid,
      ), "e1");
    };
    expect(mk(300)).toBeGreaterThan(mk(undefined) * 2);
    const o = gambleOutcomes(21, { ...slotSpec, symbols: [{ ...slotSpec.symbols[0], powerRate: 150, chanceRate: 50 }, slotSpec.symbols[1]] }, undefined);
    expect(o[0].boost).toEqual({ power: 300, chance: 50 });
    expect(o[1].boost).toEqual({ power: 200, chance: 100 });
  });
  it("パッシブで絵柄が増える・リールが遅くなる", () => {
    expect(symbolCounts(21, slotSpec.symbols, { symbols: [{ skillId: null, symbolId: 1, count: 2 }] })).toEqual([{ id: 1, count: 3 }, { id: 2, count: 3 }]);
    expect(slotSpeed(21, 6, { speed: [{ skillId: 21, percent: -50 }] })).toBe(3);
    const o = gambleOutcomes(21, slotSpec, undefined);
    // ７: (1/4)^3、C: (3/4)^3、外れ: 残り
    expect(o[0].p).toBeCloseTo(1 / 64);
    expect(o[1].p).toBeCloseTo(27 / 64);
    expect(o[2].p).toBeCloseTo(36 / 64);
  });
});

describe("自動の行動", () => {
  it("ダイス・スロットも、出る特技の見込みで選ぶ", () => {
    const s = battle([ally(1, { skillIds: [20], diceTables: { "20": { "6": 12 } } })]);
    const c = autoCommand(s, s.fighters.find((f) => f.key === "a1")!);
    expect(c).toMatchObject({ type: "skill", skillId: 20 });
  });
});
