import { describe, expect, it } from "vitest";
import { FIGHT_TICK, FISH_LEVELS, THRASH_WARN_MS, simulateFight, startFight, stepFight, thrashTimes, type FightInput } from "./fishing";

const spec = FISH_LEVELS[4].fight!;

/** 暴れる前に離し、テンションを見ながら巻く記録 */
function goodPlay(seed: number): FightInput[] {
  const thrashes = thrashTimes(spec, seed);
  const inputs: FightInput[] = [];
  let s = startFight(spec);
  let hold = false;
  while (s.result === "ongoing") {
    const now = s.tick * FIGHT_TICK;
    const next = !thrashes.some((t) => t > now && t - now <= THRASH_WARN_MS) && s.tension < 65;
    if (next !== hold) inputs.push({ t: now, down: next });
    hold = next;
    s = stepFight(spec, thrashes, s, hold);
  }
  return inputs;
}

describe("釣りのファイト", () => {
  it("暴れる時刻は乱数の種で決まり、コマの刻みにそろう", () => {
    expect(thrashTimes(spec, 42)).toEqual(thrashTimes(spec, 42));
    expect(thrashTimes(spec, 42)).not.toEqual(thrashTimes(spec, 43));
    for (const t of thrashTimes(spec, 42)) expect(t % FIGHT_TICK).toBe(0);
  });
  it("押しっぱなしは糸が切れ、何もしなければ逃げられる", () => {
    expect(simulateFight(spec, 1, [{ t: 0, down: true }]).result).toBe("snapped");
    expect(simulateFight(spec, 1, []).result).toBe("escaped");
  });
  it("うまく操作すれば釣れる。同じ記録なら何度計算しても同じ結果", () => {
    for (const seed of [1, 2, 3, 100, 12345]) {
      const inputs = goodPlay(seed);
      const a = simulateFight(spec, seed, inputs);
      expect(a.result).toBe("caught");
      expect(simulateFight(spec, seed, [...inputs].reverse())).toEqual(a);
    }
  });
  it("制限時間を超えて続かない", () => {
    const s = simulateFight(spec, 5, [{ t: 0, down: true }, { t: 1000, down: false }]);
    expect(s.tick * FIGHT_TICK).toBeLessThanOrEqual(spec.durationMs);
  });
});
