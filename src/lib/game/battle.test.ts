import { describe, expect, it } from "vitest";
import { expToNext } from "./growth";
import {
  autoCommand,
  bossCommand,
  type BossPattern,
  type BossPhase,
  type Command,
  barrierText,
  mirrorBattle,
  surrenderBattle,
  battleExp,
  enemyExp,
  createBattle,
  effectiveStat,
  hitRateOf,
  canChoose,
  statCurveValue,
  statusBonusRate,
  startLines,
  typeSealOf,
  type ItemEffect,
  fleeBattle,
  partyState,
  runTurn,
  type FighterInput,
  type SkillDef,
  type StatusEffectDef,
  damageTakenOf,
  FIGHT,
} from "./battle";

const stats = (o: Partial<Record<string, number>> = {}) => ({ hp: 100, mp: 50, atk: 50, def: 20, int: 30, spd: 10, ...o });

const ally = (slot: number, o: Partial<FighterInput> = {}): FighterInput => ({
  key: `a${slot}`, side: "ally", name: `味方${slot}`, speciesId: 1, monsterId: `m${slot}`, level: 10, rank: "C",
  expMultiplier: 1, isBoss: false, slot, stats: stats(), skillIds: [], elementResist: {}, statusResist: {}, ...o,
});
const enemy = (i: number, o: Partial<FighterInput> = {}): FighterInput => ({
  key: `e${i}`, side: "enemy", name: `敵${i}`, speciesId: 2, monsterId: null, level: 5, rank: "E",
  expMultiplier: 1, isBoss: false, slot: i, stats: stats({ spd: 1 }), skillIds: [], elementResist: {}, statusResist: {}, ...o,
});

const fire: SkillDef = {
  id: 1, name: "ひのこ", category: "attack", attack_stat: "int", defense_stat: "int", power: 150, mp_cost: 10,
  target: "enemy", accuracy: 100, element_id: 1, effects: [],
};
const weaken: SkillDef = {
  id: 2, name: "にらみつける", category: "support", attack_stat: "atk", defense_stat: "def", power: 0, mp_cost: 0,
  target: "all_enemies", accuracy: 100, element_id: null, effects: [{ status_effect_id: 10, chance: 100 }, { status_effect_id: 11, chance: 100 }],
};
const heal: SkillDef = {
  id: 3, name: "いやし", category: "heal", attack_stat: "int", defense_stat: "def", power: 100, mp_cost: 5,
  target: "ally", accuracy: 100, element_id: null, effects: [],
};
const effects: StatusEffectDef[] = [
  { id: 10, name: "攻撃ダウン", effect_type: "stat_down", stat: "atk", stages: 1 },
  { id: 11, name: "防御ダウン", effect_type: "stat_down", stat: "def", stages: 2 },
];

/** 0.5 を返し続ける（揺れなし・会心なし・命中） */
const mid = () => 0.5;

const battle = (allies: FighterInput[], enemies: FighterInput[]) =>
  createBattle({ allies, enemies, skills: [fire, weaken, heal], statusEffects: effects, boss: false });

describe("createBattle", () => {
  it("枠 1〜4 が場に出て、5〜8 はスタンバイ", () => {
    const s = battle([ally(1), ally(5)], [enemy(1)]);
    expect(s.fighters.find((f) => f.key === "a1")?.onField).toBe(true);
    expect(s.fighters.find((f) => f.key === "a5")?.onField).toBe(false);
  });
  it("最初から倒れているバトルメンバーの代わりにスタンバイが出る", () => {
    const s = battle([ally(1, { hp: 0 }), ally(5)], [enemy(1)]);
    expect(s.fighters.find((f) => f.key === "a5")?.onField).toBe(true);
  });
});

describe("runTurn", () => {
  it("戦う: 攻撃 × 攻撃 ÷ (攻撃 + 防御) × 0.7 のダメージ", () => {
    const s = runTurn(battle([ally(1)], [enemy(1)]), [{ actor: "a1", type: "fight", target: "e1" }], mid);
    // 50 × 50 ÷ 70 × 0.7 = 25
    expect(s.fighters.find((f) => f.key === "e1")?.hp).toBe(75);
    expect(s.turn).toBe(2);
  });

  it("防御が上がるほどなめらかに減り、防御が攻撃を大きく上回っても 1 に張り付かない", () => {
    const dmg = (def: number) =>
      100 - runTurn(battle([ally(1)], [enemy(1, { stats: stats({ def, spd: 1 }) })]), [{ actor: "a1", type: "fight", target: "e1" }], mid).fighters.find((f) => f.key === "e1")!.hp;
    // 攻撃 50: 防御 0 → 35、50 → 17、150 → 8
    expect([dmg(0), dmg(50), dmg(150)]).toEqual([35, 17, 8]);
  });

  it("1 ヒットのダメージは 999 まで（弱点などをかけたあとも）", () => {
    const strong = () =>
      runTurn(
        battle([ally(1, { stats: stats({ atk: 5000 }) })], [enemy(1, { stats: stats({ hp: 9999, spd: 1 }) })]),
        [{ actor: "a1", type: "fight", target: "e1" }],
        mid,
      ).fighters.find((f) => f.key === "e1")!.hp;
    expect(9999 - strong()).toBe(999);
    const s0 = battle([ally(1, { skillIds: [1], stats: stats({ int: 1000 }) })], [enemy(1, { stats: stats({ hp: 9999, spd: 1 }), elementResist: { "1": "weak" } })]);
    const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
    expect(9999 - s.fighters.find((f) => f.key === "e1")!.hp).toBe(999);
  });

  it("特技は指定したステータスで計算し、MP を使う。属性の弱点で 2 倍", () => {
    const s0 = battle([ally(1, { skillIds: [1] })], [enemy(1, { elementResist: { "1": "weak" } })]);
    const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
    // 攻撃 30 × 1.5 = 45、45 × 45 ÷ 75 × 0.7 = 18.9 → 18 → 弱点 36
    expect(s.fighters.find((f) => f.key === "e1")?.hp).toBe(64);
    expect(s.fighters.find((f) => f.key === "a1")?.mp).toBe(40);
  });

  it("ステータスダウン: 複数の効果を同時に。1 段階 20%、最大 4 段階", () => {
    let s = battle([ally(1, { skillIds: [2] })], [enemy(1)]);
    s = runTurn(s, [{ actor: "a1", type: "skill", skillId: 2 }], mid);
    const e = () => s.fighters.find((f) => f.key === "e1")!;
    expect(e().downs).toMatchObject({ atk: 1, def: 2 });
    expect(effectiveStat(e(), "atk")).toBe(40);
    s = runTurn(s, [{ actor: "a1", type: "skill", skillId: 2 }], mid);
    s = runTurn(s, [{ actor: "a1", type: "skill", skillId: 2 }], mid);
    expect(e().downs).toMatchObject({ atk: 3, def: 4 });
    expect(effectiveStat(e(), "def")).toBe(4);
  });

  it("状態異常の耐性: 無効なら効かない", () => {
    let s = battle([ally(1, { skillIds: [2] })], [enemy(1, { statusResist: { "10": "immune" } })]);
    s = runTurn(s, [{ actor: "a1", type: "skill", skillId: 2 }], mid);
    expect(s.fighters.find((f) => f.key === "e1")?.downs).toMatchObject({ atk: 0, def: 2 });
  });

  it("耐性なしの状態異常には、モンスターの耐性が効かない（いつも普通）", () => {
    const noResist = effects.map((e) => (e.id === 10 ? { ...e, hasResist: false } : e));
    let s = createBattle({
      allies: [ally(1, { skillIds: [2] })],
      enemies: [enemy(1, { statusResist: { "10": "immune", "11": "immune" } })],
      skills: [fire, weaken, heal],
      statusEffects: noResist,
      boss: false,
    });
    s = runTurn(s, [{ actor: "a1", type: "skill", skillId: 2 }], mid);
    expect(s.fighters.find((f) => f.key === "e1")?.downs).toMatchObject({ atk: 1, def: 0 });
  });

  it("反射された攻撃は使い手が受ける", () => {
    const s0 = battle([ally(1, { skillIds: [1] })], [enemy(1, { elementResist: { "1": "reflect" } })]);
    const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
    expect(s.fighters.find((f) => f.key === "e1")?.hp).toBe(100);
    expect(s.fighters.find((f) => f.key === "a1")!.hp).toBeLessThan(100);
  });

  it("防御中はダメージ半分", () => {
    const s = runTurn(battle([ally(1)], [enemy(1, { stats: stats({ spd: 1, atk: 60 }) })]), [{ actor: "a1", type: "defend" }], mid);
    // 敵: 60 × 60 ÷ 80 × 0.7 = 31.5 → 防御 15
    expect(s.fighters.find((f) => f.key === "a1")?.hp).toBe(85);
  });

  it("回復", () => {
    const s = runTurn(battle([ally(1, { skillIds: [3], hp: 10 })], [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })]), [{ actor: "a1", type: "skill", skillId: 3, target: "a1" }], mid);
    // 30 回復 → 40、敵の攻撃は 1
    expect(s.fighters.find((f) => f.key === "a1")?.hp).toBe(39);
  });

  it("倒れたらスタンバイが入り、全員倒れたら負け", () => {
    const strong = enemy(1, { stats: stats({ atk: 500, spd: 99 }) });
    let s = battle([ally(1), ally(5)], [strong]);
    s = runTurn(s, [{ actor: "a1", type: "defend" }], mid);
    expect(s.fighters.find((f) => f.key === "a5")?.onField).toBe(true);
    expect(s.result).toBeNull();
    s = runTurn(s, [{ actor: "a5", type: "defend" }], mid);
    expect(s.result).toBe("lost");
  });

  it("敵を全員倒すと勝ち", () => {
    const s = runTurn(battle([ally(1, { stats: stats({ atk: 999 }) })], [enemy(1)]), [{ actor: "a1", type: "fight" }], mid);
    expect(s.result).toBe("won");
  });

  it("逃げる: その場で戦闘が終わり、元の状態は変えない", () => {
    const before = battle([ally(1)], [enemy(1)]);
    const s = fleeBattle(before);
    expect(s.result).toBe("fled");
    expect(s.turn).toBe(before.turn + 1);
    expect(s.log.at(-1)).toContain("探索をあきらめた。");
    expect(before.result).toBeNull();
    expect(() => fleeBattle(s)).toThrow("すでに終わっています");
  });

  it("交代", () => {
    const s = runTurn(battle([ally(1), ally(5)], [enemy(1)]), [{ actor: "a1", type: "switch", with: "a5" }], mid);
    expect(s.fighters.find((f) => f.key === "a5")?.onField).toBe(true);
    expect(s.fighters.find((f) => f.key === "a1")?.onField).toBe(false);
  });

  it("アイテムは 1 ターンに 1 回まで。倍率は戦闘中ずっと残る", () => {
    const s0 = battle([ally(1), ally(2)], [enemy(1)]);
    const item = { type: "item" as const, itemId: 1, itemName: "なかまの鈴", effect: { kind: "recruit_boost" as const, multiplier: 2 }, target: "e1" };
    expect(() => runTurn(s0, [{ actor: "a1", ...item }, { actor: "a2", ...item }], mid)).toThrow();
    let s = runTurn(s0, [{ actor: "a1", ...item }, { actor: "a2", type: "defend" }], mid);
    s = runTurn(s, [{ actor: "a1", ...item }, { actor: "a2", type: "defend" }], mid);
    expect(s.itemBoosts.e1).toEqual([2, 2]);
  });

  describe("アイテムの効果", () => {
    const use = (effect: ItemEffect, target?: string) => ({ actor: "a1", type: "item" as const, itemId: 9, itemName: "テスト", effect, target });

    it("HP 回復: 固定値 / 最大 HP の割合。最大を超えない", () => {
      const hurt = battle([ally(1, { hp: 10 }), ally(2, { hp: 50 })], [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })]);
      let s = runTurn(hurt, [use({ kind: "heal_hp", amount: 30, mode: "fixed", target: "one" }, "a1"), { actor: "a2", type: "defend" }], mid);
      const healed = s.events!.at(-1)!.flatMap((g) => g.effects).find((e) => e.kind === "heal");
    expect(healed && "amount" in healed ? healed.amount : 0).toBe(30); // 賢さ 50 → 30
      s = runTurn(hurt, [use({ kind: "heal_hp", amount: 80, mode: "percent", target: "all" }), { actor: "a2", type: "defend" }], mid);
      expect(s.fighters.find((f) => f.key === "a1")!.hp).toBe(90);
      // a2 は満タンまで回復したあと、敵の攻撃（最低 1）を受ける
      const heals = s.events!.at(-1)!.flatMap((g) => g.effects).filter((e) => e.kind === "heal");
      expect(heals).toEqual([
        { kind: "heal", target: "a1", amount: 80, hp: 90 },
        { kind: "heal", target: "a2", amount: 50, hp: 100 },
      ]);
    });

    it("MP 回復", () => {
      const s = runTurn(battle([ally(1, { mp: 5 })], [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })]), [use({ kind: "heal_mp", amount: 20, mode: "fixed", target: "one" }, "a1")], mid);
      expect(s.fighters.find((f) => f.key === "a1")!.mp).toBe(25);
    });

    it("ステータスアップ: 段階分だけ上がり、決めたターン数で切れる。ダウンと打ち消し合う", () => {
      const s0 = battle([ally(1)], [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })]);
      let s = runTurn(s0, [use({ kind: "stat_up", stat: "atk", stages: 2, turns: 2, target: "one" }, "a1")], mid);
      const a1 = () => s.fighters.find((f) => f.key === "a1")!;
      expect(a1().ups?.atk).toEqual({ stages: 2, turns: 1 });
      expect(effectiveStat(a1(), "atk")).toBe(70); // 50 × 140%
      a1().downs.atk = 1;
      expect(effectiveStat(a1(), "atk")).toBe(60); // 50 × 120%
      s = runTurn(s, [{ actor: "a1", type: "defend" }], mid);
      expect(a1().ups?.atk).toBeUndefined();
      expect(s.log.at(-1)!.some((l) => l.includes("攻撃アップが切れた"))).toBe(true);
    });

    it("ステータスアップは最大 4 段階", () => {
      let s = battle([ally(1)], [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })]);
      for (let i = 0; i < 3; i++) s = runTurn(s, [use({ kind: "stat_up", stat: "def", stages: 2, turns: 5, target: "one" }, "a1")], mid);
      expect(s.fighters.find((f) => f.key === "a1")!.ups?.def?.stages).toBe(4);
    });

    it("状態異常の解除: ステータスダウンが 0 に戻る", () => {
      const s0 = battle([ally(1)], [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })]);
      s0.fighters[0].downs = { atk: 2, def: 1, int: 0, spd: 3 };
      const s = runTurn(s0, [use({ kind: "cure", target: "one" }, "a1")], mid);
      expect(s.fighters[0].downs).toEqual({ atk: 0, def: 0, int: 0, spd: 0 });
    });

    it("味方 1 体の効果は、場の味方を選ぶ必要がある", () => {
      const s0 = battle([ally(1)], [enemy(1)]);
      expect(() => runTurn(s0, [use({ kind: "cure", target: "one" })], mid)).toThrow("対象");
      expect(() => runTurn(s0, [use({ kind: "cure", target: "one" }, "e1")], mid)).toThrow("対象");
      expect(() => runTurn(s0, [{ actor: "a1", type: "item", itemId: 9, target: "a1" }], mid)).toThrow("効果");
    });
  });

  describe("特技のステータスアップ・デバフ解除", () => {
    const pumpUp: SkillDef = {
      id: 7, name: "ちからため", category: "support", attack_stat: "atk", defense_stat: "def", power: 0, mp_cost: 0,
      target: "self", accuracy: 100, element_id: null, effects: [],
      buffs: [{ kind: "stat_up", stat: "atk", percent: 60, turnsMin: 2, turnsMax: 4, chance: 100 }],
    };
    const clear: SkillDef = {
      id: 8, name: "きあい", category: "support", attack_stat: "atk", defense_stat: "def", power: 0, mp_cost: 0,
      target: "self", accuracy: 100, element_id: null, effects: [],
      buffs: [{ kind: "cure", stats: ["atk", "spd"], chance: 100 }],
    };
    const make = (o: Partial<FighterInput> = {}) =>
      createBattle({ allies: [ally(1, { skillIds: [7, 8], ...o })], enemies: [enemy(1, { stats: stats({ hp: 9999, atk: 0, spd: 1 }) })], skills: [pumpUp, clear], statusEffects: effects, boss: false });
    const use = (st: ReturnType<typeof make>, id: number, random = mid) => runTurn(st, [{ actor: "a1", type: "skill", skillId: id }], random);
    const a1 = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "a1")!;

    it("% で上がり、ターン数は範囲からランダム。重ねると足し算で上限まで", () => {
      const s1 = use(make(), 7, () => 0.5); // ターン: 2 + floor(0.5 × 3) = 3。このターンの終わりに 1 減る
      expect(a1(s1).buffs?.atk).toEqual({ percent: 60, turns: 2 });
      expect(effectiveStat(a1(s1), "atk")).toBe(80); // 50 × 160%
      const s2 = use(s1, 7, () => 0);
      expect(a1(s2).buffs?.atk?.percent).toBe(100); // 60 + 60 → 上限 100
      expect(a1(s2).buffs?.atk?.turns).toBe(1); // 長い方（2）から 1 減る
      const s3 = runTurn(s2, [{ actor: "a1", type: "defend" }], mid);
      expect(a1(s3).buffs?.atk).toBeUndefined();
      expect(s3.log[2].join()).toContain("アップ（特技）が切れた");
    });

    it("ダウンと差し引きされる", () => {
      const s1 = make();
      a1(s1).downs.atk = 2;
      const s2 = use(s1, 7);
      expect(effectiveStat(a1(s2), "atk")).toBe(Math.floor(50 * 1.2)); // 100 − 40 + 60
    });

    it("デバフ解除は選んだステータスだけ戻す", () => {
      const s1 = make();
      Object.assign(a1(s1).downs, { atk: 2, def: 1, spd: 3 });
      const s2 = use(s1, 8);
      expect(a1(s2).downs).toEqual({ atk: 0, def: 1, int: 0, spd: 0 });
      expect(s2.log[0].join()).toContain("攻撃ダウン・素早さダウンが治った");
    });

    it("確率でかからないこともある", () => {
      const s1 = createBattle({
        allies: [ally(1, { skillIds: [7] })], enemies: [enemy(1)],
        skills: [{ ...pumpUp, buffs: [{ ...(pumpUp.buffs![0] as Extract<NonNullable<SkillDef["buffs"]>[number], { kind: "stat_up" }>), chance: 0 }] }],
        statusEffects: effects, boss: false,
      });
      const s2 = runTurn(s1, [{ actor: "a1", type: "skill", skillId: 7 }], mid);
      expect(a1(s2).buffs?.atk).toBeUndefined();
    });

    it("自動の行動: ダウンしていればデバフ解除を選ぶ", () => {
      const s1 = make({ skillIds: [8] });
      expect(autoCommand(s1, a1(s1))).toMatchObject({ type: "fight" });
      Object.assign(a1(s1).downs, { atk: 4 });
      expect(autoCommand(s1, a1(s1))).toMatchObject({ type: "skill", skillId: 8 });
    });
  });

  describe("パッシブ特技の効果", () => {
    it("消費 MP が減り、威力が上がる", () => {
      const mods = [
        { kind: "mp" as const, mode: "percent" as const, value: 50, elementId: 1 },
        { kind: "power" as const, mode: "percent" as const, value: 100, skillId: 1 },
      ];
      const plain = runTurn(battle([ally(1, { skillIds: [1] })], [enemy(1)]), [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
      const boosted = runTurn(
        battle([ally(1, { skillIds: [1], skillMods: mods })], [enemy(1)]),
        [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }],
        mid,
      );
      const a = (st: typeof plain) => st.fighters.find((f) => f.key === "a1")!;
      const e = (st: typeof plain) => st.fighters.find((f) => f.key === "e1")!;
      expect(a(plain).mp).toBe(40);
      expect(a(boosted).mp).toBe(45);
      expect(100 - e(boosted).hp).toBeGreaterThan(100 - e(plain).hp);
    });

    it("威力の変化は、攻撃と防御から出したダメージの最後にかかる", () => {
      const hp = (value: number) =>
        runTurn(
          battle([ally(1, { skillMods: [{ kind: "power", mode: "percent", value, category: "fight" }] })], [enemy(1)]),
          [{ actor: "a1", type: "fight", target: "e1" }],
          mid,
        ).fighters.find((f) => f.key === "e1")!.hp;
      expect(100 - hp(0)).toBe(25);
      expect(100 - hp(-60)).toBe(10); // 25 × 0.4
      expect(100 - hp(50)).toBe(37); // 25 × 1.5
    });

    it("被ダメージ減少は、受けるダメージの最後にかかる", () => {
      const hp = (damageTaken?: number) =>
        runTurn(battle([ally(1)], [enemy(1, { damageTaken })]), [{ actor: "a1", type: "fight", target: "e1" }], mid).fighters.find((f) => f.key === "e1")!.hp;
      expect(100 - hp()).toBe(25);
      expect(100 - hp(0.7)).toBe(17); // 25 × 0.7
      expect(100 - hp(1.5)).toBe(37);
    });

    it("パッシブ特技は使えない（場の特技の一覧に入っていない）", () => {
      expect(() => runTurn(battle([ally(1, { passiveSkillIds: [2] })], [enemy(1)]), [{ actor: "a1", type: "skill", skillId: 2 }], mid)).toThrow();
    });

    it("複数回行動: 最小回数のあと確率で追加。2 回目からは自動で行動する", () => {
      const twice = runTurn(
        battle([ally(1, { multiAction: { min: 2, max: 2, chance: 0 } })], [enemy(1)]),
        [{ actor: "a1", type: "fight", target: "e1" }],
        mid,
      );
      expect(twice.fighters.find((f) => f.key === "e1")!.hp).toBe(50); // 25 × 2
      expect(twice.log[0].join()).toContain("追加行動");
      const chain = (chance: number) =>
        runTurn(battle([ally(1, { multiAction: { min: 1, max: 3, chance } })], [enemy(1, { stats: stats({ hp: 500, spd: 1 }) })]), [], mid)
          .fighters.find((f) => f.key === "e1")!.hp;
      expect(chain(100)).toBe(500 - 25 * 3);
      expect(chain(0)).toBe(500 - 25);
    });

    it("複数回行動: 防御した番は防御だけで終わる", () => {
      const r = runTurn(
        battle([ally(1, { multiAction: { min: 3, max: 3, chance: 0 } })], [enemy(1, { stats: stats({ hp: 500, spd: 1 }) })]),
        [{ actor: "a1", type: "defend" }],
        mid,
      );
      expect(r.fighters.find((f) => f.key === "e1")!.hp).toBe(500);
      expect(r.log[0].join()).not.toContain("追加行動");
    });

    it("複数回ヒット: 同じ相手に何回も当たり、倒れたら止まる", () => {
      const hits = (min: number) => [{ kind: "hits" as const, mode: "percent" as const, value: 0, min, max: min }];
      const two = runTurn(battle([ally(1, { skillMods: hits(2) })], [enemy(1)]), [{ actor: "a1", type: "fight", target: "e1" }], mid);
      expect(two.fighters.find((f) => f.key === "e1")!.hp).toBe(50);
      expect(two.log[0].join()).toContain("2 回連続");
      const five = runTurn(battle([ally(1, { skillMods: hits(5) })], [enemy(1)]), [{ actor: "a1", type: "fight", target: "e1" }], mid);
      // 25 × 4 = 100 で倒れ、5 回目はない
      expect(five.events![0][0].effects.filter((e) => e.kind === "damage")).toHaveLength(4);
      // 対象が別の特技なら「戦う」は 1 回
      const other = runTurn(
        battle([ally(1, { skillMods: [{ ...hits(2)[0], skillId: 1 }] })], [enemy(1)]),
        [{ actor: "a1", type: "fight", target: "e1" }],
        mid,
      );
      expect(other.fighters.find((f) => f.key === "e1")!.hp).toBe(75);
    });

    it("特技ごとのヒット数。パッシブの複数回ヒットとは掛け算（特技のヒット数だけを使う設定もできる）", () => {
      const twice: SkillDef = { ...fire, id: 9, name: "にどげり", attack_stat: "atk", defense_stat: "def", power: 100, element_id: null, hits: { min: 2, max: 2, chance: 0 } };
      const make = (o: Partial<FighterInput> = {}) =>
        createBattle({ allies: [ally(1, { skillIds: [9], ...o })], enemies: [enemy(1, { stats: stats({ hp: 999 }) })], skills: [twice], statusEffects: effects, boss: false });
      const hp = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "e1")!.hp;
      expect(999 - hp(runTurn(make(), [{ actor: "a1", type: "skill", skillId: 9, target: "e1" }], mid))).toBe(50); // 25 × 2
      const passive = make({ skillMods: [{ kind: "hits", mode: "percent", value: 0, min: 3, max: 3 }] });
      expect(999 - hp(runTurn(passive, [{ actor: "a1", type: "skill", skillId: 9, target: "e1" }], mid))).toBe(150); // 2 × 3 = 6 回
      const only = createBattle({
        allies: [ally(1, { skillIds: [9], skillMods: [{ kind: "hits", mode: "percent", value: 0, min: 3, max: 3 }] })],
        enemies: [enemy(1, { stats: stats({ hp: 999 }) })],
        skills: [{ ...twice, hitsOnly: true }],
        statusEffects: effects,
        boss: false,
      });
      expect(999 - hp(runTurn(only, [{ actor: "a1", type: "skill", skillId: 9, target: "e1" }], mid))).toBe(50); // 特技の 2 回だけ
    });

    it("自動の行動は、効果的な特技と相手を選ぶ", () => {
      // 弱点を突ける ひのこ（35 × 2 = 70）を、戦う（40）より選ぶ
      const s1 = battle([ally(1, { skillIds: [1] })], [enemy(1), enemy(2, { elementResist: { "1": "weak" } })]);
      expect(autoCommand(s1, s1.fighters[0])).toMatchObject({ type: "skill", skillId: 1, target: "e2" });
      // 攻撃が通らない相手なら、傷ついた味方を回復する
      const s2 = battle([ally(1, { skillIds: [3] }), ally(2, { hp: 20 })], [enemy(1, { stats: stats({ def: 200 }) })]);
      expect(autoCommand(s2, s2.fighters[0])).toMatchObject({ type: "skill", skillId: 3, target: "a2" });
      // 倒せそうな相手には、ステータスダウンより攻撃でとどめを刺す
      const s4 = battle([ally(1, { skillIds: [2] })], [enemy(1, { hp: 10 })]);
      expect(autoCommand(s4, s4.fighters[0])).toMatchObject({ type: "fight", target: "e1" });
      const s5 = battle([ally(1, { skillIds: [2] })], [enemy(1, { stats: stats({ hp: 1000 }) })]);
      expect(autoCommand(s5, s5.fighters[0])).toMatchObject({ type: "skill", skillId: 2 });
      // MP が足りない特技は選ばない
      const s3 = battle([ally(1, { skillIds: [1], mp: 0 })], [enemy(1, { elementResist: { "1": "weak" } })]);
      expect(autoCommand(s3, s3.fighters[0])).toMatchObject({ type: "fight" });
    });

    it("経験値の倍率は本人だけ", () => {
      const s = battle([ally(1, { expRate: 2 }), ally(2)], [enemy(1, { stats: stats({ hp: 1 }) })]);
      s.fighters.find((f) => f.key === "e1")!.fainted = true;
      const exp = battleExp(s);
      expect(exp[0].amount).toBe(exp[1].amount * 2);
    });
  });

  it("使えない特技はエラー", () => {
    expect(() => runTurn(battle([ally(1)], [enemy(1)]), [{ actor: "a1", type: "skill", skillId: 1 }], mid)).toThrow();
  });

  it("MP が足りなければ失敗する", () => {
    const s = runTurn(battle([ally(1, { skillIds: [1], mp: 0 })], [enemy(1)]), [{ actor: "a1", type: "skill", skillId: 1 }], mid);
    expect(s.fighters.find((f) => f.key === "e1")?.hp).toBe(100);
    expect(s.log[0].join()).toContain("MP が足りない");
  });
});

describe("battleExp / partyState", () => {
  it("経験値: 25 × 1.08^(Lv-1) × ランク係数 × 種族の倍率。場の味方は全員が全額、スタンバイは半分", () => {
    const s = battle([ally(1), ally(2), ally(5)], [enemy(1, { level: 1, rank: "E", expMultiplier: 10 }), enemy(2, { level: 2, rank: "E" })]);
    // 25 × 0.8 × 10 = 200、25 × 1.08 × 0.8 = 21.6 → 合計 221
    expect(battleExp(s)).toEqual([
      { monster_id: "m1", amount: 221 },
      { monster_id: "m2", amount: 221 },
      { monster_id: "m5", amount: 110 },
    ]);
  });
  it("近いレベルの敵 2 体なら、Lv1 桁は 1〜2 回、Lv30 で 3 回以内にレベルが上がる（C ランクの味方 / E ランクの敵）", () => {
    for (const level of [1, 5, 9, 30]) {
      const gain = 2 * enemyExp({ level, rank: "E", expMultiplier: 1 });
      const battles = expToNext(level, "C") / gain;
      expect(battles).toBeLessThanOrEqual(level < 10 ? 2 : 3);
    }
  });
  it("HP・MP を持ち越す", () => {
    const s = battle([ally(1, { hp: 30, mp: 5 })], [enemy(1)]);
    expect(partyState(s)).toEqual({ m1: { hp: 30, mp: 5 } });
  });
});

describe("演出用の記録（events）", () => {
  it("行動ごとに、行動したモンスター・技の名前・ダメージと残り HP を記録する", () => {
    const s = runTurn(battle([ally(1, { skillIds: [1] })], [enemy(1, { elementResist: { "1": "weak" } })]), [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
    const groups = s.events![0];
    const mine = groups.find((g) => g.actor === "a1")!;
    expect(mine.label).toBe("ひのこ");
    expect(mine.effects).toContainEqual({ kind: "mp", target: "a1", mp: 40 });
    expect(mine.effects).toContainEqual(expect.objectContaining({ kind: "damage", target: "e1", amount: 36, hp: 64, level: "weak" }));
  });
  it("反射されたダメージは via: reflected、倒れたら faint、スタンバイが入ったら enter", () => {
    const strong = ally(1, { skillIds: [1], hp: 1 });
    const s = runTurn(battle([strong, ally(5)], [enemy(1, { elementResist: { "1": "reflect" } })]), [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
    const effects = s.events![0].flatMap((g) => g.effects);
    expect(effects).toContainEqual({ kind: "reflect", target: "e1" });
    expect(effects).toContainEqual(expect.objectContaining({ kind: "damage", target: "a1", via: "reflected", hp: 0 }));
    expect(effects).toContainEqual({ kind: "faint", target: "a1" });
    expect(effects).toContainEqual({ kind: "enter", target: "a5", replaces: ["a1"] });
  });
  it("ステータスダウン・防御も記録する", () => {
    const s = runTurn(battle([ally(1, { skillIds: [2] }), ally(2)], [enemy(1)]), [{ actor: "a1", type: "skill", skillId: 2 }, { actor: "a2", type: "defend" }], mid);
    const effects = s.events![0].flatMap((g) => g.effects);
    expect(effects).toContainEqual({ kind: "down", target: "e1", stat: "atk", stages: 1, changed: true });
    expect(effects).toContainEqual({ kind: "defend", target: "a2" });
  });
});

describe("サイズ（場に出られるのはサイズの合計 4 まで）", () => {
  const onField = (st: ReturnType<typeof battle>) => st.fighters.filter((f) => f.side === "ally" && f.onField).map((f) => f.key);
  const kill = (st: ReturnType<typeof battle>, key: string) => {
    const f = st.fighters.find((x) => x.key === key)!;
    f.hp = 1;
    f.stats = { ...f.stats, def: 0 };
  };
  const strongFoe = () => enemy(1, { stats: stats({ hp: 99999, atk: 500, spd: 99 }) });

  it("最初はバトルメンバーだけ。スタンバイは空きがあっても入らない", () => {
    const st = battle([ally(1, { size: 2 }), ally(5, { size: 1 })], [enemy(1)]);
    expect(onField(st)).toEqual(["a1"]);
  });

  it("サイズ 2 が倒れたら、サイズ 1 のスタンバイが 2 体入る", () => {
    const st = battle([ally(1, { size: 2 }), ally(2, { size: 2 }), ally(5), ally(6)], [strongFoe()]);
    kill(st, "a1");
    const next = runTurn(st, [{ actor: "a2", type: "defend" }], () => 0); // 敵は a1 を狙う
    expect(onField(next).sort()).toEqual(["a2", "a5", "a6"]);
  });

  it("サイズ 1 が 2 体倒れたら、サイズ 2 のスタンバイが入れる", () => {
    const st = battle([ally(1), ally(2), ally(3), ally(4), ally(5, { size: 2 })], [strongFoe()]);
    kill(st, "a1");
    const t1 = runTurn(st, [], () => 0);
    expect(onField(t1)).not.toContain("a5");
    kill(t1, "a2");
    const t2 = runTurn(t1, [], () => 0);
    expect(onField(t2)).toContain("a5");
  });

  it("交代は場に収まる相手だけ", () => {
    const st = battle([ally(1, { size: 3 }), ally(2), ally(5, { size: 2 })], [enemy(1)]);
    expect(() => runTurn(st, [{ actor: "a2", type: "switch", with: "a5" }], mid)).toThrow("入りきりません");
    const t = runTurn(st, [{ actor: "a1", type: "switch", with: "a5" }], mid);
    expect(onField(t).sort()).toEqual(["a2", "a5"]);
  });
});

describe("入れ替え（戦闘を止めて並べ替える）", () => {
  const onField = (st: ReturnType<typeof battle>) =>
    st.fighters.filter((f) => f.side === "ally" && f.onField).sort((a, b) => a.pos! - b.pos!).map((f) => `${f.key}@${f.pos}`);

  it("サイズ 1 の 2 体を下げて、サイズ 2 のスタンバイを入れる。下がったモンスターは行動せず、入ったモンスターは行動する", () => {
    const st = battle([ally(1), ally(2), ally(3), ally(4), ally(5, { size: 2 })], [enemy(1)]);
    const t = runTurn(
      st,
      [
        { actor: "lineup", type: "lineup", field: [{ key: "a1", pos: 1 }, { key: "a5", pos: 2 }, { key: "a4", pos: 4 }] },
        { actor: "a2", type: "fight", target: "e1" },
        { actor: "a1", type: "defend" },
        { actor: "a5", type: "fight", target: "e1" },
      ],
      mid,
    );
    expect(onField(t)).toEqual(["a1@1", "a5@2", "a4@4"]);
    const effects = t.events![0].flatMap((g) => g.effects);
    expect(effects[0]).toEqual({ kind: "lineup", field: [{ key: "a1", pos: 1 }, { key: "a5", pos: 2 }, { key: "a4", pos: 4 }], out: ["a2", "a3"], in: ["a5"] });
    // a2（下がった）は攻撃しない。a1 は防御、a4 は「戦う」（足りないぶん）
    expect(effects.some((e) => e.kind === "defend" && e.target === "a1")).toBe(true);
    expect(t.log[0]).toContain("味方2・味方3 が下がった。");
    // 入った a5 もそのターンに行動する（コマンドがなければ「戦う」）。a4 と a5 の 2 回攻撃
    expect(effects.filter((e) => e.kind === "damage" && e.target === "e1")).toHaveLength(2);
  });

  it("並びだけを入れ替えられる。倒れた味方の補充はその位置に入る", () => {
    const st = battle([ally(1), ally(2), ally(5)], [enemy(1)]);
    const t = runTurn(st, [{ actor: "lineup", type: "lineup", field: [{ key: "a2", pos: 1 }, { key: "a1", pos: 3 }] }], mid);
    expect(onField(t)).toEqual(["a2@1", "a1@3"]);
    expect(t.log[0]).toContain("並びを入れ替えた。");
    // 右の a1 が倒れたら、a5 はその位置（3）に入る
    const a1 = t.fighters.find((f) => f.key === "a1")!;
    a1.hp = 1;
    a1.stats = { ...a1.stats, def: 0 };
    t.fighters.find((f) => f.key === "a2")!.stats.def = 99999;
    const e1 = t.fighters.find((f) => f.key === "e1")!;
    e1.stats = { ...e1.stats, atk: 500, spd: 99 };
    const t2 = runTurn(t, [{ actor: "a2", type: "defend" }], () => 0); // 敵は a1 を狙う
    expect(t2.fighters.find((f) => f.key === "a1")!.fainted).toBe(true);
    expect(onField(t2)).toEqual(["a2@1", "a5@3"]);
  });

  it("はみ出し・重なり・だれもいない並びはできない", () => {
    const st = battle([ally(1), ally(2), ally(5, { size: 2 })], [enemy(1)]);
    const lineup = (field: { key: string; pos: number }[]) => () => runTurn(st, [{ actor: "lineup", type: "lineup", field }], mid);
    expect(lineup([{ key: "a5", pos: 4 }])).toThrow("はみ出します");
    expect(lineup([{ key: "a5", pos: 1 }, { key: "a1", pos: 2 }])).toThrow("重なっています");
    expect(lineup([])).toThrow("だれもいなく");
    expect(lineup([{ key: "e1", pos: 1 }])).toThrow("入れ替えできない");
  });

  it("行動を選べない（眠り）場のモンスターも、入れ替えで下げたり動かしたりできる（入れ替えはプレイヤーが直接行う）", () => {
    const st = createBattle({
      allies: [ally(1), ally(2), ally(5)],
      enemies: [enemy(1)],
      skills: [fire],
      statusEffects: [...effects, { id: 25, name: "眠り", effect_type: "sleep", turnsMin: 3, turnsMax: 3, chance: 0 }],
      boss: false,
    });
    st.fighters.find((f) => f.key === "a1")!.ailments = { "25": { turns: 3, name: "眠り" } };
    const lineup = (field: { key: string; pos: number }[]) => () => runTurn(st, [{ actor: "lineup", type: "lineup", field }], mid);
    // 眠っている a1 を下げて、スタンバイの a5 を出す（眠りはスタンバイでも残る）
    const out = lineup([{ key: "a5", pos: 1 }, { key: "a2", pos: 2 }])();
    expect(out.fighters.filter((f) => f.onField && f.side === "ally").map((f) => f.key).sort()).toEqual(["a2", "a5"]);
    expect(out.fighters.find((f) => f.key === "a1")!.ailments?.["25"]).toBeTruthy();
    // 眠っている a1 の位置を動かす
    const moved = lineup([{ key: "a1", pos: 2 }, { key: "a2", pos: 1 }])();
    expect(onField(moved)).toEqual(["a2@1", "a1@2"]);
  });

  it("対戦: 相手側も入れ替えできる", () => {
    const st = createBattle({
      allies: [ally(1)],
      enemies: [enemy(1, { key: "b1", monsterId: "n1" }), enemy(5, { key: "b5", slot: 5, monsterId: "n5" })],
      skills: [fire],
      statusEffects: effects,
      boss: false,
      pvp: true,
    });
    const t = runTurn(st, [{ actor: "a1", type: "defend" }], mid, [{ actor: "lineup", type: "lineup", field: [{ key: "b5", pos: 2 }] }]);
    expect(t.fighters.filter((f) => f.side === "enemy" && f.onField).map((f) => `${f.key}@${f.pos}`)).toEqual(["b5@2"]);
  });
});

describe("対戦（闘技場）", () => {
  const foe = (slot: number, o: Partial<FighterInput> = {}) => enemy(slot, { key: `b${slot}`, slot, monsterId: `n${slot}`, ...o });
  const pvp = (allies: FighterInput[], enemies: FighterInput[]) =>
    createBattle({ allies, enemies, skills: [fire, weaken, heal], statusEffects: effects, boss: false, pvp: true });

  it("相手側もバトルメンバーとスタンバイに分かれ、倒れたらスタンバイが入る", () => {
    const st = pvp([ally(1, { stats: stats({ atk: 999, spd: 99 }) })], [foe(1, { hp: 1 }), foe(5)]);
    expect(st.fighters.filter((f) => f.side === "enemy" && f.onField).map((f) => f.key)).toEqual(["b1"]);
    const next = runTurn(st, [{ actor: "a1", type: "fight", target: "b1" }], mid, [{ actor: "b1", type: "defend" }]);
    expect(next.fighters.find((f) => f.key === "b5")!.onField).toBe(true);
    expect(next.result).toBeNull();
  });

  it("相手側のコマンドで動く（交代できる）。アイテムは使えない", () => {
    const st = pvp([ally(1)], [foe(1), foe(5)]);
    const next = runTurn(st, [{ actor: "a1", type: "defend" }], mid, [{ actor: "b1", type: "switch", with: "b5" }]);
    expect(next.fighters.find((f) => f.key === "b5")!.onField).toBe(true);
    expect(() =>
      runTurn(st, [{ actor: "a1", type: "item", itemId: 1, effect: { kind: "cure", target: "all" } }], mid, []),
    ).toThrow("アイテム");
  });

  it("相手のコマンドを省略すると AI が動かす（登録パーティとの対戦）", () => {
    // 弱点を突ける ひのこ を持つ相手は、それを使ってくる
    const st = pvp([ally(1, { elementResist: { "1": "weak" } })], [foe(1, { skillIds: [1], stats: stats({ spd: 99 }) })]);
    const next = runTurn(st, [{ actor: "a1", type: "defend" }], mid);
    expect(next.log[0].join()).toContain("ひのこ");
  });

  it("降参したらその場で負け。相手側から見ると左右と勝ち負けが入れ替わる", () => {
    const st = pvp([ally(1)], [foe(1)]);
    const gave = surrenderBattle(st, "enemy", "ゲスト");
    expect(gave.result).toBe("won");
    const guestView = mirrorBattle(gave);
    expect(guestView.result).toBe("lost");
    expect(guestView.fighters.find((f) => f.key === "b1")!.side).toBe("ally");
  });
});

describe("作戦とオートスイッチ（自動の行動）", () => {
  const big = () => enemy(1, { stats: stats({ hp: 5000 }) });
  const make = (o: Partial<FighterInput>, foes = [big()], allies: FighterInput[] = []) =>
    createBattle({ allies: [ally(1, o), ...allies], enemies: foes, skills: [fire, weaken, heal], statusEffects: effects, boss: false });
  const pick = (st: ReturnType<typeof make>) => autoCommand(st, st.fighters[0]);

  it("なんかがんばれ: 長引きそうな相手にはステータスダウン、ガンガンいこうぜ: 攻撃", () => {
    expect(pick(make({ skillIds: [2] }))).toMatchObject({ type: "skill", skillId: 2 });
    expect(pick(make({ skillIds: [2], tactic: "aggressive" }))).toMatchObject({ type: "fight" });
  });

  it("せんりょくけずれ: ステータスを下げる特技を優先", () => {
    // 弱点を突ける ひのこ より、にらみつける
    const foes = [enemy(1, { elementResist: { "1": "weak" }, hp: 60 })];
    expect(pick(make({ skillIds: [1, 2] }, foes))).toMatchObject({ skillId: 1 });
    expect(pick(make({ skillIds: [1, 2], tactic: "weaken" }, foes))).toMatchObject({ skillId: 2 });
  });

  it("いのちだいじに: 味方の HP が 8 割を下回ったら回復", () => {
    const hurt = [ally(2, { hp: 40 })];
    // ふだんは、回復（30）より攻撃（防御 0 の相手に 35）
    expect(pick(make({ skillIds: [3] }, [enemy(1, { stats: stats({ def: 0, spd: 1 }) })], hurt))).toMatchObject({ type: "fight" });
    expect(pick(make({ skillIds: [3], tactic: "careful" }, [enemy(1)], hurt))).toMatchObject({ skillId: 3, target: "a2" });
    expect(pick(make({ skillIds: [3], tactic: "careful" }, [enemy(1)], [ally(2, { hp: 75 })]))).toMatchObject({ skillId: 3, target: "a2" });
    // 8 割以上なら、ふだんどおり
    expect(pick(make({ skillIds: [3], tactic: "careful" }, [enemy(1)], [ally(2, { hp: 80 })]))).toMatchObject({ type: "fight" });
  });

  it("とくぎつかうな・MPつかうな・オートスイッチ", () => {
    const weakFoe = [enemy(1, { elementResist: { "1": "weak" } })];
    expect(pick(make({ skillIds: [1] }, weakFoe))).toMatchObject({ skillId: 1 });
    expect(pick(make({ skillIds: [1], tactic: "no_skills" }, weakFoe))).toMatchObject({ type: "fight" });
    expect(pick(make({ skillIds: [1], tactic: "no_mp" }, weakFoe))).toMatchObject({ type: "fight" }); // ひのこは MP 10
    expect(pick(make({ skillIds: [2], tactic: "no_mp" }))).toMatchObject({ skillId: 2 }); // にらみつけるは MP 0
    expect(pick(make({ skillIds: [1], autoOff: [1] }, weakFoe))).toMatchObject({ type: "fight" });
  });

  it("オートスイッチ「よく使う」: 少し劣る特技でも、倍くらい選びやすい", () => {
    const foes = [enemy(1, { elementResist: { "1": "weak" }, hp: 60 })];
    expect(pick(make({ skillIds: [1, 2] }, foes))).toMatchObject({ skillId: 1 });
    expect(pick(make({ skillIds: [1, 2], autoFavor: [2] }, foes))).toMatchObject({ skillId: 2 });
    expect(pick(make({ skillIds: [1, 2], autoFavor: [1] }, foes))).toMatchObject({ skillId: 1 });
  });
});

describe("戦闘中にまとめて切り替えた作戦", () => {
  it("コマンドの作戦が、複数回行動の 2 回目からに使われる", () => {
    const st = createBattle({
      allies: [ally(1, { skillIds: [2], multiAction: { min: 2, max: 2, chance: 0 } })],
      enemies: [enemy(1, { stats: stats({ hp: 5000 }) })],
      skills: [fire, weaken, heal],
      statusEffects: effects,
      boss: false,
    });
    // なんかがんばれ: 2 回目は にらみつける / とくぎつかうな: 2 回目も「戦う」
    expect(runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid).log[0].join()).toContain("にらみつける");
    expect(runTurn(st, [{ actor: "a1", type: "fight", target: "e1", tactic: "no_skills" }], mid).log[0].join()).not.toContain("にらみつける");
  });
});

describe("回避率と会心率", () => {
  const strike: SkillDef = { ...fire, id: 11, name: "きりさく", attack_stat: "atk", defense_stat: "def", power: 100, element_id: null, critRate: 100 };
  const make = (a: Partial<FighterInput> = {}, e: Partial<FighterInput> = {}) =>
    createBattle({ allies: [ally(1, { skillIds: [11], ...a })], enemies: [enemy(1, { stats: stats({ hp: 999 }), ...e })], skills: [strike], statusEffects: effects, boss: false });
  const log = (st: ReturnType<typeof make>, cmd: Parameters<typeof runTurn>[1]) => runTurn(st, cmd, mid).log[0].join();

  it("回避率のぶん、攻撃が当たりにくくなる", () => {
    // 命中 100 − 回避 60 = 40%。乱数 0.5（50）なので外れる
    expect(log(make({}, { evasion: 60 }), [{ actor: "a1", type: "fight", target: "e1" }])).toContain("当たらなかった");
    expect(log(make({}, { evasion: 40 }), [{ actor: "a1", type: "fight", target: "e1" }])).not.toContain("当たらなかった");
  });

  it("特技の会心率と、パッシブ・装備の会心率", () => {
    expect(log(make(), [{ actor: "a1", type: "skill", skillId: 11, target: "e1" }])).toContain("会心の一撃");
    // 「戦う」は標準 5%。+50 で 55% になり、乱数 0.5（50）なら会心
    expect(log(make(), [{ actor: "a1", type: "fight", target: "e1" }])).not.toContain("会心の一撃");
    const mods = [{ kind: "crit" as const, mode: "percent" as const, value: 50 }];
    expect(log(make({ skillMods: mods }), [{ actor: "a1", type: "fight", target: "e1" }])).toContain("会心の一撃");
  });
});

describe("特技のタイプへの耐性", () => {
  const blow: SkillDef = { ...fire, id: 12, name: "パンチ", attack_stat: "atk", defense_stat: "def", power: 100, element_id: null, typeId: 1 };
  const curse: SkillDef = { ...weaken, id: 13, name: "のろいのおどり", target: "enemy", typeId: 2, effects: [{ status_effect_id: 10, chance: 80 }] };
  const make = (e: Partial<FighterInput>) =>
    createBattle({ allies: [ally(1, { skillIds: [12, 13] })], enemies: [enemy(1, { stats: stats({ hp: 999 }), ...e })], skills: [blow, curse], statusEffects: effects, boss: false });
  const dmg = (e: Partial<FighterInput>) => 999 - runTurn(make(e), [{ actor: "a1", type: "skill", skillId: 12, target: "e1" }], mid).fighters.find((f) => f.key === "e1")!.hp;

  it("耐性があればそのタイプの特技のダメージが減り、無効なら効かない", () => {
    expect(dmg({})).toBe(25);
    expect(dmg({ typeResist: { "1": "resist" } })).toBe(15); // 25 × 0.6
    expect(dmg({ typeResist: { "1": "weak" } })).toBe(50);
    expect(dmg({ typeResist: { "1": "immune" } })).toBe(0);
    expect(dmg({ typeResist: { "2": "immune" } })).toBe(25); // 別のタイプには関係ない
  });

  it("ステータスダウンの付与率も下がる", () => {
    const down = (e: Partial<FighterInput>) =>
      runTurn(make(e), [{ actor: "a1", type: "skill", skillId: 13, target: "e1" }], mid).fighters.find((f) => f.key === "e1")!.downs.atk;
    expect(down({})).toBe(1); // 80% > 乱数 50
    expect(down({ typeResist: { "2": "resist" } })).toBe(0); // 80 × 0.6 = 48% < 50
  });

  it("タイプの吸収・反射は、属性の耐性より優先して等倍で吸収・反射する", () => {
    // 火属性・タイプ 1 の攻撃。敵は火に弱点だが、タイプ 1 を吸収する → 弱点の倍率はかけず、等倍（25）回復
    const fireBlow: SkillDef = { ...blow, id: 14, element_id: 1 };
    const run = (e: Partial<FighterInput>, a: Partial<FighterInput> = {}) => {
      const st = createBattle({
        allies: [ally(1, { skillIds: [14], ...a })],
        enemies: [enemy(1, { stats: stats({ hp: 999 }), hp: 500, ...e })],
        skills: [fireBlow],
        statusEffects: effects,
        boss: false,
      });
      return runTurn(st, [{ actor: "a1", type: "skill", skillId: 14, target: "e1" }], mid);
    };
    const absorbed = run({ elementResist: { "1": "weak" }, typeResist: { "1": "absorb" } });
    expect(absorbed.fighters.find((f) => f.key === "e1")!.hp).toBe(525);
    // 敵の属性が反射でも、タイプが吸収なら吸収
    expect(run({ elementResist: { "1": "reflect" }, typeResist: { "1": "absorb" } }).fighters.find((f) => f.key === "e1")!.hp).toBe(525);
    // タイプが反射: 属性が吸収でも等倍で反射する。跳ね返った先は、ほかの反射と同じく自分の耐性で受ける（火に弱点なら 2 倍）
    const reflected = run({ elementResist: { "1": "absorb" }, typeResist: { "1": "reflect" } }, { elementResist: { "1": "weak" } });
    expect(reflected.fighters.find((f) => f.key === "e1")!.hp).toBe(500);
    expect(reflected.log[0].join()).toContain("跳ね返した");
    expect(reflected.log[0].join()).toContain("味方1 に 50 のダメージ");
  });

  it("タイプが反射なら、状態異常も反射する（吸収なら無効）", () => {
    const res = (e: Partial<FighterInput>) => runTurn(make(e), [{ actor: "a1", type: "skill", skillId: 13, target: "e1" }], mid);
    const reflected = res({ typeResist: { "2": "reflect" } });
    expect(reflected.fighters.find((f) => f.key === "e1")!.downs.atk).toBe(0);
    expect(reflected.fighters.find((f) => f.key === "a1")!.downs.atk).toBe(1);
    const absorbed = res({ typeResist: { "2": "absorb" }, statusResist: { "10": "weak" } });
    expect(absorbed.fighters.find((f) => f.key === "e1")!.downs.atk).toBe(0);
  });
});

describe("新しい状態異常（混乱・毒・封印・麻痺・耐性低下・眠り）", () => {
  const defs: StatusEffectDef[] = [
    ...effects,
    { id: 20, name: "混乱", effect_type: "confusion", chance: 0 },
    { id: 21, name: "毒", effect_type: "poison", turnsMin: 2, turnsMax: 2, value: 10 },
    { id: 22, name: "封印", effect_type: "seal", turnsMin: 2, turnsMax: 2 },
    { id: 23, name: "麻痺", effect_type: "paralysis", turnsMin: 1, turnsMax: 1 },
    { id: 24, name: "耐性ダウン", effect_type: "resist_down", turnsMin: 3, turnsMax: 3, value: 1 },
    { id: 25, name: "眠り", effect_type: "sleep", turnsMin: 3, turnsMax: 3, chance: 100 },
  ];
  // 状態異常をかける特技（必中・ダメージなし）
  const inflict = (id: number, statusId: number): SkillDef => ({
    ...weaken, id, name: `かける${statusId}`, target: "enemy", accuracy: 100, effects: [{ status_effect_id: statusId, chance: 100 }],
  });
  const skills = [fire, heal, ...[20, 21, 22, 23, 24, 25].map((x) => inflict(100 + x, x))];
  // 味方（速い）が先に動き、敵（遅い）にかける
  const make = (e: Partial<FighterInput> = {}, extraAllies: FighterInput[] = []) =>
    createBattle({
      allies: [ally(1, { stats: stats({ spd: 99 }), skillIds: skills.map((k) => k.id) }), ...extraAllies],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }), skillIds: [1], ...e })],
      skills,
      statusEffects: defs,
      boss: false,
    });
  const use = (st: ReturnType<typeof make>, statusId: number, random = mid) =>
    runTurn(st, [{ actor: "a1", type: "skill", skillId: 100 + statusId, target: "e1" }], random);
  const foe = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "e1")!;

  it("麻痺: 自分の番 turns 回ぶん行動できない", () => {
    const t1 = use(make(), 23);
    expect(t1.log[0].join()).toContain("麻痺で動けない");
    expect(foe(t1).ailments?.["23"]).toBeUndefined(); // 1 回ぶんで治る
  });

  it("毒: 自分の番のあとに最大 HP の割合ダメージ。turns 回で治る", () => {
    const t1 = use(make(), 21);
    expect(t1.log[0].join()).toContain("毒に苦しんでいる");
    expect(foe(t1).hp).toBeLessThanOrEqual(999 - 99); // 999 × 10%
    expect(foe(t1).ailments?.["21"]?.turns).toBe(1);
    const t2 = runTurn(t1, [{ actor: "a1", type: "defend" }], mid);
    expect(foe(t2).ailments?.["21"]).toBeUndefined();
  });

  it("封印: 特技を使おうとしても「戦う」になる", () => {
    const st = make();
    foe(st).ailments = { "22": { turns: 2 } };
    const t = runTurn(st, [{ actor: "a1", type: "defend" }], mid);
    expect(t.log[0].join()).not.toContain("ひのこ");
  });

  it("眠り: 行動できず、ダメージを受けると chance % で目が覚める", () => {
    const t1 = use(make(), 25);
    expect(t1.log[0].join()).toContain("眠りで動けない");
    const t2 = runTurn(t1, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(t2.log[1].join()).toContain("目を覚ました");
  });

  it("眠り: 眠りをかける攻撃のダメージでは目が覚めない（特技の追加効果・攻撃で状態異常）", () => {
    // 眠りをかける攻撃（ダメージあり）
    const sleepHit: SkillDef = { ...fire, id: 130, name: "ねむりパンチ", mp_cost: 0, element_id: null, effects: [{ status_effect_id: 25, chance: 100 }] };
    const st = createBattle({
      allies: [ally(1, { stats: stats({ spd: 99 }), skillIds: [130] })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }), skillIds: [1] })],
      skills: [...skills, sleepHit],
      statusEffects: defs,
      boss: false,
    });
    st.fighters.find((f) => f.key === "e1")!.ailments = { "25": { turns: 3, name: "眠り" } };
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 130, target: "e1" }], mid);
    expect(t.log[0].join()).not.toContain("目を覚ました");
    expect(foe(t).ailments?.["25"]).toBeDefined();
    // 「攻撃で状態異常」で眠りをかける「戦う」でも覚めない。かけないなら覚める
    const play = (triggers: FighterInput["statusTriggers"]) => {
      const st2 = make();
      st2.fighters.find((f) => f.key === "a1")!.statusTriggers = triggers;
      foe(st2).ailments = { "25": { turns: 3, name: "眠り" } };
      return runTurn(st2, [{ actor: "a1", type: "fight", target: "e1" }], mid).log[0].join();
    };
    expect(play([{ when: "attack", statusId: 25, chance: 100, typeId: null }])).not.toContain("目を覚ました");
    expect(play([])).toContain("目を覚ました");
  });

  it("混乱: 特技を使えず、味方も含めた相手を攻撃する。chance % で治る", () => {
    const st = make({}, []);
    const self = st.fighters.find((f) => f.key === "a1")!;
    self.ailments = { "20": { turns: null } };
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], () => 0.99);
    expect(t.log[0].join()).toContain("混乱している");
    expect(t.log[0].join()).not.toMatch(/味方1 の ひのこ|味方1 は ひのこ/);
  });

  it("魅了: コマンドを選べず、自分か味方を攻撃する。自分の番で数えて治る", () => {
    const charmDefs: StatusEffectDef[] = [...defs, { id: 26, name: "魅了", effect_type: "charm", turnsMin: 1, turnsMax: 1 }];
    const st = createBattle({
      allies: [ally(1, { stats: stats({ spd: 99 }), skillIds: [1] }), ally(2, { stats: stats({ hp: 999 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }) })],
      skills,
      statusEffects: charmDefs,
      boss: false,
    });
    const me = st.fighters.find((f) => f.key === "a1")!;
    me.ailments = { "26": { turns: 1 } };
    expect(canChoose(st, me)).toBe(false);
    // 乱数 0.99 → 自分と味方のうち最後（a2）を攻撃。敵には当たらない
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }, { actor: "a2", type: "defend" }], () => 0.99);
    const lines = t.log[0].join();
    expect(lines).toContain("魅了されている");
    expect(lines).toContain("味方2 に");
    expect(lines).not.toContain("ひのこ");
    expect(t.fighters.find((f) => f.key === "e1")!.hp).toBe(999);
    // 1 ターンで治る
    expect(t.fighters.find((f) => f.key === "a1")!.ailments?.["26"]).toBeUndefined();
    expect(lines).toContain("我に返った");
  });

  it("耐性低下: 状態異常・属性・タイプへの耐性が下がる。重ねると足し算", () => {
    const t1 = use(make({ statusResist: { "23": "immune" } }), 24);
    expect(foe(t1).ailments?.["24"]?.stages).toBe(1);
    // 麻痺は無効 → 1 段階下がって適応（20%）。乱数 0.1 なら効く
    const t2 = runTurn(t1, [{ actor: "a1", type: "skill", skillId: 123, target: "e1" }], () => 0.1);
    expect(t2.log[1].join()).toContain("麻痺");
    const t3 = use(t1, 24);
    expect(foe(t3).ailments?.["24"]?.stages).toBe(2);
  });

  it("デバフ解除で選んだ状態異常が治り、アイテムの状態異常解除はすべて治す", () => {
    const cure: SkillDef = { ...weaken, id: 200, name: "なおす", category: "support", target: "self", effects: [], buffs: [{ kind: "cure", stats: [], statuses: [21], chance: 100 }] };
    const st = createBattle({ allies: [ally(1, { skillIds: [200] })], enemies: [enemy(1)], skills: [cure], statusEffects: defs, boss: false });
    const me = st.fighters.find((f) => f.key === "a1")!;
    me.ailments = { "21": { turns: 3 }, "24": { turns: 3, stages: 1 } };
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 200 }], mid);
    expect(Object.keys(t.fighters.find((f) => f.key === "a1")!.ailments ?? {})).toEqual(["24"]);
    const t2 = runTurn(t, [{ actor: "a1", type: "item", itemId: 1, effect: { kind: "cure", target: "one" }, target: "a1" }], mid);
    expect(t2.fighters.find((f) => f.key === "a1")!.ailments).toEqual({});
  });
});

describe("自爆と、自分への効果", () => {
  const boom: SkillDef = { ...fire, id: 50, name: "じばく", element_id: null, power: 300, mp_cost: 0, target: "all_enemies", self: { faint: true } };
  const reckless: SkillDef = {
    ...fire, id: 51, name: "すてみ", element_id: null, mp_cost: 0,
    self: {
      hpPercent: -25,
      effects: [{ status_effect_id: 10, chance: 100 }],
      buffs: [{ kind: "stat_up", stat: "spd", percent: 30, turnsMin: 2, turnsMax: 2, chance: 100 }],
    },
  };
  const make = (skills: SkillDef[], allies = [ally(1, { stats: stats({ spd: 99 }), skillIds: skills.map((k) => k.id) }), ally(2)]) =>
    createBattle({ allies, enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }) }), enemy(2, { stats: stats({ hp: 999, spd: 1 }) })], skills, statusEffects: effects, boss: false });

  it("自爆: 相手全体にダメージを与えたあと、自分は倒れる（スタンバイがいれば出てくる）", () => {
    const st = make([boom]);
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 50 }, { actor: "a2", type: "defend" }], mid);
    const me = t.fighters.find((f) => f.key === "a1")!;
    expect(me.fainted).toBe(true);
    expect(t.fighters.filter((f) => f.side === "enemy").every((f) => f.hp < 999)).toBe(true);
    const lines = t.log[0].join();
    expect(lines.indexOf("力を使い果たした")).toBeGreaterThan(lines.indexOf("敵2 に"));
  });

  it("自爆で最後の味方が倒れたら負け", () => {
    const st = make([boom], [ally(1, { stats: stats({ spd: 99 }), skillIds: [50] })]);
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 50 }], mid);
    expect(t.result).toBe("lost");
  });

  it("相手を攻撃したあと、自分に反動・ステータスダウン・ステータスアップ（耐性は関係ない）", () => {
    const st = make([reckless], [ally(1, { stats: stats({ spd: 99 }), skillIds: [51], statusResist: { "10": "immune" } })]);
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 51, target: "e1" }], mid);
    const me = t.fighters.find((f) => f.key === "a1")!;
    // 敵の攻撃のぶんも減るので、反動 25 以上
    expect(me.hp).toBeLessThanOrEqual(75);
    expect(me.downs.atk).toBe(1);
    expect(me.buffs?.spd?.percent).toBe(30);
    expect(t.fighters.find((f) => f.key === "e1")!.downs.atk).toBe(0);
    expect(t.log[0].join()).toContain("反動");
  });

  it("当たらなくても自分への効果はかかる。自分を回復することもできる", () => {
    const drain: SkillDef = { ...fire, id: 52, name: "はずれ", accuracy: 0, mp_cost: 0, self: { hpPercent: 50 } };
    const st = make([drain], [ally(1, { stats: stats({ spd: 99 }), skillIds: [52], hp: 10 })]);
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 52, target: "e1" }], () => 0.99);
    expect(t.log[0].join()).toContain("当たらなかった");
    expect(t.log[0].join()).toContain("HP が 50 回復した");
  });

  it("吸収: 与えたダメージの % だけ HP を回復する（全体攻撃は合計して 1 回）", () => {
    const drain: SkillDef = { ...fire, id: 53, name: "すいとる", element_id: null, mp_cost: 0, target: "all_enemies", drainPercent: 50 };
    const st = make([drain], [ally(1, { stats: stats({ spd: 99 }), skillIds: [53], hp: 10 })]);
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 53 }], mid);
    const lines = t.log[0].join();
    // 2 体に 18 ずつ → 36 の 50% = 18 回復
    expect(lines).toContain("敵1 に 18 のダメージ");
    expect(lines).toContain("HP を 18 吸収した");
  });

  it("自分への効果の発動条件: 当たったとき / 外れたとき", () => {
    const onHit: SkillDef = { ...fire, id: 54, name: "あたりで", element_id: null, mp_cost: 0, self: { condition: "hit", hpPercent: 50 } };
    const onMiss: SkillDef = { ...onHit, id: 55, name: "はずれで", self: { condition: "miss", hpPercent: 50 } };
    const run = (skill: SkillDef, random: () => number) => {
      const st = make([skill], [ally(1, { stats: stats({ spd: 99 }), skillIds: [skill.id], hp: 10 })]);
      return runTurn(st, [{ actor: "a1", type: "skill", skillId: skill.id, target: "e1" }], random).log[0].join();
    };
    const missed: SkillDef = { ...onHit, accuracy: 0 };
    expect(run(onHit, mid)).toContain("HP が 50 回復した");
    expect(run({ ...missed }, () => 0.99)).not.toContain("HP が 50 回復した");
    expect(run({ ...onMiss, accuracy: 0 }, () => 0.99)).toContain("HP が 50 回復した");
    expect(run(onMiss, mid)).not.toContain("HP が 50 回復した");
  });

  it("AI: 自爆の特技は「戦う」より優先する（HP が多くても）。ほかに良い特技があればそちら", () => {
    const st = make([boom]);
    const me = st.fighters.find((f) => f.key === "a1")!;
    me.tactic = "balanced";
    expect(autoCommand(st, me)).toMatchObject({ type: "skill", skillId: 50 });
    const big: SkillDef = { ...fire, id: 52, name: "おおわざ", element_id: null, power: 900, mp_cost: 0, target: "all_enemies" };
    const st2 = make([boom, big]);
    expect(autoCommand(st2, st2.fighters.find((f) => f.key === "a1")!)).toMatchObject({ type: "skill", skillId: 52 });
  });
});

describe("命中率（パッシブ特技・装備）", () => {
  it("特技の命中率 + 命中率のポイント − 相手の回避率（0〜100%）", () => {
    const shaky: SkillDef = { ...fire, accuracy: 70 };
    const st = createBattle({ allies: [ally(1)], enemies: [enemy(1)], skills: [shaky], statusEffects: [], boss: false });
    const me = st.fighters.find((f) => f.key === "a1")!;
    const foe = st.fighters.find((f) => f.key === "e1")!;
    expect(hitRateOf(me, foe, shaky)).toBe(70);
    me.skillMods = [{ kind: "accuracy", mode: "fixed", value: 20 }];
    expect(hitRateOf(me, foe, shaky)).toBe(90);
    foe.evasion = 30;
    expect(hitRateOf(me, foe, shaky)).toBe(60);
    me.skillMods = [{ kind: "accuracy", mode: "fixed", value: 80 }];
    expect(hitRateOf(me, foe, shaky)).toBe(100);
  });
});

describe("スタンバイとの入れ替え", () => {
  // 味方: サイズ 1 × 3（HP 1）がバトルメンバー、サイズ 4 とサイズ 1 がスタンバイ
  const party = (withSmall = true) => [
    ally(1, { hp: 1, stats: stats({ spd: 1 }) }),
    ally(2, { hp: 1, stats: stats({ spd: 1 }) }),
    ally(3, { hp: 1, stats: stats({ spd: 1 }) }),
    ally(5, { size: 4 }),
    ...(withSmall ? [ally(6)] : []),
  ];
  // 敵はとても強く、速い（全体攻撃で味方を一掃する）
  const wipe: SkillDef = { ...fire, id: 60, element_id: null, target: "all_enemies", mp_cost: 0, power: 500 };
  const make = (manual = false, withSmall = true) =>
    createBattle({
      allies: party(withSmall),
      enemies: [enemy(1, { stats: stats({ spd: 99, int: 999, hp: 999 }), skillIds: [60] })],
      skills: [wipe],
      statusEffects: [],
      boss: false,
      manualReplace: manual ? { ally: true } : undefined,
    });
  // 敵は必ず全体攻撃（ランダムは 0.99 → 2 つの候補の 2 番目）
  const hi = () => 0.99;

  it("バトルメンバーが全員倒れたら、最初のバトルメンバーより大きいサイズ 4 のスタンバイも出てくる", () => {
    // スタンバイがサイズ 4 だけ（不具合が起きていた編成）
    const t = runTurn(make(false, false), [], hi);
    const onField = t.fighters.filter((f) => f.side === "ally" && f.onField && !f.fainted).map((f) => f.key);
    expect(onField).toEqual(["a5"]);
    expect(t.result).toBeNull();
  });

  it("自動入れ替えなし: 1 体倒れても、場に誰かいるうちはスタンバイが出ない", () => {
    // 敵の「戦う」で a1（HP 1）だけが倒れる。残りの 2 体は HP が多い
    const run = (manual: boolean) => {
      const st = make(manual);
      for (const k of ["a2", "a3"]) st.fighters.find((f) => f.key === k)!.hp = 9999;
      const t = runTurn(st, [{ actor: "a2", type: "defend" }, { actor: "a3", type: "defend" }], () => 0.01);
      expect(t.fighters.find((f) => f.key === "a1")!.fainted).toBe(true);
      return t.fighters.filter((f) => f.side === "ally" && f.onField && !f.fainted).map((f) => f.key).sort();
    };
    expect(run(true)).toEqual(["a2", "a3"]);
    // 自動なら a6（サイズ 1）が入る
    expect(run(false)).toEqual(["a2", "a3", "a6"]);
  });

  it("倒れたモンスターは、スタンバイと入れ替わるまで場に残る（画面で見せるため）。入れ替わったら外れる", () => {
    // 自動入れ替えなし: a1 が倒れても場に残る
    const st = make(true);
    for (const k of ["a2", "a3"]) st.fighters.find((f) => f.key === k)!.hp = 9999;
    const t = runTurn(st, [{ actor: "a2", type: "defend" }, { actor: "a3", type: "defend" }], () => 0.01);
    const a1 = t.fighters.find((f) => f.key === "a1")!;
    expect(a1.fainted && a1.onField).toBe(true);
    // 自動: a6 が入ったので a1 は場から外れる
    const st2 = make();
    for (const k of ["a2", "a3"]) st2.fighters.find((f) => f.key === k)!.hp = 9999;
    const t2 = runTurn(st2, [{ actor: "a2", type: "defend" }, { actor: "a3", type: "defend" }], () => 0.01);
    expect(t2.fighters.find((f) => f.key === "a1")!.onField).toBe(false);
    expect(t2.events!.at(-1)!.flatMap((g) => g.effects).find((e) => e.kind === "enter")).toMatchObject({ target: "a6", replaces: ["a1"] });
  });

  it("自動入れ替えなしでも、全員倒れたらスタンバイが出てくる。対戦の相手から見ると入れ替わる", () => {
    const t = runTurn(make(true), [], hi);
    expect(t.fighters.find((f) => f.key === "a5")!.onField).toBe(true);
    expect(mirrorBattle(make(true)).manualReplace).toEqual({ ally: undefined, enemy: true });
  });
});

describe("生き残る効果と死亡カウント", () => {
  const defs: StatusEffectDef[] = [
    ...effects,
    { id: 31, name: "死亡カウント", effect_type: "doom", value: 2 },
    {
      id: 30, name: "食いしばり", effect_type: "endure", turnsMin: 3, turnsMax: 3,
      triggerStatusIds: [31], triggerBuffs: [{ kind: "stat_up", stat: "atk", percent: 50, turnsMin: 3, turnsMax: 3, chance: 100 }],
    },
    { id: 32, name: "根性", effect_type: "endure", turnsMin: 1, turnsMax: 1, triggerStatusIds: [] },
  ];
  // 味方（速い・HP 10）が先に動き、敵（攻撃 999）の一撃で倒れるダメージを受ける
  const make = (a: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { stats: stats({ hp: 10, spd: 99 }), ...a })],
      enemies: [enemy(1, { stats: stats({ hp: 999, atk: 999, spd: 1 }) })],
      skills: [fire, weaken, heal],
      statusEffects: defs,
      boss: false,
    });
  const me = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "a1")!;
  const attack = (st: ReturnType<typeof make>) => runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);

  it("生き残る状態: HP 1 で耐え、状態は消えて、死亡カウントとステータスアップがかかる", () => {
    const st = make();
    me(st).ailments = { "30": { turns: 3, name: "食いしばり" } };
    const t1 = attack(st);
    expect(me(t1)).toMatchObject({ hp: 1, fainted: false, endured: true });
    expect(me(t1).ailments?.["30"]).toBeUndefined();
    expect(me(t1).ailments?.["31"]?.turns).toBe(2);
    expect(me(t1).buffs?.atk?.percent).toBe(50);
    expect(t1.log[0].join()).toContain("食いしばりで踏みとどまった");
  });

  it("死亡カウント: 自分の番のあとに 1 ずつ減り、その間は HP 1 で耐え続け、0 で倒れる", () => {
    const st = make();
    me(st).ailments = { "30": { turns: 3, name: "食いしばり" } };
    const t1 = attack(st);
    const t2 = attack(t1);
    // 2 ターン目: 自分の番のあとで 1 に。敵の攻撃は HP 1 で耐える
    expect(me(t2)).toMatchObject({ hp: 1, fainted: false });
    expect(me(t2).ailments?.["31"]?.turns).toBe(1);
    expect(t2.log[1].join()).toContain("死亡カウントで倒れない");
    const t3 = attack(t2);
    expect(me(t3).fainted).toBe(true);
    expect(t3.result).toBe("lost");
  });

  it("パッシブ特技・装備の生き残る効果: 戦闘ごとに 1 回まで", () => {
    const t1 = attack(make({ endure: 32 }));
    expect(me(t1)).toMatchObject({ hp: 1, fainted: false, endured: true });
    const t2 = attack(t1);
    expect(me(t2).fainted).toBe(true);
  });

  it("生き残る状態はターンの終わりに数えて切れる", () => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ spd: 99 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 999, atk: 0, spd: 1 }) })],
      skills: [fire],
      statusEffects: defs,
      boss: false,
    });
    me(st).ailments = { "32": { turns: 1, name: "根性" } };
    const t = runTurn(st, [{ actor: "a1", type: "defend" }], mid);
    expect(me(t).ailments?.["32"]).toBeUndefined();
  });
});

describe("特技の参照するステータス（レベル）と、ダメージの区間", () => {
  const curve = [
    { from: 0, to: 100, min: 10, max: 50 },
    { from: 200, to: 300, min: 80, max: 120 },
  ];
  it("区間の中はまっすぐ、外とすき間は端の値で止まる", () => {
    expect(statCurveValue(curve, -5)).toBe(10);
    expect(statCurveValue(curve, 50)).toBe(30);
    expect(statCurveValue(curve, 150)).toBe(50); // すき間は手前の区間の最大
    expect(statCurveValue(curve, 250)).toBe(100);
    expect(statCurveValue(curve, 999)).toBe(120);
  });

  const levelHit: SkillDef = { ...fire, id: 20, name: "レベル斬り", attack_stat: "level", defense_stat: "def", power: 100, element_id: null, mp_cost: 0 };
  const run = (skill: SkillDef, a: Partial<FighterInput>, e: Partial<FighterInput> = {}) =>
    runTurn(
      createBattle({ allies: [ally(1, { skillIds: [skill.id], ...a })], enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }), ...e })], skills: [skill], statusEffects: [], boss: false }),
      [{ actor: "a1", type: "skill", skillId: skill.id, target: skill.category === "heal" ? "a1" : "e1" }],
      mid,
    );

  it("レベルを参照できる（ステータス × 威力の計算にレベルを使う）", () => {
    const s = run(levelHit, { level: 40 }, { stats: stats({ hp: 999, def: 0, spd: 1 }) });
    // 40 × 40 ÷ 40 × 0.7 = 28
    expect(999 - s.fighters.find((f) => f.key === "e1")!.hp).toBe(28);
  });

  it("区間があれば、その値がそのままダメージになり、相手の防御は引かない", () => {
    const sk: SkillDef = { ...levelHit, statCurve: [{ from: 1, to: 50, min: 20, max: 118 }] };
    // レベル 30 → 20 + 98 × 29/49 = 78
    const lowDef = run(sk, { level: 30 }, { stats: stats({ hp: 999, def: 0, spd: 1 }) });
    const highDef = run(sk, { level: 30 }, { stats: stats({ hp: 999, def: 900, spd: 1 }) });
    expect(999 - lowDef.fighters.find((f) => f.key === "e1")!.hp).toBe(78);
    expect(999 - highDef.fighters.find((f) => f.key === "e1")!.hp).toBe(78);
  });

  it("回復でも区間を使える", () => {
    const h: SkillDef = { ...heal, id: 21, mp_cost: 0, attack_stat: "int", statCurve: [{ from: 0, to: 100, min: 0, max: 60 }] };
    const s = run(h, { hp: 10, stats: stats({ int: 50 }) });
    const healed = s.events!.at(-1)!.flatMap((g) => g.effects).find((e) => e.kind === "heal");
    expect(healed && "amount" in healed ? healed.amount : 0).toBe(30); // 賢さ 50 → 30
  });
});

describe("状態異常の相手へのダメージ倍率", () => {
  it("かかっている状態異常のぶんだけ掛け算", () => {
    const sk = { statusBonus: [{ statusId: 30, percent: 150 }, { statusId: 31, percent: 200 }] };
    expect(statusBonusRate(sk, { ailments: {} })).toBe(1);
    expect(statusBonusRate(sk, { ailments: { "30": { turns: 2 } } })).toBe(1.5);
    expect(statusBonusRate(sk, { ailments: { "30": { turns: 2 }, "31": { turns: 1 } } })).toBe(3);
  });

  it("戦闘で、状態異常の相手だけダメージが増える", () => {
    const sk: SkillDef = { ...fire, id: 22, element_id: null, mp_cost: 0, statusBonus: [{ statusId: 30, percent: 200 }] };
    const dealt = (sick: boolean) => {
      const s0 = createBattle({
        allies: [ally(1, { skillIds: [22] })],
        enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }) })],
        skills: [sk],
        statusEffects: [{ id: 30, name: "眠り", effect_type: "sleep", turnsMin: 3, turnsMax: 3 } as StatusEffectDef],
        boss: false,
      });
      if (sick) s0.fighters.find((f) => f.key === "e1")!.ailments = { "30": { turns: 3 } };
      const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId: 22, target: "e1" }], mid);
      return 999 - s.fighters.find((f) => f.key === "e1")!.hp;
    };
    // 攻撃 30 × 1.5 = 45、45² ÷ 75 × 0.7 = 18.9 → 18。2 倍は 37.8 → 37
    expect([dealt(false), dealt(true)]).toEqual([18, 37]);
  });
});

describe("状態異常の相手へのダメージ（パッシブ特技・装備）", () => {
  const sleepDef = { id: 30, name: "眠り", effect_type: "sleep", turnsMin: 3, turnsMax: 3 } as StatusEffectDef;
  const dealt = (mods: FighterInput["skillMods"], sick: boolean, cmd: "fight" | "skill", skill: SkillDef = { ...fire, id: 23, element_id: null, mp_cost: 0 }) => {
    const s0 = createBattle({
      allies: [ally(1, { skillIds: [skill.id], skillMods: mods })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }) })],
      skills: [skill],
      statusEffects: [sleepDef],
      boss: false,
    });
    if (sick) s0.fighters.find((f) => f.key === "e1")!.ailments = { "30": { turns: 3 } };
    const s = runTurn(s0, [cmd === "fight" ? { actor: "a1", type: "fight", target: "e1" } : { actor: "a1", type: "skill", skillId: skill.id, target: "e1" }], mid);
    return 999 - s.fighters.find((f) => f.key === "e1")!.hp;
  };
  const plus100 = [{ kind: "status" as const, mode: "percent" as const, value: 100, statusId: 30 }];

  it("「すべての特技」なら特技にも「戦う」にもかかり、かかっていない相手には変わらない", () => {
    expect([dealt(plus100, false, "skill"), dealt(plus100, true, "skill")]).toEqual([18, 37]);
    expect([dealt(plus100, false, "fight"), dealt(plus100, true, "fight")]).toEqual([25, 50]);
  });

  it("特技の倍率とは掛け算", () => {
    const sk: SkillDef = { ...fire, id: 24, element_id: null, mp_cost: 0, statusBonus: [{ statusId: 30, percent: 200 }] };
    // 18.9 × 2 × 2 = 75.6 → 75
    expect(dealt(plus100, true, "skill", sk)).toBe(75);
  });
});

describe("攻撃で状態異常・反撃で状態異常（パッシブ特技・装備）", () => {
  const poison = { id: 40, name: "毒", effect_type: "poison", turnsMin: 3, turnsMax: 3, value: 10 } as StatusEffectDef;
  const punch: SkillDef = { ...fire, id: 25, element_id: null, mp_cost: 0, typeId: 1 };
  const kick: SkillDef = { ...fire, id: 26, element_id: null, mp_cost: 0, typeId: 2 };
  const run = (a: Partial<FighterInput>, e: Partial<FighterInput>, skillId: number, random = mid) => {
    const s0 = createBattle({
      allies: [ally(1, { skillIds: [25, 26], ...a })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }), ...e })],
      skills: [punch, kick],
      statusEffects: [poison],
      boss: false,
    });
    const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId, target: "e1" }], random);
    return { a1: s.fighters.find((f) => f.key === "a1")!, e1: s.fighters.find((f) => f.key === "e1")! };
  };
  const always = { when: "attack" as const, statusId: 40, chance: 100, typeId: 1 };

  it("無効を超えた耐性（無効+4）は、ブレイクで先に減る（2 段階のブレイクでは無効のまま）", () => {
    const breaker = { statusTriggers: [always], breaks: [{ kind: "status" as const, id: 40, stages: 2 }] };
    // 無効+4: ブレイク 2 段階でも無効のまま
    expect(run(breaker, { statusResist: { "40": "immune" }, resistOver: { status: { "40": 4 } } }, 25).e1.ailments?.["40"]).toBeFalsy();
    // 無効+1: ブレイク 2 段階で 1 段階下がって適応（ほぼ効かない）。乱数 0 ならかかる
    expect(run(breaker, { statusResist: { "40": "immune" }, resistOver: { status: { "40": 1 } } }, 25, () => 0).e1.ailments?.["40"]).toBeTruthy();
    // 超えたぶんがない無効: ブレイク 2 段階で耐性（強い）まで下がる
    expect(run(breaker, { statusResist: { "40": "immune" } }, 25, () => 0).e1.ailments?.["40"]).toBeTruthy();
  });

  it("攻撃: 指定のタイプの特技が当たると、相手に状態異常", () => {
    expect(run({ statusTriggers: [always] }, {}, 25).e1.ailments?.["40"]).toBeTruthy();
    expect(run({ statusTriggers: [always] }, {}, 26).e1.ailments?.["40"]).toBeFalsy();
  });

  it("反撃: 指定のタイプの特技で攻撃されると、攻撃してきた相手に状態異常", () => {
    const counter = { ...always, when: "counter" as const };
    expect(run({}, { statusTriggers: [counter] }, 25).a1.ailments?.["40"]).toBeTruthy();
    expect(run({}, { statusTriggers: [counter] }, 26).a1.ailments?.["40"]).toBeFalsy();
  });

  it("タイプなしの効果は「戦う」にも。状態異常への耐性が無効ならかからない", () => {
    const any = { ...always, typeId: null };
    const s0 = createBattle({
      allies: [ally(1, { statusTriggers: [any] })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }) }), enemy(2, { stats: stats({ hp: 999, spd: 1 }), statusResist: { "40": "immune" } })],
      skills: [],
      statusEffects: [poison],
      boss: false,
    });
    const s1 = runTurn(s0, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(s1.fighters.find((f) => f.key === "e1")!.ailments?.["40"]).toBeTruthy();
    const s2 = runTurn(s0, [{ actor: "a1", type: "fight", target: "e2" }], mid);
    expect(s2.fighters.find((f) => f.key === "e2")!.ailments?.["40"]).toBeFalsy();
  });

  it("付与率で外れたら起こらない", () => {
    expect(run({ statusTriggers: [{ ...always, chance: 50 }] }, {}, 25, () => 0.6).e1.ailments?.["40"]).toBeFalsy();
  });
});

describe("ボスのセリフ", () => {
  const withLines = () => {
    const s = battle([ally(1, { stats: stats({ atk: 60 }) })], [enemy(1, { stats: stats({ hp: 100, spd: 1, def: 0 }), isBoss: true })]);
    s.lines = [
      { key: "e1", trigger: "start", hpPercent: null, text: "来たな" },
      { key: "e1", trigger: "hp", hpPercent: 80, text: "やるな" },
      { key: "e1", trigger: "won", hpPercent: null, text: "まいった" },
    ];
    return s;
  };
  const lineEffects = (s: ReturnType<typeof battle>) =>
    s.events!.at(-1)!.flatMap((g) => g.effects).filter((e) => e.kind === "line").map((e) => ("text" in e ? e.text : ""));

  it("最初のセリフは 1 ターン目の前だけ", () => {
    const s = withLines();
    expect(startLines(s).map((l) => l.text)).toEqual(["来たな"]);
    expect(startLines(runTurn(s, [{ actor: "a1", type: "defend" }], mid))).toEqual([]);
  });

  it("HP が割合以下になったら 1 回だけ。倒したら最後のセリフ", () => {
    // 60 × 60 ÷ 60 × 0.7 = 42 → HP 58（80% 以下）
    const s1 = runTurn(withLines(), [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(lineEffects(s1)).toEqual(["やるな"]);
    expect(s1.log.at(-1)).toContain("敵1「やるな」");
    const s2 = runTurn(s1, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(lineEffects(s2)).toEqual([]);
    const s3 = runTurn(s2, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(s3.result).toBe("won");
    expect(lineEffects(s3)).toEqual(["まいった"]);
  });
});

describe("全体のダメージの倍率（damageRate）", () => {
  it("戦うのダメージにかかる（設定がなければ今までどおり）", () => {
    const hit = (damageRate?: number) => {
      const s0 = createBattle({
        allies: [ally(1, { stats: stats({ spd: 99 }) })],
        enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1, atk: 0 }) })],
        skills: [],
        statusEffects: [],
        boss: false,
        damageRate,
      });
      const s = runTurn(s0, [{ actor: "a1", type: "fight", target: "e1" }], mid);
      return 999 - s.fighters.find((f) => f.key === "e1")!.hp;
    };
    const full = hit();
    expect(full).toBeGreaterThan(10);
    expect(hit(0.5)).toBe(Math.floor(full / 2));
    expect(hit(1)).toBe(full);
  });

  it("回復の特技の回復量にも同じようにかかる", () => {
    const healed = (damageRate?: number) => {
      const s0 = createBattle({
        allies: [ally(1, { hp: 1, stats: stats({ hp: 999, int: 80, spd: 99 }), skillIds: [3] })],
        enemies: [enemy(1, { stats: stats({ atk: 0, spd: 1 }) })],
        skills: [heal],
        statusEffects: [],
        boss: false,
        damageRate,
      });
      const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId: 3, target: "a1" }], mid);
      const e = s.events!.flat().flatMap((g) => g.effects).find((x) => x.kind === "heal");
      return e && "amount" in e ? e.amount : 0;
    };
    expect(healed()).toBe(80);
    expect(healed(0.5)).toBe(40);
  });
});

describe("HP・MP を参照する特技の参照のしかた（statRefPercent）", () => {
  const slam: SkillDef = {
    id: 70, name: "たいあたりHP", category: "attack", attack_stat: "hp", defense_stat: "def", power: 100, mp_cost: 0,
    target: "enemy", accuracy: 100, element_id: null, effects: [],
  };
  const dealt = (hp: number, statRefPercent?: number | null) => {
    const s0 = createBattle({
      allies: [ally(1, { hp, stats: stats({ hp: 200, spd: 99 }), skillIds: [70] })],
      enemies: [enemy(1, { stats: stats({ hp: 9999, spd: 1, atk: 0, def: 0 }) })],
      skills: [{ ...slam, statRefPercent }],
      statusEffects: [],
      boss: false,
    });
    const s = runTurn(s0, [{ actor: "a1", type: "skill", skillId: 70, target: "e1" }], mid);
    return 9999 - s.fighters.find((f) => f.key === "e1")!.hp;
  };

  it("設定なしは今の HP（減ると弱くなる）", () => {
    // 防御 0 なので、攻撃 × 0.7
    expect(dealt(200)).toBe(140);
    expect(dealt(100)).toBe(70);
  });

  it("最大値の % なら、今の HP に関係しない", () => {
    expect(dealt(200, 75)).toBe(105);
    expect(dealt(50, 75)).toBe(105);
  });
});

describe("身代わりと、行動の素早さの補正", () => {
  const cover: StatusEffectDef = { id: 40, name: "身代わり", effect_type: "substitute", turnsMin: 1, turnsMax: 1, hasResist: false };
  // 自分に身代わりをかける特技（素早さの補正 +1000% で先に動く）
  const guard: SkillDef = {
    id: 20, name: "みがわり", category: "support", attack_stat: "atk", defense_stat: "def", power: 0, mp_cost: 0,
    target: "self", accuracy: 100, element_id: null, effects: [], speedMod: 1000,
    self: { effects: [{ status_effect_id: 40, chance: 100 }] },
  };
  const sweep: SkillDef = { ...fire, id: 21, name: "なぎはらい", target: "all_enemies", attack_stat: "atk", defense_stat: "def", power: 100, mp_cost: 0, element_id: null };
  const pierce: SkillDef = { ...fire, id: 22, name: "つらぬき", attack_stat: "atk", defense_stat: "def", power: 100, mp_cost: 0, element_id: null, ignoreSubstitute: true };
  const foe = (slot: number, o: Partial<FighterInput> = {}) => enemy(slot, { key: `b${slot}`, slot, monsterId: `n${slot}`, ...o });
  const make = (allies: FighterInput[], enemies: FighterInput[]) =>
    createBattle({ allies, enemies, skills: [fire, guard, sweep, pierce], statusEffects: [...effects, cover], boss: false, pvp: true });
  const hpOf = (st: ReturnType<typeof make>, key: string) => st.fighters.find((f) => f.key === key)!.hp;

  it("身代わり: 味方を狙った攻撃を身代わりの味方が受ける。特技の素早さの補正で先に動ける", () => {
    // 味方1（素早さ 1）が身代わりを使い（+1000% で 11）、敵（素早さ 8）が味方2 を攻撃する
    const st = make([ally(1, { stats: stats({ hp: 500, spd: 1 }), skillIds: [20] }), ally(2)], [foe(1, { stats: stats({ spd: 8 }) })]);
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 20 }, { actor: "a2", type: "defend" }], mid, [{ actor: "b1", type: "fight", target: "a2" }]);
    expect(hpOf(t, "a2")).toBe(100);
    expect(hpOf(t, "a1")).toBeLessThan(500);
    expect(t.log[0].join()).toContain("味方1 が 味方2 の身代わりになった");
    // 1 ターンでターンの終わりに切れる
    expect(t.fighters.find((f) => f.key === "a1")!.ailments?.["40"]).toBeUndefined();
  });

  it("自分・味方にかける身代わりは、状態異常への耐性（無効）でも防がれない", () => {
    // 特技の「付与する効果」で自分にかける（闘技場で「効果がなかった」になっていた形）
    const guard2: SkillDef = { ...guard, id: 23, self: undefined, effects: [{ status_effect_id: 40, chance: 100 }] };
    const st = createBattle({
      allies: [ally(1, { stats: stats({ hp: 500, spd: 1 }), skillIds: [23], statusResist: { "40": "immune" } }), ally(2)],
      enemies: [foe(1, { stats: stats({ spd: 8 }) })],
      skills: [fire, guard2],
      statusEffects: [...effects, { ...cover, hasResist: true }],
      boss: false,
      pvp: true,
    });
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 23 }, { actor: "a2", type: "defend" }], mid, [{ actor: "b1", type: "fight", target: "a2" }]);
    expect(t.log[0].join()).not.toContain("効果がなかった");
    expect(t.log[0].join()).toContain("味方1 が 味方2 の身代わりになった");
    expect(hpOf(t, "a2")).toBe(100);
  });

  it("自動の行動: 「付与する効果」で自分にかける身代わりも選ぶ。サポートまかせたなら仲間が元気でも使う", () => {
    const guard2: SkillDef = { ...guard, id: 23, self: undefined, effects: [{ status_effect_id: 40, chance: 100 }] };
    const build = (tactic: FighterInput["tactic"], hp2 = 100) =>
      createBattle({
        allies: [ally(1, { stats: stats({ hp: 500 }), skillIds: [23], tactic }), ally(2, { hp: hp2 }), ally(3)],
        enemies: [foe(1, { stats: stats({ hp: 5000 }) })],
        skills: [fire, guard2],
        statusEffects: [...effects, cover],
        boss: false,
        pvp: true,
      });
    const pick = (st: ReturnType<typeof build>) => autoCommand(st, st.fighters[0]);
    // なんかがんばれ: 仲間が元気なら攻撃、HP が半分を下回った仲間がいれば身代わり
    expect(pick(build("balanced"))).toMatchObject({ type: "fight" });
    expect(pick(build("balanced", 40))).toMatchObject({ type: "skill", skillId: 23 });
    // サポートまかせた: 仲間が元気でも身代わり
    expect(pick(build("support"))).toMatchObject({ type: "skill", skillId: 23 });
    // 自分の HP が半分を下回っていれば使わない
    const low = build("support");
    low.fighters[0].hp = 200;
    expect(pick(low)).toMatchObject({ type: "fight" });
  });

  it("身代わり: 全体攻撃は当たる数だけ身代わりが受ける。無視する特技は狙った相手に当たる", () => {
    const st = make([ally(1, { stats: stats({ hp: 900 }) }), ally(2), ally(3)], [foe(1, { skillIds: [21, 22] })]);
    for (const f of st.fighters) if (f.key === "a1") f.ailments = { "40": { turns: 1, name: "身代わり" } };
    const t = runTurn(st, [{ actor: "a1", type: "defend" }, { actor: "a2", type: "defend" }, { actor: "a3", type: "defend" }], mid, [{ actor: "b1", type: "skill", skillId: 21 }]);
    expect([hpOf(t, "a2"), hpOf(t, "a3")]).toEqual([100, 100]);
    expect(t.log[0].join().match(/身代わりになった/g)?.length).toBe(2);
    const st2 = make([ally(1, { stats: stats({ hp: 900 }) }), ally(2)], [foe(1, { skillIds: [21, 22] })]);
    for (const f of st2.fighters) if (f.key === "a1") f.ailments = { "40": { turns: 1, name: "身代わり" } };
    const t2 = runTurn(st2, [{ actor: "a1", type: "defend" }, { actor: "a2", type: "defend" }], mid, [{ actor: "b1", type: "skill", skillId: 22, target: "a2" }]);
    expect(hpOf(t2, "a2")).toBeLessThan(100);
    expect(hpOf(t2, "a1")).toBe(900);
  });

  it("身代わり: 相手に使う補助の特技（状態異常・ステータスダウン）も身代わりが受ける。味方への補助はそのまま", () => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ hp: 900 }) }), ally(2)],
      enemies: [foe(1, { skillIds: [weaken.id] })],
      skills: [weaken],
      statusEffects: [...effects, cover],
      boss: false,
      pvp: true,
    });
    for (const f of st.fighters) if (f.key === "a1") f.ailments = { "40": { turns: 1, name: "身代わり" } };
    const t = runTurn(st, [{ actor: "a1", type: "defend" }, { actor: "a2", type: "defend" }], mid, [{ actor: "b1", type: "skill", skillId: weaken.id }]);
    const get = (k: string) => t.fighters.find((f) => f.key === k)!;
    // にらみつける（相手全体）: 2 回とも身代わりの味方1 が受け、味方2 は下がらない
    expect(get("a2").downs).toMatchObject({ atk: 0, def: 0 });
    expect(get("a1").downs.atk).toBeGreaterThan(0);
    expect(t.log[0].join()).toContain("味方1 が 味方2 の身代わりになった");
    // 身代わりを無視する補助の特技なら、狙った相手にかかる
    const st2 = createBattle({
      allies: [ally(1, { stats: stats({ hp: 900 }) }), ally(2)],
      enemies: [foe(1, { skillIds: [weaken.id] })],
      skills: [{ ...weaken, ignoreSubstitute: true }],
      statusEffects: [...effects, cover],
      boss: false,
      pvp: true,
    });
    for (const f of st2.fighters) if (f.key === "a1") f.ailments = { "40": { turns: 1, name: "身代わり" } };
    const t2 = runTurn(st2, [{ actor: "a1", type: "defend" }, { actor: "a2", type: "defend" }], mid, [{ actor: "b1", type: "skill", skillId: weaken.id }]);
    expect(t2.fighters.find((f) => f.key === "a2")!.downs.atk).toBeGreaterThan(0);
    expect(t2.log[0].join()).not.toContain("身代わりになった");
  });

  it("自動の行動: 身代わりがいれば、攻撃はその仲間で見積もる（身代わりに吸収される攻撃は使わない）", () => {
    // 味方1 が身代わりで、ほのお（属性 1）を吸収する。味方2 はほのおに弱い
    const build = (absorb: boolean) => {
      const st = make(
        [ally(1, { stats: stats({ hp: 900 }), elementResist: absorb ? { "1": "absorb" } : {} }), ally(2, { elementResist: { "1": "weak" } })],
        [foe(1, { skillIds: [1], stats: stats({ int: 60, mp: 100 }) })],
      );
      for (const f of st.fighters) if (f.key === "a1") f.ailments = { "40": { turns: 1, name: "身代わり" } };
      return st;
    };
    const pick = (st: ReturnType<typeof make>) => autoCommand(st, st.fighters.find((f) => f.key === "b1")!);
    // 身代わりが吸収するなら、弱点の味方2 を狙ってもほのおは使わない
    expect(pick(build(true))).toMatchObject({ type: "fight" });
    // 吸収しなければ、ほのおを使う
    expect(pick(build(false))).toMatchObject({ type: "skill", skillId: 1 });
  });

  it("素早さの補正: パッシブの補正で順番が変わり、補正のある特技を使うときはパッシブの補正を無視する", () => {
    // 味方（素早さ 10）・敵（素早さ 12）。パッシブ +50% なら味方が先
    const order = (st: ReturnType<typeof make>, cmd: Parameters<typeof runTurn>[1]) =>
      runTurn(st, cmd, mid, [{ actor: "b1", type: "defend" as const }].map((c) => ({ ...c, type: "fight" as const, target: "a1" })))
        .events![0].filter((g) => g.actor).map((g) => g.actor);
    const base = () => make([ally(1, { stats: stats({ hp: 999 }), actionSpeed: 50, skillIds: [20, 22] })], [foe(1, { stats: stats({ hp: 999, spd: 12 }) })]);
    expect(order(base(), [{ actor: "a1", type: "fight", target: "b1" }])[0]).toBe("a1");
    // 補正 −90% の特技: パッシブ +50% は無視され、後になる
    const slow = make(
      [ally(1, { stats: stats({ hp: 999 }), actionSpeed: 50, skillIds: [23] })],
      [foe(1, { stats: stats({ hp: 999, spd: 12 }) })],
    );
    slow.skills[23] = { ...pierce, id: 23, name: "ためうち", speedMod: -90 };
    expect(order(slow, [{ actor: "a1", type: "skill", skillId: 23, target: "b1" }])[0]).toBe("b1");
  });
});

describe("カウンター（パッシブ特技・装備）", () => {
  const typed: SkillDef = { ...fire, id: 30, name: "きりさく", attack_stat: "atk", defense_stat: "def", power: 200, mp_cost: 0, element_id: null, typeId: 5 };
  const make = (counters: FighterInput["counters"], o: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { stats: stats({ hp: 999, spd: 1 }), counters, ...o })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 50 }), skillIds: [30] })],
      skills: [fire, typed],
      statusEffects: effects,
      boss: false,
      pvp: true,
    });
  const foeHp = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "e1")!.hp;
  const run = (st: ReturnType<typeof make>, c: Parameters<typeof runTurn>[3]) => runTurn(st, [{ actor: "a1", type: "defend" }], mid, c);

  it("当てはまるタイプの攻撃を受けたあとに反撃する。タイプ違いは反撃しない", () => {
    const counters = [{ typeId: 5, mode: "fixed" as const, power: 100, min: 0, max: 0 }];
    const t = run(make(counters), [{ actor: "e1", type: "skill", skillId: 30, target: "a1" }]);
    expect(foeHp(t)).toBeLessThan(999);
    expect(t.log[0].join()).toContain("味方1 のカウンター！");
    // 「戦う」（タイプなし）では反撃しない
    const t2 = run(make(counters), [{ actor: "e1", type: "fight", target: "a1" }]);
    expect(foeHp(t2)).toBe(999);
  });

  it("威力: 指定・相手の攻撃と同じ・範囲からランダム", () => {
    const dealt = (c: NonNullable<FighterInput["counters"]>[number]) =>
      999 - foeHp(run(make([c]), [{ actor: "e1", type: "skill", skillId: 30, target: "a1" }]));
    const fixed100 = dealt({ typeId: null, mode: "fixed", power: 100, min: 0, max: 0 });
    const fixed200 = dealt({ typeId: null, mode: "fixed", power: 200, min: 0, max: 0 });
    expect(fixed200).toBeGreaterThan(fixed100);
    // 相手の「きりさく」は威力 200
    expect(dealt({ typeId: null, mode: "mirror", power: 0, min: 0, max: 0 })).toBe(fixed200);
    // 範囲 100〜300 で、乱数 0.5 なら 200
    expect(dealt({ typeId: null, mode: "range", power: 0, min: 100, max: 300 })).toBe(fixed200);
  });

  it("眠っていると反撃しない", () => {
    const st = make([{ typeId: null, mode: "fixed", power: 100, min: 0, max: 0 }]);
    const sleepDef: StatusEffectDef = { id: 50, name: "眠り", effect_type: "sleep", turnsMin: 3, turnsMax: 3, chance: 0 };
    st.statusEffects[50] = sleepDef;
    st.fighters.find((f) => f.key === "a1")!.ailments = { "50": { turns: 3, name: "眠り" } };
    const t = runTurn(st, [], mid, [{ actor: "e1", type: "fight", target: "a1" }]);
    expect(foeHp(t)).toBe(999);
  });

  it("発動率: 乱数が発動率より小さいときだけ反撃する", () => {
    const hit = (chance: number) =>
      foeHp(run(make([{ typeId: null, mode: "fixed", power: 100, min: 0, max: 0, chance }]), [{ actor: "e1", type: "fight", target: "a1" }]));
    // 乱数 0.5（50）なら、発動率 60% は反撃し、40% は反撃しない
    expect(hit(60)).toBeLessThan(999);
    expect(hit(40)).toBe(999);
    expect(hit(0)).toBe(999);
  });

  it("身代わり: 攻撃を受けた身代わり自身がカウンターを持っているときだけ反撃する（かばわれた仲間は反撃しない）", () => {
    const cover: StatusEffectDef = { id: 40, name: "身代わり", effect_type: "substitute", turnsMin: 1, turnsMax: 1, hasResist: false };
    const counter = [{ typeId: null, mode: "fixed" as const, power: 100, min: 0, max: 0 }];
    const play = (coverCounters: FighterInput["counters"], coveredCounters: FighterInput["counters"]) => {
      const st = createBattle({
        allies: [
          ally(1, { stats: stats({ hp: 999, spd: 1 }), counters: coverCounters }),
          ally(2, { stats: stats({ hp: 999, spd: 1 }), counters: coveredCounters }),
        ],
        enemies: [enemy(1, { stats: stats({ hp: 999, spd: 50 }) })],
        skills: [fire],
        statusEffects: [...effects, cover],
        boss: false,
        pvp: true,
      });
      st.fighters.find((f) => f.key === "a1")!.ailments = { "40": { turns: 1, name: "身代わり" } };
      return runTurn(st, [{ actor: "a1", type: "defend" }, { actor: "a2", type: "defend" }], mid, [{ actor: "e1", type: "fight", target: "a2" }]);
    };
    // かばわれた味方2 がカウンターを持っていても、身代わりの味方1 が受けたので反撃しない
    const t = play(undefined, counter);
    expect(t.log[0].join()).toContain("味方1 が 味方2 の身代わりになった");
    expect(foeHp(t)).toBe(999);
    // 身代わり自身がカウンターを持っていれば、身代わりが反撃する
    const t2 = play(counter, undefined);
    expect(foeHp(t2)).toBeLessThan(999);
    expect(t2.log[0].join()).toContain("味方1 のカウンター！");
  });
});

describe("被ダメージ増減（状態異常）", () => {
  const up: StatusEffectDef = { id: 60, name: "もろい", effect_type: "damage_taken", turnsMin: 2, turnsMax: 2, value: 100 };
  const down: StatusEffectDef = { id: 61, name: "まもり", effect_type: "damage_taken", turnsMin: 1, turnsMax: 1, value: -50, hasResist: false };
  // 被ダメージ +100% をかける特技
  const weaken: SkillDef = { ...fire, id: 62, name: "よわらせる", category: "support", power: 0, mp_cost: 0, element_id: null, effects: [{ status_effect_id: 60, chance: 100 }] };
  const make = (o: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { stats: stats({ hp: 999, spd: 50 }), skillIds: [62] })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }), ...o })],
      skills: [fire, weaken],
      statusEffects: [...effects, up, down],
      boss: false,
      pvp: true,
    });
  const lost = (st: ReturnType<typeof make>, ailments?: Record<string, { turns: number; name: string }>) => {
    if (ailments) st.fighters.find((f) => f.key === "e1")!.ailments = ailments;
    const t = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid, [{ actor: "e1", type: "defend" }]);
    return 999 - t.fighters.find((f) => f.key === "e1")!.hp;
  };

  it("かかっている間、受けるダメージが増える・減る。パッシブの被ダメージ減少とは掛け算", () => {
    const base = lost(make());
    expect(lost(make(), { "60": { turns: 2, name: "もろい" } })).toBeCloseTo(base * 2, -1);
    expect(lost(make(), { "61": { turns: 1, name: "まもり" } })).toBeCloseTo(base * 0.5, -1);
    // +100% と −50% で 1 倍
    expect(lost(make(), { "60": { turns: 2, name: "もろい" }, "61": { turns: 1, name: "まもり" } })).toBeCloseTo(base, -1);
    // パッシブの被ダメージ減少 50%（倍率 0.5）× もろい（2 倍）
    expect(lost(make({ damageTaken: 0.5 }), { "60": { turns: 2, name: "もろい" } })).toBeCloseTo(base, -1);
  });

  it("特技の追加効果でかかり、ターンの終わりに数えて切れる", () => {
    const st = make();
    const t1 = runTurn(st, [{ actor: "a1", type: "skill", skillId: 62, target: "e1" }], mid, [{ actor: "e1", type: "defend" }]);
    const foe = () => t1.fighters.find((f) => f.key === "e1")!;
    expect(foe().ailments?.["60"]?.turns).toBe(1);
    const t2 = runTurn(t1, [{ actor: "a1", type: "fight", target: "e1" }], mid, [{ actor: "e1", type: "defend" }]);
    expect(t2.fighters.find((f) => f.key === "e1")!.ailments?.["60"]).toBeUndefined();
  });
});

describe("耐性アップ・タイプ封印・敵味方全体", () => {
  const defs: StatusEffectDef[] = [
    ...effects,
    { id: 23, name: "麻痺", effect_type: "paralysis", turnsMin: 1, turnsMax: 1 },
    { id: 24, name: "耐性ダウン", effect_type: "resist_down", turnsMin: 3, turnsMax: 3, value: 1 },
    { id: 26, name: "耐性アップ", effect_type: "resist_up", turnsMin: 3, turnsMax: 3, value: 2, hasResist: false },
    { id: 27, name: "ほのお封じ", effect_type: "type_seal", turnsMin: 2, turnsMax: 2, skillTypeId: 5 },
  ];
  const paralyze: SkillDef = { ...weaken, id: 123, name: "しびれ", target: "enemy", effects: [{ status_effect_id: 23, chance: 100 }] };
  const flame: SkillDef = { ...fire, id: 300, name: "かえん", mp_cost: 0, typeId: 5 };
  const slash: SkillDef = { ...fire, id: 301, name: "きりさく", mp_cost: 0, element_id: null, attack_stat: "atk", defense_stat: "def", typeId: 6 };
  const sealAll: SkillDef = { ...weaken, id: 302, name: "ほのおふうじ", target: "everyone", effects: [{ status_effect_id: 27, chance: 100 }] };
  const guard: SkillDef = { ...weaken, id: 303, name: "まもりのうた", target: "all_allies", effects: [{ status_effect_id: 26, chance: 100 }] };
  const skills = [fire, paralyze, flame, slash, sealAll, guard];
  const make = (e: Partial<FighterInput> = {}, a: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { stats: stats({ spd: 99 }), skillIds: [300, 301, 302, 303], ...a }), ally(2, { stats: stats({ spd: 50 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1 }), skillIds: [300, 301], ...e })],
      skills,
      statusEffects: defs,
      boss: false,
    });
  const get = (st: ReturnType<typeof make>, key: string) => st.fighters.find((f) => f.key === key)!;

  it("耐性アップ: 味方全員の耐性が上がり（無効まで）、重ねると足し算で 4 段階まで。耐性低下とは差し引き", () => {
    const t1 = runTurn(make(), [{ actor: "a1", type: "skill", skillId: 303 }, { actor: "a2", type: "defend" }], mid);
    expect(get(t1, "a1").ailments?.["26"]?.stages).toBe(2);
    expect(get(t1, "a2").ailments?.["26"]?.stages).toBe(2);
    const t2 = runTurn(t1, [{ actor: "a1", type: "skill", skillId: 303 }, { actor: "a2", type: "defend" }], mid);
    const t3 = runTurn(t2, [{ actor: "a1", type: "skill", skillId: 303 }, { actor: "a2", type: "defend" }], mid);
    expect(get(t3, "a1").ailments?.["26"]?.stages).toBe(4);
    // 敵にかけた場合: 麻痺が「普通」から 2 段階上がって「半減」以下になり、乱数 0.6 では効かない（普通なら効く）
    const st = make({ skillIds: [] }, { skillIds: [123] });
    get(st, "e1").ailments = { "26": { turns: 3, stages: 2, name: "耐性アップ" } };
    const r = runTurn(st, [{ actor: "a1", type: "skill", skillId: 123, target: "e1" }, { actor: "a2", type: "defend" }], () => 0.6);
    expect(r.log[r.log.length - 1].join()).not.toContain("麻痺 になった");
    // 耐性ダウン 2 段階で差し引き 0 → 普通に効く
    const st2 = make({ skillIds: [] }, { skillIds: [123] });
    get(st2, "e1").ailments = { "26": { turns: 3, stages: 2, name: "耐性アップ" }, "24": { turns: 3, stages: 2, name: "耐性ダウン" } };
    const r2 = runTurn(st2, [{ actor: "a1", type: "skill", skillId: 123, target: "e1" }, { actor: "a2", type: "defend" }], () => 0.6);
    expect(r2.log[r2.log.length - 1].join()).toContain("麻痺 になった");
  });

  it("耐性アップ: 属性の弱点も 1 段階ぶん弱まる（ダメージが減る）", () => {
    const dmg = (ailments?: Record<string, { turns: number; stages: number }>) => {
      const st = make({ elementResist: { "1": "weak" }, skillIds: [] });
      if (ailments) get(st, "e1").ailments = ailments;
      const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 300, target: "e1" }, { actor: "a2", type: "defend" }], mid);
      return 999 - get(t, "e1").hp;
    };
    expect(dmg({ "26": { turns: 3, stages: 1 } })).toBeLessThan(dmg());
  });

  it("タイプ封印: 敵味方全体にかかり、そのタイプの特技だけ使えない（ほかのタイプは使える）。自動の行動も選ばない", () => {
    const t1 = runTurn(make(), [{ actor: "a1", type: "skill", skillId: 302 }, { actor: "a2", type: "defend" }], mid);
    for (const k of ["a1", "a2", "e1"]) expect(get(t1, k).ailments?.["27"]).toBeDefined();
    const t2 = runTurn(t1, [{ actor: "a1", type: "skill", skillId: 300, target: "e1" }, { actor: "a2", type: "defend" }], mid);
    expect(t2.log[t2.log.length - 1].join()).toContain("ほのお封じされていて かえん が使えない");
    const before = get(t1, "e1").hp;
    const t3 = runTurn(t1, [{ actor: "a1", type: "skill", skillId: 301, target: "e1" }, { actor: "a2", type: "defend" }], mid);
    expect(t3.log[t3.log.length - 1].join()).toContain("きりさく");
    expect(get(t3, "e1").hp).toBeLessThan(before);
    const auto = autoCommand(t1, { ...get(t1, "a1"), skillIds: [300, 301], tactic: "aggressive" });
    expect(auto).toMatchObject({ type: "skill", skillId: 301 });
  });

  it("自動の行動: 味方にも悪い効果がかかる敵味方全体の特技より、ほかの行動を選ぶ", () => {
    const st = make({ skillIds: [] });
    const auto = autoCommand(st, { ...get(st, "a1"), skillIds: [302], tactic: "weaken" });
    expect(auto?.type).toBe("fight");
  });

  describe("自動の行動: 敵味方全体のタイプ封印は、防げるダメージで見積もる", () => {
    // 敵の強いほのおの特技（味方に大きなダメージ）
    const blaze: SkillDef = { ...fire, id: 304, name: "ごうか", power: 400, mp_cost: 10, target: "all_enemies", typeId: 5 };
    const build = (e: Partial<FighterInput> = {}, a1: Partial<FighterInput> = {}, pvp = false) =>
      createBattle({
        allies: [
          ally(1, { stats: stats({ hp: 999, spd: 99 }), skillIds: [302], ...a1 }),
          ally(2, { stats: stats({ hp: 999, spd: 50 }) }),
        ],
        enemies: [1, 2].map((i) => enemy(i, { stats: stats({ hp: 999, mp: 99, spd: 1 }), skillIds: [304, 301], ...e })),
        skills: [...skills, blaze],
        statusEffects: defs,
        boss: false,
        pvp,
      });
    const pick = (st: ReturnType<typeof build>) => autoCommand(st, st.fighters.find((f) => f.key === "a1")!);

    it("敵が強いそのタイプの特技を持っていれば、結界を選ぶ", () => {
      expect(pick(build())).toMatchObject({ type: "skill", skillId: 302 });
    });
    it("敵がそのタイプの特技を持っていない・MP が足りなくて使えないなら、選ばない", () => {
      expect(pick(build({ skillIds: [301] }))?.type).toBe("fight");
      expect(pick(build({ stats: stats({ hp: 999, mp: 0, spd: 1 }) }))?.type).toBe("fight");
    });
    it("もう封じられている敵には数えない", () => {
      const st = build();
      for (const f of st.fighters) if (f.side === "enemy") f.ailments = { "27": { turns: 2, name: "ほのお封じ" } };
      expect(pick(st)?.type).toBe("fight");
    });
    it("自分たちの強いそのタイプの特技も封じてしまうなら、そのぶん下げる", () => {
      // 敵のほのおは弱く、こちらのほのおは強い → 封じると損
      const weakBlaze: SkillDef = { ...blaze, power: 60 };
      const st = createBattle({
        allies: [ally(1, { stats: stats({ hp: 999, mp: 99, spd: 99 }), skillIds: [302, 304] }), ally(2, { stats: stats({ hp: 999, mp: 99, spd: 50 }), skillIds: [304] })],
        enemies: [enemy(1, { stats: stats({ hp: 999, mp: 99, spd: 1 }), skillIds: [304] })],
        skills: [...skills, weakBlaze],
        statusEffects: defs,
        boss: false,
      });
      expect(pick(st)).not.toMatchObject({ skillId: 302 });
    });
    it("対戦の相手（自動で最善を選ぶ）は、ランダムに選ぶ敵より封じる価値が高い", () => {
      // ほのおの特技が相手のいちばん強い行動。対戦の相手は毎回それを選ぶが、探索の敵は 5 つの行動から 1/5 でしか選ばない
      const mk = (pvp: boolean) =>
        pick(
          createBattle({
            allies: [ally(1, { stats: stats({ hp: 999, spd: 99 }), skillIds: [302] }), ally(2, { stats: stats({ hp: 999, spd: 50 }) })],
            enemies: [1, 2].map((i) => enemy(i, { stats: stats({ hp: 999, mp: 99, spd: 1 }), skillIds: [304, 301, 123, 303] })),
            skills: [...skills, { ...blaze, power: 200 }],
            statusEffects: defs,
            boss: false,
            pvp,
          }),
        );
      expect(mk(true)).toMatchObject({ type: "skill", skillId: 302 });
      expect(mk(false)?.type).toBe("fight");
    });
  });
});

describe("○○ブレイク（自分の特技で、相手の耐性を下げて判定）", () => {
  const defs: StatusEffectDef[] = [...effects, { id: 23, name: "麻痺", effect_type: "paralysis", turnsMin: 1, turnsMax: 1 }];
  const paralyze: SkillDef = { ...weaken, id: 123, name: "しびれ", target: "enemy", effects: [{ status_effect_id: 23, chance: 100 }] };
  const blow: SkillDef = { ...fire, id: 12, name: "パンチ", attack_stat: "atk", defense_stat: "def", power: 100, element_id: null, typeId: 1, mp_cost: 0 };
  const make = (e: Partial<FighterInput>, a: Partial<FighterInput>) =>
    createBattle({
      allies: [ally(1, { skillIds: [1, 12, 123], ...a })],
      enemies: [enemy(1, { stats: stats({ hp: 999 }), ...e })],
      skills: [fire, blow, paralyze],
      statusEffects: defs,
      boss: false,
    });
  const run = (e: Partial<FighterInput>, a: Partial<FighterInput>, skillId: number, rand = mid) =>
    runTurn(make(e, a), [{ actor: "a1", type: "skill", skillId, target: "e1" }], rand);
  const dmg = (e: Partial<FighterInput>, a: Partial<FighterInput>, skillId: number) => 999 - run(e, a, skillId).fighters.find((f) => f.key === "e1")!.hp;

  it("属性ブレイク: 相手の属性耐性を段階ぶん低くして判定する（無効も貫ける）。ほかの属性には効かない", () => {
    const base = dmg({ elementResist: { "1": "resist" } }, {}, 1);
    expect(dmg({ elementResist: { "1": "resist" } }, { breaks: [{ kind: "element", id: 1, stages: 1 }] }, 1)).toBeGreaterThan(base);
    expect(dmg({ elementResist: { "1": "resist" } }, { breaks: [{ kind: "element", id: 2, stages: 1 }] }, 1)).toBe(base);
    expect(dmg({ elementResist: { "1": "immune" } }, {}, 1)).toBe(0);
    expect(dmg({ elementResist: { "1": "immune" } }, { breaks: [{ kind: "element", id: null, stages: 3 }] }, 1)).toBeGreaterThan(0);
  });

  it("タイプブレイク: タイプ耐性を下げて判定する", () => {
    expect(dmg({ typeResist: { "1": "resist" } }, {}, 12)).toBe(15);
    expect(dmg({ typeResist: { "1": "resist" } }, { breaks: [{ kind: "type", id: 1, stages: 1 }] }, 12)).toBe(25);
    expect(dmg({}, { breaks: [{ kind: "type", id: null, stages: 1 }] }, 12)).toBe(50); // 普通 → 弱点
  });

  it("状態異常ブレイク: 状態異常の耐性を下げて判定する（無効でも効くようになる）", () => {
    const log = (a: Partial<FighterInput>) => run({ statusResist: { "23": "immune" } }, a, 123, () => 0.1).log[0].join();
    expect(log({})).not.toContain("麻痺 になった");
    expect(log({ breaks: [{ kind: "status", id: 23, stages: 3 }] })).toContain("麻痺 になった");
  });

  it("反射・吸収は無効の 1 つ上: 1 段階のブレイクでは無効止まり（デバフもダメージも通らない）、2 段階で適応", () => {
    const log = (resist: "reflect" | "absorb", stages: number) =>
      run({ statusResist: { "23": resist } }, { breaks: [{ kind: "status", id: 23, stages }] }, 123, () => 0.01).log[0].join();
    for (const r of ["reflect", "absorb"] as const) {
      expect(log(r, 1)).not.toContain("麻痺 になった");
      expect(log(r, 1)).not.toContain("跳ね返");
      expect(log(r, 2)).toContain("麻痺 になった");
    }
    // タイプが反射・吸収でも同じ（1 段階なら無効でダメージ 0、2 段階で適応のダメージ）
    for (const r of ["reflect", "absorb"] as const) {
      expect(dmg({ typeResist: { "1": r } }, { breaks: [{ kind: "type", id: 1, stages: 1 }] }, 12)).toBe(0);
      expect(dmg({ typeResist: { "1": r } }, { breaks: [{ kind: "type", id: 1, stages: 2 }] }, 12)).toBeGreaterThan(0);
    }
  });

  it("相手の耐性そのものは変わらない", () => {
    const t = run({ elementResist: { "1": "resist" } }, { breaks: [{ kind: "element", id: 1, stages: 2 }] }, 1);
    expect(t.fighters.find((f) => f.key === "e1")!.elementResist).toEqual({ "1": "resist" });
  });
});

describe("ダメージチャレンジ", () => {
  const make = (turns: number, o: { allies?: FighterInput[]; enemies?: FighterInput[] } = {}) =>
    createBattle({
      allies: o.allies ?? [ally(1, { stats: stats({ atk: 80, spd: 50 }) })],
      enemies: o.enemies ?? [enemy(1, { isBoss: true, stats: stats({ hp: 30, atk: 1, spd: 1 }) })],
      skills: [],
      statusEffects: [],
      boss: true,
      challengeTurns: turns,
    });

  it("的は HP が減らず倒れない。与えたダメージは残り HP で頭打ちにせず数える", () => {
    let s = make(3);
    s = runTurn(s, [{ actor: "a1", type: "fight", target: "e1" }], () => 0.5);
    const e = s.fighters.find((f) => f.key === "e1")!;
    expect(e.hp).toBe(30);
    expect(e.fainted).toBe(false);
    expect(s.result).toBeNull();
    expect(s.challenge!.damage).toBeGreaterThan(30);
  });

  it("決めたターン数が終わると勝ち（won）で終わり、合計がログに出る", () => {
    let s = make(2);
    s = runTurn(s, [{ actor: "a1", type: "fight", target: "e1" }], () => 0.5);
    const after1 = s.challenge!.damage;
    s = runTurn(s, [{ actor: "a1", type: "fight", target: "e1" }], () => 0.5);
    expect(s.result).toBe("won");
    expect(s.challenge!.damage).toBeGreaterThan(after1);
    expect(s.log.at(-1)!.join("\n")).toContain(`与えたダメージの合計は ${s.challenge!.damage.toLocaleString()}`);
    expect(() => runTurn(s, [], () => 0.5)).toThrow();
  });

  it("味方が全滅したら負け（lost）。それまでのダメージは残る", () => {
    let s = make(10, {
      allies: [ally(1, { stats: stats({ hp: 5, def: 1, spd: 1 }) })],
      enemies: [enemy(1, { isBoss: true, stats: stats({ hp: 30, atk: 200, spd: 99 }) })],
    });
    s = runTurn(s, [{ actor: "a1", type: "fight", target: "e1" }], () => 0.5);
    expect(s.result).toBe("lost");
  });

  it("的の自爆では倒れない", () => {
    const boom: SkillDef = { ...fire, id: 9, name: "じばく", power: 10, mp_cost: 0, self: { faint: true } };
    let s = createBattle({
      allies: [ally(1, { stats: stats({ hp: 9999, def: 999, spd: 1 }) })],
      enemies: [enemy(1, { isBoss: true, skillIds: [9], stats: stats({ spd: 99 }) })],
      skills: [boom],
      statusEffects: [],
      boss: true,
      challengeTurns: 5,
    });
    s = runTurn(s, [{ actor: "a1", type: "defend" }], () => 0.5);
    expect(s.fighters.find((f) => f.key === "e1")!.fainted).toBe(false);
    expect(s.challenge!.damage).toBe(0);
  });
});

describe("結界", () => {
  const defs: StatusEffectDef[] = [
    { id: 40, name: "ほのお封じの結界", effect_type: "barrier", barrierKind: "type_seal", skillTypeId: 5, turnsMin: 3, turnsMax: 3 },
    { id: 41, name: "限界突破", effect_type: "barrier", barrierKind: "damage_cap", value: 99999, turnsMin: 3, turnsMax: 3 },
    { id: 42, name: "会心の場", effect_type: "barrier", barrierKind: "crit", value: 100, turnsMin: 3, turnsMax: 3 },
    { id: 43, name: "あべこべ", effect_type: "barrier", barrierKind: "reverse_heal", turnsMin: 2, turnsMax: 2 },
    { id: 44, name: "さかさま", effect_type: "barrier", barrierKind: "reverse_speed", turnsMin: 3, turnsMax: 3 },
    { id: 45, name: "必中の場", effect_type: "barrier", barrierKind: "accuracy", value: 30, turnsMin: 3, turnsMax: 3 },
  ];
  const flame: SkillDef = { ...fire, id: 300, name: "かえん", mp_cost: 0, typeId: 5 };
  const barrier = (id: number, statusId: number, name: string): SkillDef => ({
    ...weaken, id, name, mp_cost: 0, target: "everyone", effects: [{ status_effect_id: statusId, chance: 100 }],
  });
  const sealB = barrier(400, 40, "ほのお封じの結界");
  const capB = barrier(401, 41, "限界突破の結界");
  const critB = barrier(402, 42, "会心の結界");
  const revB = barrier(403, 43, "あべこべの結界");
  const spdB = barrier(404, 44, "さかさまの結界");
  const accB = barrier(406, 45, "必中の結界");
  const shaky: SkillDef = { ...fire, id: 407, name: "あてずっぽう", mp_cost: 0, accuracy: 60 };
  const big: SkillDef = { ...fire, id: 405, name: "メテオ", mp_cost: 0, power: 100000, element_id: null };
  const skills = [flame, sealB, capB, critB, revB, spdB, big, heal, accB, shaky];
  const make = (a: Partial<FighterInput> = {}, e: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { stats: stats({ spd: 99, mp: 999 }), skillIds: [300, 400, 401, 402, 403, 404, 405, 3, 406, 407], ...a })],
      enemies: [enemy(1, { stats: stats({ hp: 999999, spd: 1, def: 1 }), skillIds: [300], ...e })],
      skills,
      statusEffects: defs,
      boss: false,
    });
  const get = (st: ReturnType<typeof make>, key: string) => st.fighters.find((f) => f.key === key)!;
  const use = (st: ReturnType<typeof make>, skillId: number, target?: string, random = mid) =>
    runTurn(st, [{ actor: "a1", type: "skill", skillId, target }], random);

  it("張ると戦場にかかり（相手の数にかかわらず 1 回）、ターンが終わると切れる", () => {
    let st = use(make(), 400);
    expect(st.barrier).toMatchObject({ name: "ほのお封じの結界", turns: 2, effects: [{ kind: "type_seal", typeId: 5 }] });
    expect(st.log.at(-1)!.filter((l) => l.includes("張られた"))).toHaveLength(1);
    // 敵味方どちらもタイプの特技が使えない（「戦う」になる）
    expect(typeSealOf(st, get(st, "a1"), flame)?.def.name).toBe("ほのお封じの結界");
    expect(typeSealOf(st, get(st, "e1"), flame)?.def.name).toBe("ほのお封じの結界");
    st = use(st, 300, "e1");
    expect(st.log.at(-1)!.join()).toContain("ほのお封じの結界で 味方1 は かえん が使えない");
    st = runTurn(st, [{ actor: "a1", type: "defend" }], mid);
    expect(st.barrier ?? null).toBeNull();
    expect(st.log.at(-1)!.join()).toContain("ほのお封じの結界の効果が切れた");
  });

  it("反転の結界のあいだは、回復の特技を敵に使える（敵へのダメージ）。結界がなければ敵を選んでも味方に", () => {
    const healAll: SkillDef = { ...heal, id: 408, name: "みんないやし", mp_cost: 0, target: "all_allies" };
    const mk = () =>
      createBattle({
        allies: [ally(1, { stats: stats({ spd: 99, mp: 999 }), skillIds: [3, 403, 408] }), ally(2, { hp: 50 })],
        enemies: [enemy(1, { stats: stats({ hp: 999, spd: 1, atk: 1 }) }), enemy(2, { stats: stats({ hp: 999, spd: 1, atk: 1 }) })],
        skills: [...skills, healAll],
        statusEffects: defs,
        boss: false,
      });
    // 結界なし: 敵を選んでも味方に使う
    const plain = runTurn(mk(), [{ actor: "a1", type: "skill", skillId: 3, target: "e1" }], mid);
    expect(plain.fighters.find((f) => f.key === "e1")!.hp).toBe(999);
    let st = runTurn(mk(), [{ actor: "a1", type: "skill", skillId: 403 }], mid);
    // AI も敵に使う（結界が残っているうちに）
    const me = structuredClone(st.fighters.find((f) => f.key === "a1")!);
    me.skillIds = [3];
    expect(autoCommand(st, me)).toMatchObject({ type: "skill", skillId: 3, target: expect.stringMatching(/^e/) });
    // 1 体
    const one = runTurn(st, [{ actor: "a1", type: "skill", skillId: 3, target: "e1" }], mid);
    expect(one.fighters.find((f) => f.key === "e1")!.hp).toBeLessThan(999);
    expect(one.fighters.find((f) => f.key === "e2")!.hp).toBe(999);
    expect(one.fighters.find((f) => f.key === "a2")!.hp).toBeGreaterThanOrEqual(49);
    // 全体: 敵を 1 体選ぶと敵の全体
    st = runTurn(st, [{ actor: "a1", type: "skill", skillId: 408, target: "e2" }], mid);
    expect(st.fighters.filter((f) => f.side === "enemy").every((f) => f.hp < 999)).toBe(true);
  });

  it("別の結界を張ると上書きされる", () => {
    let st = use(make(), 400);
    st = use(st, 404);
    expect(st.barrier!.name).toBe("さかさまの結界");
    expect(st.log.at(-1)!.join()).toContain("ほのお封じの結界が消えた");
    expect(typeSealOf(st, get(st, "a1"), flame)).toBeUndefined();
  });

  it("ダメージ上限: 1 ヒットの上限が変わる", () => {
    const normal = use(make(), 405, "e1");
    expect(get(normal, "e1").stats.hp - get(normal, "e1").hp).toBe(999);
    let st = use(make(), 401);
    st = use(st, 405, "e1");
    expect(get(st, "e1").stats.hp - get(st, "e1").hp).toBeGreaterThan(999);
  });

  it("会心率アップ: 敵味方どちらの攻撃も会心が出やすくなる", () => {
    let st = use(make(), 402);
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(st.log.at(-1)!.join()).toContain("会心の一撃");
  });

  it("命中率アップ: 命中率に足され（100% まで）、外れていた攻撃が当たる", () => {
    const st0 = make();
    const a1 = get(st0, "a1");
    const e1 = get(st0, "e1");
    expect(hitRateOf(a1, e1, shaky, st0)).toBe(60);
    let st = use(st0, 406);
    expect(hitRateOf(get(st, "a1"), get(st, "e1"), shaky, st)).toBe(90);
    expect(hitRateOf(get(st, "a1"), get(st, "e1"), fire, st)).toBe(100);
    // 0.7: 結界なしなら外れ（60%）、結界ありなら当たる（90%）
    const hp = get(st, "e1").hp;
    st = use(st, 407, "e1", () => 0.7);
    expect(get(st, "e1").hp).toBeLessThan(hp);
    const miss = use(make(), 407, "e1", () => 0.7);
    expect(get(miss, "e1").hp).toBe(get(make(), "e1").hp);
    expect(barrierText({ kind: "accuracy", value: 30, name: "必中の場" })).toBe("命中率 +30%");
  });

  it("回復とダメージの反転: 攻撃で相手が回復し、回復の特技で HP が減る（ターンが切れたら元どおり）", () => {
    // 敵は攻撃が弱く（1 ダメージ）、回復は 30 ほど
    let st = make({ stats: stats({ spd: 99, mp: 999, hp: 1000 }) }, { skillIds: [], stats: stats({ hp: 999999, spd: 1, def: 1, atk: 1 }) });
    get(st, "e1").hp = 1000;
    get(st, "a1").hp = 500;
    st = use(st, 403);
    expect(st.barrier!.turns).toBe(1);
    const hp = get(st, "a1").hp;
    st = use(st, 3, "a1");
    expect(get(st, "a1").hp).toBeLessThan(hp - 10);
    expect(st.log.at(-1)!.join()).toContain("結界で反転した");
    expect(st.barrier ?? null).toBeNull();
    // 切れたあとは元どおり
    const hp2 = get(st, "a1").hp;
    st = use(st, 3, "a1");
    expect(get(st, "a1").hp).toBeGreaterThan(hp2 + 10);
    // 攻撃で相手が回復する
    let r = make({}, { skillIds: [], stats: stats({ hp: 999999, spd: 1, def: 1, atk: 1 }) });
    get(r, "e1").hp = 1000;
    r = use(r, 403);
    r = runTurn(r, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(get(r, "e1").hp).toBeGreaterThan(1000);
  });

  it("行動順の反転: 遅いほうから動く", () => {
    const order = (st: ReturnType<typeof make>) => {
      const lines = st.log.at(-1)!;
      return [lines.findIndex((l) => l.startsWith("味方1")), lines.findIndex((l) => l.startsWith("敵1"))];
    };
    const [a0, e0] = order(runTurn(make(), [{ actor: "a1", type: "fight", target: "e1" }], mid));
    expect(a0).toBeLessThan(e0);
    let st = use(make(), 404);
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    const [a1, e1] = order(st);
    expect(e1).toBeLessThan(a1);
  });

  it("オート: 相手だけが困るタイプ封印の結界は張り、張ってある自分に不利な結界は上書きしたい", () => {
    // 敵はほのおの特技しか持っておらず、味方は持っていない → 封じの結界は相手にだけ効く
    const st = make({ skillIds: [400] }, { skillIds: [300], stats: stats({ hp: 999999, spd: 1, def: 1, int: 200 }) });
    expect(autoCommand(st, get(st, "a1"))).toMatchObject({ type: "skill", skillId: 400 });
    // 味方だけが困る結界（味方がほのおの特技だけ）が張られていれば、別の結界で上書きしたい
    const mine = make({ skillIds: [300, 402], stats: stats({ spd: 99, int: 200 }) }, { skillIds: [] });
    mine.barrier = { name: "ほのお封じの結界", turns: 3, effects: [{ statusId: 40, name: "ほのお封じの結界", kind: "type_seal", value: null, typeId: 5 }] };
    expect(autoCommand(mine, get(mine, "a1"))).toMatchObject({ type: "skill", skillId: 402 });
  });
});

describe("蘇生", () => {
  const raise: SkillDef = { ...heal, id: 60, name: "そせい", mp_cost: 0, revive: { chance: 50, hpPercent: 50 } };
  const raiseAll: SkillDef = { ...raise, id: 61, name: "みんなそせい", target: "all_allies", revive: { chance: 100, hpPercent: 25 } };
  const make = (skills: SkillDef[], allies: FighterInput[]) =>
    createBattle({ allies, enemies: [enemy(1, { stats: stats({ hp: 999, atk: 1, spd: 1 }) })], skills, statusEffects: effects, boss: false });

  it("確率で、倒れた味方が最大 HP の % で生き返る（場にいたものはその場で起き上がる）", () => {
    const allies = [ally(1, { stats: stats({ spd: 99 }), skillIds: [60] }), ally(2, { hp: 0 })];
    // 倒れて場に残っている
    const onField = () => {
      const st = make([raise], allies);
      st.fighters.find((f) => f.key === "a2")!.onField = true;
      return st;
    };
    const ok = runTurn(onField(), [{ actor: "a1", type: "skill", skillId: 60, target: "a2" }], () => 0.3);
    const a2 = ok.fighters.find((f) => f.key === "a2")!;
    expect(a2.fainted).toBe(false);
    expect(a2.hp).toBe(50);
    expect(a2.onField).toBe(true);
    expect(ok.log[0].join()).toContain("味方2 は生き返った！");
    // 確率に外れると生き返らない
    const ng = runTurn(onField(), [{ actor: "a1", type: "skill", skillId: 60, target: "a2" }], () => 0.7);
    expect(ng.fighters.find((f) => f.key === "a2")!.fainted).toBe(true);
    expect(ng.log[0].join()).toContain("生き返らなかった");
  });

  it("味方全体: 倒れた仲間の全員。場から外れていた仲間はスタンバイに戻る。状態は消える", () => {
    const allies = [ally(1, { stats: stats({ spd: 99 }), skillIds: [61] }), ally(2, { hp: 0 }), ally(3, { hp: 0 })];
    const st = make([raiseAll], allies);
    const a3 = st.fighters.find((f) => f.key === "a3")!;
    a3.onField = false;
    a3.downs.atk = 2;
    const t = runTurn(st, [{ actor: "a1", type: "skill", skillId: 61 }], mid);
    const r2 = t.fighters.find((f) => f.key === "a2")!;
    const r3 = t.fighters.find((f) => f.key === "a3")!;
    expect([r2.fainted, r3.fainted]).toEqual([false, false]);
    expect(r2.hp).toBe(25);
    expect(r3.onField).toBe(false);
    expect(r3.downs.atk).toBe(0);
  });

  it("倒れた仲間がいなければ何も起きない。AI は倒れた仲間がいるときだけ使う", () => {
    const allies = [ally(1, { stats: stats({ spd: 99 }), skillIds: [61], tactic: "careful" }), ally(2)];
    const st = make([raiseAll], allies);
    expect(runTurn(st, [{ actor: "a1", type: "skill", skillId: 61 }], mid).log[0].join()).toContain("倒れた仲間はいない");
    const me = st.fighters.find((f) => f.key === "a1")!;
    expect(autoCommand(st, me)?.type).toBe("fight");
    st.fighters.find((f) => f.key === "a2")!.fainted = true;
    expect(autoCommand(st, me)).toMatchObject({ type: "skill", skillId: 61 });
  });
});

describe("自動蘇生", () => {
  const reraise: StatusEffectDef = { id: 70, name: "リレイズ", effect_type: "auto_revive", turnsMin: 3, turnsMax: 3, value: 25, chance: 100 };
  const halfRaise: StatusEffectDef = { ...reraise, id: 71, name: "きまぐれリレイズ", chance: 50 };
  const big: SkillDef = { ...fire, id: 72, name: "メテオ", mp_cost: 0, power: 100000, element_id: null };
  const give: SkillDef = { ...heal, id: 73, name: "リレイズをかける", category: "support", power: 0, mp_cost: 0, effects: [{ status_effect_id: 70, chance: 100 }] };
  const make = (status: StatusEffectDef) => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ spd: 99 }), skillIds: [72, 73] })],
      enemies: [enemy(1), enemy(2)],
      skills: [big, give],
      statusEffects: [...effects, reraise, halfRaise],
      boss: false,
    });
    st.fighters.find((f) => f.key === "e1")!.ailments = { [String(status.id)]: { name: status.name, turns: 3 } };
    return st;
  };

  it("倒れるとその場で最大 HP の % で生き返り、状態は消える。もう一度倒れたら倒れたまま", () => {
    let t = runTurn(make(reraise), [{ actor: "a1", type: "skill", skillId: 72, target: "e1" }], mid);
    const e1 = t.fighters.find((f) => f.key === "e1")!;
    expect(e1.fainted).toBe(false);
    expect(e1.hp).toBe(25);
    expect(e1.ailments?.["70"]).toBeUndefined();
    expect(t.log[0].join()).toContain("リレイズの力で");
    t = runTurn(t, [{ actor: "a1", type: "skill", skillId: 72, target: "e1" }], mid);
    expect(t.fighters.find((f) => f.key === "e1")!.fainted).toBe(true);
  });

  it("確率に外れると倒れたまま（状態は消える）", () => {
    const t = runTurn(make(halfRaise), [{ actor: "a1", type: "skill", skillId: 72, target: "e1" }], () => 0.7);
    const e1 = t.fighters.find((f) => f.key === "e1")!;
    expect(e1.fainted).toBe(true);
    expect(e1.ailments?.["71"]).toBeUndefined();
    expect(t.log[0].join()).toContain("届かなかった");
  });

  it("ターンの終わりに数えて切れる。AI は味方にかけたがる", () => {
    let st = make(reraise);
    st.fighters.find((f) => f.key === "e1")!.ailments = {};
    st = runTurn(st, [{ actor: "a1", type: "skill", skillId: 73, target: "a1" }], mid);
    expect(st.fighters.find((f) => f.key === "a1")!.ailments?.["70"]?.turns).toBe(2);
    // もうかかっていればかけない。切れていればかけたがる
    const me = st.fighters.find((f) => f.key === "a1")!;
    me.skillIds = [73];
    me.tactic = "support";
    expect(autoCommand(st, me)?.type).toBe("fight");
    me.ailments = {};
    me.tactic = "support";
    expect(autoCommand(st, me)).toMatchObject({ type: "skill", skillId: 73 });
  });
});

describe("ボスの行動の決まり", () => {
  const slam: SkillDef = { ...fire, id: 80, name: "メガトンプレス", mp_cost: 0, power: 30, element_id: null };
  const quake: SkillDef = { ...fire, id: 81, name: "大地震", mp_cost: 0, power: 30, element_id: null, target: "all_enemies" };
  const make = (pattern: BossPattern) => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ hp: 9999, spd: 1 }) }), ally(2, { stats: stats({ hp: 9999, spd: 1 }) })],
      enemies: [enemy(1, { isBoss: true, skillIds: [80], stats: stats({ hp: 1000, spd: 99 }) })],
      skills: [slam, quake],
      statusEffects: effects,
      boss: true,
    });
    st.fighters.find((f) => f.key === "e1")!.pattern = pattern;
    return st;
  };
  const defend = [
    { actor: "a1", type: "defend" },
    { actor: "a2", type: "defend" },
  ] as Command[];

  it("決まったターンに決まった特技を使う（覚えていない特技も使える）", () => {
    let st = make({ rules: [{ when: "turn", from: 2, every: 2, skillId: 81, text: "揺れろ！" }] });
    const used: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      st = runTurn(st, defend, () => 0.99);
      used.push(st.log[i].join().includes("大地震"));
    }
    expect(used).toEqual([false, true, false, true]);
    expect(st.log[1].join()).toContain("揺れろ！");
  });

  it("溜め: そのターンは溜めるだけで、次のターンに放つ", () => {
    let st = make({ rules: [{ when: "turn", from: 1, every: 0, skillId: 81, charge: true }] });
    st = runTurn(st, defend, mid);
    const e1 = st.fighters.find((f) => f.key === "e1")!;
    expect(e1.charging?.name).toBe("大地震");
    expect(st.log[0].join()).toContain("力を溜めている");
    expect(st.fighters.find((f) => f.key === "a1")!.hp).toBe(9999);
    st = runTurn(st, defend, mid);
    expect(st.fighters.find((f) => f.key === "e1")!.charging).toBeNull();
    expect(st.log[1].join()).toContain("大地震");
    expect(st.fighters.find((f) => f.key === "a1")!.hp).toBeLessThan(9999);
  });

  it("溜めているときに封印されると、溜めた力は消える", () => {
    let st = make({ rules: [{ when: "turn", from: 1, every: 0, skillId: 81, charge: true }] });
    st = runTurn(st, defend, mid);
    st.fighters.find((f) => f.key === "e1")!.ailments = { "3": { name: "封印", turns: 3 } };
    st.statusEffects["3"] = { id: 3, name: "封印", effect_type: "seal", turnsMin: 3, turnsMax: 3 };
    st = runTurn(st, defend, mid);
    expect(st.fighters.find((f) => f.key === "e1")!.charging).toBeNull();
    expect(st.log[1].join()).toContain("溜めた力が消えた");
  });

  it("HP が % 以下になった最初のターンに 1 回だけ使う", () => {
    let st = make({ rules: [{ when: "hp", hpPercent: 50, skillId: 81 }] });
    st = runTurn(st, defend, () => 0.99);
    expect(st.log[0].join()).not.toContain("大地震");
    st.fighters.find((f) => f.key === "e1")!.hp = 400;
    st = runTurn(st, defend, () => 0.99);
    expect(st.log[1].join()).toContain("大地震");
    st = runTurn(st, defend, () => 0.99);
    expect(st.log[2].join()).not.toContain("大地震");
  });

  it("考えて動く: 決まりに当てはまらないターンは、オートと同じように選ぶ", () => {
    const st = make({ smart: true, rules: [] });
    const cmd = bossCommand(st, st.fighters.find((f) => f.key === "e1")!);
    expect(cmd).not.toBeNull();
    expect(bossCommand(make({ rules: [] }), make({ rules: [] }).fighters.find((f) => f.key === "e1")!)).toBeNull();
  });
});

describe("ボスのフェーズ移行", () => {
  const hit: SkillDef = { ...fire, id: 90, name: "一撃", mp_cost: 0, power: 100000, element_id: null };
  const rage: SkillDef = { ...fire, id: 91, name: "怒りの咆哮", mp_cost: 0, power: 30, element_id: null, target: "all_enemies" };
  const make = (phases: BossPhase[]) => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ hp: 9999, spd: 99 }), skillIds: [90] })],
      enemies: [enemy(1, { isBoss: true, skillIds: [], stats: stats({ hp: 1000, atk: 50, spd: 1 }) })],
      skills: [hit, rage],
      statusEffects: effects,
      boss: true,
    });
    st.fighters.find((f) => f.key === "e1")!.pattern = { rules: [], phases };
    return st;
  };

  it("HP が % 以下になると 1 回だけ起き、特技・決まり・ステータスが変わり、状態異常が消えて回復する", () => {
    let st = make([
      { hpPercent: 50, name: "第二形態", text: "本気を見せよう", skillIds: [91], rules: [{ when: "turn", from: 1, every: 1, skillId: 91 }], cleanse: true, healPercent: 20, stats: { atk: 50 } },
    ]);
    const e1 = st.fighters.find((f) => f.key === "e1")!;
    e1.hp = 600;
    e1.downs = { ...e1.downs, def: 2 };
    st.fighters.find((f) => f.key === "a1")!.stats.atk = 1;
    // 少しだけ削って 50 % 以下に
    e1.hp = 501;
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    const b = st.fighters.find((f) => f.key === "e1")!;
    expect(st.log[0].join()).toContain("第二形態");
    expect(st.log[0].join()).toContain("本気を見せよう");
    expect(b.skillIds).toEqual([91]);
    expect(b.stats.atk).toBe(75);
    expect(b.downs.def).toBe(0);
    expect(b.hp).toBeGreaterThan(600);
    // そのターンの行動はもう決まっている。入れ替えた決まりは次のターンから
    expect(st.log[0].join()).not.toContain("怒りの咆哮");
    // 2 回目は起きない
    b.hp = 100;
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(st.log[1].join()).toContain("怒りの咆哮");
    expect(st.log[1].join()).not.toContain("第二形態");
  });

  it("倒れたときは起きない", () => {
    const st0 = make([{ hpPercent: 50, name: "第二形態", healPercent: 100 }]);
    st0.fighters.find((f) => f.key === "e1")!.hp = 600;
    const st = runTurn(st0, [{ actor: "a1", type: "skill", skillId: 90, target: "e1" }], mid);
    expect(st.fighters.find((f) => f.key === "e1")!.fainted).toBe(true);
    expect(st.log[0].join()).not.toContain("第二形態");
  });
});

describe("核の守り", () => {
  const make = (percent: number) => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ atk: 200, spd: 99 }) })],
      enemies: [enemy(1, { isBoss: true, stats: stats({ hp: 900, def: 1 }) }), enemy(2, { stats: stats({ hp: 50, def: 1 }) })],
      skills: [],
      statusEffects: effects,
      boss: true,
    });
    st.fighters.find((f) => f.key === "e1")!.pattern = { rules: [], shield: { percent, keys: ["e2"] } };
    return st;
  };
  const hpOf = (st: ReturnType<typeof make>, k: string) => st.fighters.find((f) => f.key === k)!.hp;

  it("核が残っている間はダメージが減り、100 % なら効かない", () => {
    const half = runTurn(make(50), [{ actor: "a1", type: "fight", target: "e1" }], mid);
    const none = runTurn(make(0), [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(900 - hpOf(half, "e1")).toBeLessThan((900 - hpOf(none, "e1")) * 0.6);
    expect(half.log[0].join()).toContain("核に守られている");
    const full = runTurn(make(100), [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(hpOf(full, "e1")).toBe(900);
    expect(full.log[0].join()).toContain("ダメージを受けない");
  });

  it("核を倒すと守りが消え、オートは核を先に狙う", () => {
    let st = make(100);
    expect((autoCommand(st, st.fighters.find((f) => f.key === "a1")!) as { target?: string })?.target).toBe("e2");
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e2" }], mid);
    expect(st.fighters.find((f) => f.key === "e2")!.fainted).toBe(true);
    expect(st.log[0].join()).toContain("守っていた力が消えた");
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(hpOf(st, "e1")).toBeLessThan(900);
  });
});

describe("核が砕けるとボスの HP が減る", () => {
  it("核が倒れるたびに最大 HP の % ぶん減り、0 になれば倒れる", () => {
    let st = createBattle({
      allies: [ally(1, { stats: stats({ atk: 200, spd: 99 }) })],
      enemies: [enemy(1, { isBoss: true, stats: stats({ hp: 1000 }) }), enemy(2, { stats: stats({ hp: 30, def: 1 }) }), enemy(3, { stats: stats({ hp: 30, def: 1 }) })],
      skills: [],
      statusEffects: effects,
      boss: true,
    });
    st.fighters.find((f) => f.key === "e1")!.pattern = { rules: [], shield: { percent: 0, breakPercent: 40, keys: ["e2", "e3"] } };
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e2" }], mid);
    expect(st.fighters.find((f) => f.key === "e1")!.hp).toBe(600);
    expect(st.log[0].join()).toContain("核が砕けた");
    st.fighters.find((f) => f.key === "e1")!.hp = 300;
    st = runTurn(st, [{ actor: "a1", type: "fight", target: "e3" }], mid);
    expect(st.fighters.find((f) => f.key === "e1")!.fainted).toBe(true);
    expect(st.result).toBe("won");
  });
});

describe("ボスのターン制限", () => {
  const big: SkillDef = { ...fire, id: 95, name: "終焉の光", mp_cost: 0, power: 30, element_id: null, target: "all_enemies" };
  const make = (limit: BossPattern["limit"]) => {
    const st = createBattle({
      allies: [ally(1, { stats: stats({ hp: 9999 }) })],
      enemies: [enemy(1, { isBoss: true, stats: stats({ hp: 9999 }) })],
      skills: [big],
      statusEffects: effects,
      boss: true,
    });
    st.fighters.find((f) => f.key === "e1")!.pattern = { rules: [], limit };
    return st;
  };
  const defend = [{ actor: "a1", type: "defend" }] as Command[];

  it("lose: 決めたターンが終わると時間切れで負け", () => {
    let st = make({ turns: 2, mode: "lose", text: "時間だ" });
    st = runTurn(st, defend, mid);
    expect(st.result).toBeFalsy();
    st = runTurn(st, defend, mid);
    expect(st.result).toBe("lost");
    expect(st.log[1].join()).toContain("時間切れ");
    expect(st.log[1].join()).toContain("時間だ");
    expect(st.log[1].join()).not.toContain("全滅");
  });

  it("skill: 次のターンから毎ターン決めた特技を使う", () => {
    let st = make({ turns: 1, mode: "skill", skillId: 95, text: "もう終わりだ" });
    st = runTurn(st, defend, () => 0.99);
    expect(st.log[0].join()).not.toContain("終焉の光");
    st = runTurn(st, defend, () => 0.99);
    expect(st.log[1].join()).toContain("終焉の光");
    expect(st.log[1].join()).toContain("もう終わりだ");
    st = runTurn(st, defend, () => 0.99);
    expect(st.log[2].join()).toContain("終焉の光");
    expect(st.log[2].join()).not.toContain("もう終わりだ");
  });
});

describe("ボスの怒り", () => {
  const roar: SkillDef = { ...fire, id: 96, name: "怒りの一撃", mp_cost: 99, power: 10, element_id: null, target: "enemy" };
  const flame: SkillDef = { ...fire, id: 97, name: "火の玉", mp_cost: 0, element_id: 1, typeId: 1 };
  const make = (rages: NonNullable<BossPattern["rages"]>) => {
    const st = createBattle({
      allies: [ally(1, { skillIds: [97], stats: stats({ hp: 9999, spd: 99 }) })],
      enemies: [enemy(1, { isBoss: true, stats: stats({ hp: 9999, spd: 1 }) })],
      skills: [roar, flame],
      statusEffects: effects,
      boss: true,
    });
    st.fighters.find((f) => f.key === "e1")!.pattern = { rules: [], rages };
    return st;
  };
  const fireAt = [{ actor: "a1", type: "skill", skillId: 97, target: "e1" }] as Command[];
  const fight = [{ actor: "a1", type: "fight", target: "e1" }] as Command[];
  const e1 = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "e1")!;

  it("決めた属性の攻撃を count 回受けると怒り、ステータスが上がって反撃する（MP は使わない）", () => {
    let st = make([{ elementIds: [1], typeIds: [], count: 2, skillId: 96, stats: { atk: 50 }, text: "許さん！" }]);
    const atk = e1(st).stats.atk;
    st = runTurn(st, fireAt, mid);
    expect(st.log[0].join()).not.toContain("怒った");
    expect(e1(st).rageHits?.[0]).toBe(1);
    // 「戦う」（属性なし）は数えない
    st = runTurn(st, fight, mid);
    expect(e1(st).rageHits?.[0]).toBe(1);
    st = runTurn(st, fireAt, mid);
    const log = st.log[2].join();
    expect(log).toContain("怒った");
    expect(log).toContain("許さん！");
    expect(log).toContain("怒りの一撃");
    expect(e1(st).stats.atk).toBe(Math.round(atk * 1.5));
    expect(e1(st).rageHits?.[0]).toBe(0);
    expect(e1(st).rageTimes?.[0]).toBe(1);
    expect(st.events![2].flatMap((g) => g.effects).some((e) => e.kind === "rage")).toBe(true);
  });

  it("どちらも空ならどんな攻撃でも数える。上限まで怒ったら、それ以上は怒らない", () => {
    let st = make([{ elementIds: [], typeIds: [], count: 1, stats: { def: 10 }, max: 1 }]);
    st = runTurn(st, fight, mid);
    expect(st.log[0].join()).toContain("怒った");
    st = runTurn(st, fight, mid);
    expect(st.log[1].join()).not.toContain("怒った");
    expect(e1(st).rageTimes?.[0]).toBe(1);
  });

  it("眠っているときは、怒ってもすぐには反撃しない", () => {
    let st = make([{ elementIds: [], typeIds: [1], count: 1, skillId: 96 }]);
    e1(st).ailments = { "25": { turns: 3, name: "眠り" } };
    st.statusEffects = { ...st.statusEffects, "25": { id: 25, name: "眠り", effect_type: "sleep", turnsMin: 3, turnsMax: 3, chance: 0 } };
    st = runTurn(st, fireAt, mid);
    expect(st.log[0].join()).toContain("怒った");
    expect(st.log[0].join()).not.toContain("怒りの一撃");
  });
});

describe("反転の結界とオート・ダメージチャレンジ", () => {
  const rev = { name: "あべこべ", turns: 3, effects: [{ statusId: 43, name: "あべこべ", kind: "reverse_heal" as const, value: null, typeId: null }] };
  const make = (skillIds: number[], challengeTurns?: number) => {
    const st = createBattle({
      allies: [ally(1, { skillIds, stats: stats({ mp: 999 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 500, spd: 1 }) })],
      skills: [heal],
      statusEffects: effects,
      boss: true,
      challengeTurns,
    });
    st.barrier = rev;
    return st;
  };

  it("攻撃が相手の回復になるだけなら、オートは攻撃せずに防御する", () => {
    const st = make([]);
    st.fighters.find((f) => f.key === "e1")!.hp = 300;
    expect(autoCommand(st, st.fighters[0])).toMatchObject({ type: "defend" });
    // 満タンの相手でも（回復 0 の攻撃より防御）
    const full = make([]);
    expect(autoCommand(full, full.fighters[0])).toMatchObject({ type: "defend" });
    // 回復の特技があれば、相手に使ってダメージにする
    const withHeal = make([3]);
    withHeal.fighters.find((f) => f.key === "e1")!.hp = 300;
    expect(autoCommand(withHeal, withHeal.fighters[0])).toMatchObject({ type: "skill", skillId: 3, target: "e1" });
  });

  it("ダメージチャレンジの的にも反転が効く: 攻撃は数えず、回復の特技がダメージとして数える", () => {
    const st = make([3], 5);
    const hit = runTurn(st, [{ actor: "a1", type: "fight", target: "e1" }], mid);
    expect(hit.challenge!.damage).toBe(0);
    const healed = runTurn(st, [{ actor: "a1", type: "skill", skillId: 3, target: "e1" }], mid);
    expect(healed.challenge!.damage).toBeGreaterThan(0);
    // オートも回復の特技を的に使う
    expect(autoCommand(st, st.fighters[0])).toMatchObject({ type: "skill", skillId: 3, target: "e1" });
  });
});

describe("オートの行動は実行する直前に選び直す", () => {
  const make = () =>
    createBattle({
      allies: [ally(1, { skillIds: [1], stats: stats({ spd: 99, mp: 999 }) })],
      enemies: [enemy(1, { elementResist: { "1": "absorb" }, stats: stats({ hp: 999, spd: 1, atk: 0 }) }), enemy(2, { stats: stats({ hp: 999, spd: 1, atk: 0 }) })],
      skills: [fire],
      statusEffects: effects,
      boss: true,
    });
  const hp = (st: ReturnType<typeof make>, k: string) => st.fighters.find((f) => f.key === k)!.hp;

  it("選んだあとで状況が変わっていたら（吸収する相手を狙っていた）、いまの状況で選び直す", () => {
    const st = make();
    st.fighters.find((f) => f.key === "e1")!.hp = 500;
    const after = runTurn(st, [{ actor: "a1", type: "skill", skillId: 1, target: "e1", auto: true }], mid);
    // 吸収されず（ひのこ以外を選ぶ）、どちらかにダメージが入る
    expect(hp(after, "e1")).toBeLessThanOrEqual(500);
    expect(hp(after, "e1") < 500 || hp(after, "e2") < 999).toBe(true);
  });

  it("手で選んだコマンドはそのまま", () => {
    const st = make();
    st.fighters.find((f) => f.key === "e1")!.hp = 500;
    const after = runTurn(st, [{ actor: "a1", type: "skill", skillId: 1, target: "e1" }], mid);
    expect(hp(after, "e1")).toBeGreaterThan(500);
  });
});

describe("属性・タイプを指定した被ダメージ減少", () => {
  const typed: SkillDef = { ...fire, id: 61, name: "かみつく", element_id: null, mp_cost: 0, typeId: 7 };
  const lost = (damageTakenBy: FighterInput["damageTakenBy"], c: Command) => {
    const st = createBattle({
      allies: [ally(1, { skillIds: [1, 61], stats: stats({ mp: 999, spd: 99 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 9999, spd: 1, atk: 0 }), ...(damageTakenBy ? { damageTakenBy } : {}) })],
      skills: [{ ...fire, mp_cost: 0 }, typed],
      statusEffects: effects,
      boss: false,
    });
    return 9999 - runTurn(st, [c], mid).fighters.find((f) => f.key === "e1")!.hp;
  };
  const useFire: Command = { actor: "a1", type: "skill", skillId: 1, target: "e1" };
  const bite: Command = { actor: "a1", type: "skill", skillId: 61, target: "e1" };
  const fight: Command = { actor: "a1", type: "fight", target: "e1" };

  it("属性が合う攻撃だけ減る（「戦う」は属性なし）", () => {
    const by = [{ elementId: 1, typeId: null, rate: 0.5 }];
    expect(lost(by, useFire)).toBeCloseTo(lost(undefined, useFire) * 0.5, -1);
    expect(lost(by, fight)).toBe(lost(undefined, fight));
  });
  it("状態異常の被ダメージ増減も、属性・タイプを指定したら合う攻撃だけ", () => {
    const frail: StatusEffectDef = { id: 70, name: "ほのおに弱い", effect_type: "damage_taken", value: 100, turnsMin: 2, turnsMax: 2, elementId: 1 };
    const any: StatusEffectDef = { id: 71, name: "もろい", effect_type: "damage_taken", value: 50, turnsMin: 2, turnsMax: 2 };
    const s0 = { statusEffects: { "70": frail, "71": any } };
    const f = { ailments: { "70": { turns: 2, name: "ほのおに弱い" }, "71": { turns: 2, name: "もろい" } } };
    expect(damageTakenOf(s0, f, { element_id: 1, typeId: null })).toBeCloseTo(3);
    expect(damageTakenOf(s0, f, { element_id: 2, typeId: null })).toBeCloseTo(1.5);
    expect(damageTakenOf(s0, f, FIGHT)).toBeCloseTo(1.5);
  });
  it("タイプが合う攻撃だけ。属性とタイプの両方を指定したら両方が合うときだけ", () => {
    expect(lost([{ elementId: null, typeId: 7, rate: 0.5 }], bite)).toBeCloseTo(lost(undefined, bite) * 0.5, -1);
    expect(lost([{ elementId: 1, typeId: 7, rate: 0.5 }], bite)).toBe(lost(undefined, bite));
  });
});

describe("即死", () => {
  const death: StatusEffectDef = { id: 80, name: "即死", effect_type: "instant_death" };
  const reraise: StatusEffectDef = { id: 81, name: "リレイズ", effect_type: "auto_revive", turnsMin: 3, turnsMax: 3, value: 25, chance: 100 };
  const curse: SkillDef = { ...fire, id: 90, name: "のろい", category: "support", power: 0, mp_cost: 0, target: "enemy", element_id: null, effects: [{ status_effect_id: 80, chance: 100 }] };
  const make = (e: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { skillIds: [90], stats: stats({ spd: 99 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 9999, spd: 1, atk: 0 }), ...e }), enemy(2, { stats: stats({ hp: 9999, spd: 1, atk: 0 }) })],
      skills: [curse],
      statusEffects: [...effects, death, reraise],
      boss: false,
    });
  const use = (st: ReturnType<typeof make>) => runTurn(st, [{ actor: "a1", type: "skill", skillId: 90, target: "e1" }], mid);
  const e1 = (st: ReturnType<typeof make>) => st.fighters.find((f) => f.key === "e1")!;

  it("かかった時点で HP が 0 になって倒れ、状態は残らない", () => {
    const t = use(make());
    expect(e1(t).fainted).toBe(true);
    expect(e1(t).hp).toBe(0);
    expect(e1(t).ailments?.["80"]).toBeUndefined();
    expect(t.log[0].join("\n")).toContain("即死で命を落とした");
  });
  it("耐性で防げる（無効なら効かない）", () => {
    const t = use(make({ statusResist: { "80": "immune" } }));
    expect(e1(t).fainted).toBe(false);
    expect(e1(t).hp).toBe(9999);
  });
  it("自動蘇生は効き、生き返っても即死は引き継がない", () => {
    const st = make();
    e1(st).ailments = { "81": { turns: 3, name: "リレイズ" } };
    const t = use(st);
    expect(e1(t).fainted).toBe(false);
    expect(e1(t).hp).toBeGreaterThan(0);
    expect(e1(t).ailments?.["80"]).toBeUndefined();
  });
  it("オートは即死の特技を相手に使う", () => {
    const st = make();
    expect(autoCommand(st, st.fighters[0])).toMatchObject({ type: "skill", skillId: 90 });
  });
});

describe("道連れ", () => {
  const bond: StatusEffectDef = { id: 85, name: "道連れ", effect_type: "destiny_bond", turnsMin: 2, turnsMax: 2, chance: 100 };
  const half: StatusEffectDef = { ...bond, id: 86, chance: 50 };
  const reraise: StatusEffectDef = { id: 87, name: "リレイズ", effect_type: "auto_revive", turnsMin: 3, turnsMax: 3, value: 25, chance: 100 };
  const pledge: SkillDef = {
    ...fire, id: 95, name: "みちづれ", category: "support", power: 0, mp_cost: 0, target: "self", element_id: null, effects: [],
    self: { effects: [{ status_effect_id: 85, chance: 100 }] },
  };
  const make = (e: Partial<FighterInput> = {}) =>
    createBattle({
      allies: [ally(1, { skillIds: [95], stats: stats({ hp: 50, spd: 99 }) })],
      enemies: [enemy(1, { stats: stats({ hp: 999, atk: 999, spd: 1 }), ...e })],
      skills: [pledge],
      statusEffects: [...effects, bond, half, reraise],
      boss: false,
      pvp: true,
    });
  const get1 = (st: ReturnType<typeof make>, k: string) => st.fighters.find((f) => f.key === k)!;
  const turn = (st: ReturnType<typeof make>, random = mid) =>
    runTurn(st, [{ actor: "a1", type: "skill", skillId: 95 }], random, [{ actor: "e1", type: "fight", target: "a1" }]);

  it("かかっているあいだに相手の攻撃で倒されると、倒した相手も倒れる", () => {
    const t = turn(make());
    expect(get1(t, "a1").fainted).toBe(true);
    expect(get1(t, "e1").fainted).toBe(true);
    expect(get1(t, "e1").hp).toBe(0);
    expect(t.log[0].join("\n")).toContain("敵1 を道連れにした！");
  });
  it("倒した相手の耐性で防げる", () => {
    const t = turn(make({ statusResist: { "85": "immune" } }));
    expect(get1(t, "a1").fainted).toBe(true);
    expect(get1(t, "e1").fainted).toBe(false);
  });
  it("確率に外れると道連れにならない", () => {
    const st = make();
    get1(st, "a1").ailments = { "86": { turns: 2, name: "道連れ" } };
    const t = runTurn(st, [{ actor: "a1", type: "defend" }], () => 0.99, [{ actor: "e1", type: "fight", target: "a1" }]);
    expect(get1(t, "a1").fainted).toBe(true);
    expect(get1(t, "e1").fainted).toBe(false);
    expect(t.log[0].join("\n")).toContain("道連れを逃れた");
  });
  it("自動蘇生で起き上がったら発動しない。ターンの終わりに数えて切れる", () => {
    const st = make();
    get1(st, "a1").ailments = { "85": { turns: 1, name: "道連れ" }, "87": { turns: 3, name: "リレイズ" } };
    const t = runTurn(st, [{ actor: "a1", type: "defend" }], mid, [{ actor: "e1", type: "fight", target: "a1" }]);
    expect(get1(t, "a1").fainted).toBe(false);
    expect(get1(t, "e1").fainted).toBe(false);
    const quiet = make({ stats: stats({ hp: 999, atk: 0, spd: 1 }) });
    get1(quiet, "a1").ailments = { "85": { turns: 1, name: "道連れ" } };
    const t2 = runTurn(quiet, [{ actor: "a1", type: "defend" }], mid, [{ actor: "e1", type: "defend" }]);
    expect(get1(t2, "a1").ailments?.["85"]).toBeUndefined();
  });
  it("オートは HP が減っているときに道連れを使う（満タンなら使わない）", () => {
    const st = make();
    expect(autoCommand(st, get1(st, "a1"))?.type).not.toBe("skill");
    get1(st, "a1").hp = 5;
    expect(autoCommand(st, get1(st, "a1"))).toMatchObject({ type: "skill", skillId: 95 });
  });
});
