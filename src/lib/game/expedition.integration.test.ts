/**
 * 探索と戦闘の結合テスト（ローカルの Supabase が必要）
 *   npx supabase start のあと、次の環境変数を付けて実行する:
 *   TEST_SUPABASE_URL=http://127.0.0.1:54321 TEST_SUPABASE_SERVICE_ROLE_KEY=... npx vitest run expedition.integration
 * 環境変数がなければスキップする。DB の中身を書き換えるので、本番のプロジェクトには絶対に向けないこと
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { fieldOf } from "./battle";
import { fleeFromBattle, submitBattleTurn, winExpeditionBattle } from "./battle-server";
import { advanceExpedition, chooseRoute, fightFish, hookFish, retreatExpedition, skipExpedition, startExpedition } from "./expedition";
import { FIGHT_TICK, FISH_LEVELS, THRASH_WARN_MS, startFight, stepFight, thrashTimes, type FightInput } from "./fishing";

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const run = url && key && /127\.0\.0\.1|localhost/.test(url) ? describe : describe.skip;

run("探索と戦闘（結合テスト）", () => {
  let db: SupabaseClient<Database>;
  let userId = "";
  const playerEmail = `explorer-${Date.now()}@example.com`;
  let areaId = 0;
  let item = 0;
  let slime = 0;
  let heroId = "";

  const ok = (res: { error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
  };

  /** 戦闘が終わるまで、全員「戦う」を選び続ける */
  async function fightToEnd(battleId: string, random: () => number) {
    for (let i = 0; i < 50; i++) {
      const b = (await db.from("Battles").select("state").eq("id", battleId).single()).data!;
      const state = b.state as never as Parameters<typeof fieldOf>[0];
      const cmds = fieldOf(state, "ally").map((f) => ({ actor: f.key, type: "fight" as const }));
      const r = await submitBattleTurn(db, userId, battleId, cmds, random);
      if (r.finished) return r;
    }
    throw new Error("戦闘が終わりません");
  }

  beforeAll(async () => {
    db = createClient<Database>(url!, key!, { auth: { persistSession: false } });
    const { data, error } = await db.auth.admin.createUser({
      email: playerEmail,
      password: "password123",
      email_confirm: true,
    });
    if (error) throw error;
    userId = data.user.id;

    const sp = await db
      .from("Monster_Species")
      .insert([
        { name: "テストスライム", rank: "E", hp: 493, mp: 49, atk: 277, def: 277, int: 277, spd: 277 },
        { name: "テストボス", rank: "SS", hp: 493, mp: 49, atk: 277, def: 277, int: 277, spd: 277 },
        { name: "テスト勇者", rank: "C", hp: 1183, mp: 89, atk: 1278, def: 691, int: 329, spd: 691 },
      ])
      .select("id, name");
    const id = (n: string) => sp.data!.find((s) => s.name === n)!.id;
    slime = id("テストスライム");
    item = (await db.from("Items").insert({ name: "テスト薬草" }).select("id").single()).data!.id;

    // 強い勇者をバトルメンバーにする
    const hero = await db.rpc("grant_monster", { p_owner_id: userId, p_species_id: id("テスト勇者"), p_level: 10, p_source: "test" });
    heroId = hero.data![0].monster_id;
    ok(await db.from("Player_Monsters").update({ party_slot: 1 }).eq("id", heroId));

    areaId = (await db.from("Areas").insert({ name: "テストの森", clear_amount: 500, min_enemies: 1, max_enemies: 1 }).select("id").single()).data!.id;
    // 列が揃っていない行をまとめて insert するので defaultToNull: false（省略した列は DB の初期値）
    ok(await db.from("Area_Squares").insert(
      [
        { area_id: areaId, position: 1, item_rate: 100 },
        { area_id: areaId, position: 2, chest_rate: 100 },
        { area_id: areaId, position: 3, monster_rate: 100 },
      ],
      { defaultToNull: false },
    ));
    ok(await db.from("Area_Encounters").insert({ area_id: areaId, species_id: slime, min_level: 3, max_level: 3 }));
    ok(await db.from("Area_Loot").insert(
      [
        { area_id: areaId, source: "field", item_id: item, min_quantity: 2, max_quantity: 2 },
        { area_id: areaId, source: "chest", currency_code: "perica", min_quantity: 100, max_quantity: 100 },
      ],
      { defaultToNull: false },
    ));
    ok(await db.from("Area_Bosses").insert({ area_id: areaId, slot: 1, species_id: id("テストボス"), level: 10 }));
  });

  it("戦闘に勝って進み、クリアすると拾ったもの・クリア報酬・経験値・仲間・未開封の宝箱を受け取る", async () => {
    const { expeditionId } = await startExpedition(db, userId, areaId);
    expect((await startExpedition(db, userId, areaId)).expeditionId).toBe(expeditionId);

    const always = () => 0; // 抽選はすべて当たり（仲間になる判定も成功）
    expect((await advanceExpedition(db, userId, expeditionId, { random: always })).event).toMatchObject({ type: "loot", source: "field" });
    // 宝箱: 中身は記録に残らず、開けるまで持ち歩く
    expect((await advanceExpedition(db, userId, expeditionId, { random: always })).event).toEqual({
      type: "loot",
      source: "chest",
      position: 2,
      gain: null,
      found: true,
    });
    expect((await db.from("Treasure_Chests").select("status").eq("expedition_id", expeditionId)).data).toEqual([{ status: "carried" }]);

    // モンスターのマス → 戦闘
    const r3 = await advanceExpedition(db, userId, expeditionId, { random: always });
    expect(r3.event).toMatchObject({ type: "battle_start", boss: false });
    expect(r3.battleId).toBeTruthy();
    // 戦闘中は進めない・引き返せない
    await expect(advanceExpedition(db, userId, expeditionId)).rejects.toThrow("戦闘中");
    await expect(retreatExpedition(db, userId, expeditionId)).rejects.toThrow("戦闘中");

    const b1 = await fightToEnd(r3.battleId!, always);
    expect(b1.state.result).toBe("won");
    expect(b1.details).toMatchObject({ recruit: { species_id: slime, level: 3 } });

    // ボス戦
    const r4 = await advanceExpedition(db, userId, expeditionId, { random: always });
    expect(r4.event).toMatchObject({ type: "battle_start", boss: true });
    const b2 = await fightToEnd(r4.battleId!, always);
    expect(b2.state.result).toBe("won");

    const exp = (await db.from("Expeditions").select("status, position, log").eq("id", expeditionId).single()).data!;
    expect(exp.status).toBe("cleared");
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", userId)).data).toEqual([{ quantity: 2 }]);
    // 宝箱（ペリーカ 100）はまだ開けていないので、クリア報酬の 500 だけ
    expect((await db.from("Player_Currencies").select("amount").eq("owner_id", userId)).data).toEqual([{ amount: 500 }]);
    const chests = (await db.from("Treasure_Chests").select("id, status").eq("expedition_id", expeditionId)).data!;
    expect(chests.map((c) => c.status)).toEqual(["unopened"]);

    // プレイヤーとして宝箱を開ける（中身は開けるまで読めない）
    const player = createClient<Database>(url!, process.env.TEST_SUPABASE_ANON_KEY ?? key!, { auth: { persistSession: false } });
    ok(await player.auth.signInWithPassword({ email: playerEmail, password: "password123" }));
    expect((await player.from("Treasure_Chests").select("quantity")).error?.message).toContain("permission denied");
    const opened = await player.rpc("open_chest", { p_chest_id: chests[0].id });
    expect(opened.data).toEqual([expect.objectContaining({ currency_code: "perica", quantity: 100 })]);
    expect((await player.rpc("open_chest", { p_chest_id: chests[0].id })).error?.message).toContain("もう開けています");
    expect((await db.from("Player_Currencies").select("amount").eq("owner_id", userId)).data).toEqual([{ amount: 600 }]);
    const hero = (await db.from("Player_Monsters").select("level, exp").eq("id", heroId).single()).data!;
    // スライム Lv3（E）と ボス Lv10（SS）の経験値が入っている（Lv10 → 11 には 141 必要）
    expect(hero.level > 10 || hero.exp > 0).toBe(true);
    const monsters = (await db.from("Player_Monsters").select("source").eq("owner_id", userId).eq("source", "explore")).data;
    expect(monsters).toHaveLength(1);
  });

  it("全滅すると拾ったものは消える", async () => {
    // 勇者を弱くしてスライムに負けるようにする
    ok(await db.from("Monster_Species").update({ hp: 1, atk: 0, def: 0 }).eq("name", "テスト勇者"));
    ok(await db.from("Monster_Species").update({ atk: 99999, hp: 99999, spd: 99999 }).eq("id", slime));
    const before = (await db.from("Player_Items").select("quantity").eq("owner_id", userId)).data;
    const { expeditionId } = await startExpedition(db, userId, areaId);
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const r = await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const b = await fightToEnd(r.battleId!, () => 0.5);
    expect(b.state.result).toBe("lost");
    expect((await db.from("Expeditions").select("status").eq("id", expeditionId).single()).data!.status).toBe("failed");
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", userId)).data).toEqual(before);
    ok(await db.from("Monster_Species").update({ hp: 1183, atk: 1278, def: 691 }).eq("name", "テスト勇者"));
    ok(await db.from("Monster_Species").update({ atk: 277, hp: 493, spd: 277 }).eq("id", slime));
  });

  it("引き返すと落とし物は受け取れるが、宝箱とクリア報酬はない", async () => {
    const { expeditionId } = await startExpedition(db, userId, areaId);
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    await retreatExpedition(db, userId, expeditionId);
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", userId)).data).toEqual([{ quantity: 4 }]);
    expect((await db.from("Player_Currencies").select("amount").eq("owner_id", userId)).data).toEqual([{ amount: 600 }]);
    expect((await db.from("Treasure_Chests").select("id").eq("expedition_id", expeditionId)).data).toEqual([]);
  });

  it("逃げると探索をあきらめ、拾ったものは消える（経験値もなし）", async () => {
    const items = (await db.from("Player_Items").select("quantity").eq("owner_id", userId)).data;
    const money = (await db.from("Player_Currencies").select("amount").eq("owner_id", userId)).data;
    const hero = (await db.from("Player_Monsters").select("level, exp").eq("id", heroId).single()).data;
    const { expeditionId } = await startExpedition(db, userId, areaId);
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const r = await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const f = await fleeFromBattle(db, userId, r.battleId!);
    expect(f.state.result).toBe("fled");
    const exp = (await db.from("Expeditions").select("status, battle_id, log").eq("id", expeditionId).single()).data!;
    expect(exp.status).toBe("abandoned");
    expect(exp.battle_id).toBeNull();
    expect((exp.log as { type: string; outcome?: string }[]).at(-1)).toMatchObject({ type: "battle_end", outcome: "flee" });
    expect((await db.from("Battles").select("status").eq("id", r.battleId!).single()).data!.status).toBe("fled");
    expect((await db.from("Expedition_Loot").select("id").eq("expedition_id", expeditionId)).data).toEqual([]);
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", userId)).data).toEqual(items);
    expect((await db.from("Player_Currencies").select("amount").eq("owner_id", userId)).data).toEqual(money);
    expect((await db.from("Player_Monsters").select("level, exp").eq("id", heroId).single()).data).toEqual(hero);
    // もう一度は逃げられない・次の探索を始められる
    await expect(fleeFromBattle(db, userId, r.battleId!)).rejects.toThrow("すでに終わっています");
    const next = await startExpedition(db, userId, areaId);
    expect(next.expeditionId).not.toBe(expeditionId);
    await retreatExpedition(db, userId, next.expeditionId);
  });

  it("アイテム: ポーズ中の回復・経験値アップ、戦闘中の回復（効果は DB の値を使う）", async () => {
    const { applyExploreItem, exploreParty } = await import("./explore-items");
    const ins = await db
      .from("Items")
      .insert([
        { name: "テスト傷薬", effect_type: "heal_hp", effect_value: 20, effect_mode: "fixed", effect_target: "one", usable_in_battle: true, usable_in_explore: true },
        { name: "テストお守り", effect_type: "exp_boost", effect_value: 2, usable_in_explore: true },
        { name: "テスト鈴", effect_type: "recruit_boost", effect_value: 2, usable_in_battle: true },
      ], { defaultToNull: false })
      .select("id, name");
    if (ins.error) throw new Error(ins.error.message);
    const idOf = (n: string) => ins.data!.find((i) => i.name === n)!.id;
    for (const n of ["テスト傷薬", "テストお守り"]) ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: idOf(n), p_quantity: 3 }));

    const { expeditionId } = await startExpedition(db, userId, areaId);
    // 勇者の HP を減らした状態にする
    ok(await db.from("Expeditions").update({ party_state: { [heroId]: { hp: 5, mp: 0 } } }).eq("id", expeditionId));
    const before = await exploreParty(db, userId, expeditionId);
    expect(before.members[0]).toMatchObject({ hp: 5, mp: 0 });

    const healed = await applyExploreItem(db, userId, expeditionId, idOf("テスト傷薬"), heroId);
    expect(healed.members[0].hp).toBe(25);
    expect(healed.message).toContain("20 回復");
    const boosted = await applyExploreItem(db, userId, expeditionId, idOf("テストお守り"), null);
    expect(boosted.expMultiplier).toBe(2);
    await expect(applyExploreItem(db, userId, expeditionId, idOf("テストお守り"), null)).rejects.toThrow("すでに効いています");
    // 戦闘でしか使えないアイテムは、ポーズ中には使えない
    await expect(applyExploreItem(db, userId, expeditionId, idOf("テスト鈴"), null)).rejects.toThrow("探索中には使えません");
    const left = (await db.from("Player_Items").select("item_id, quantity").eq("owner_id", userId).in("item_id", [idOf("テスト傷薬"), idOf("テストお守り")])).data!;
    expect(left.map((x) => x.quantity).sort()).toEqual([2, 2]);

    // 戦闘中の回復アイテム（画面から送る値は itemId と target だけ）
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const r = await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const t = await submitBattleTurn(db, userId, r.battleId!, [{ actor: "a1", type: "item", itemId: idOf("テスト傷薬"), target: "a1" }], () => 0.5);
    const heals = t.state.events!.at(-1)!.flatMap((g) => g.effects).filter((e) => e.kind === "heal");
    expect(heals[0]).toMatchObject({ target: "a1", amount: 20 });
    // 経験値は 2 倍（倒しきって勝つ）
    const b = await fightToEnd(r.battleId!, () => 0.5);
    expect(b.state.result).toBe("won");
    const single = (b.details.exp as { amount: number }[])[0].amount;
    expect(single % 2).toBe(0);
    await retreatExpedition(db, userId, expeditionId);
  });

  it("ボスの特技: 設定すれば図鑑の特技の代わりに使う（パッシブ特技も効く）", async () => {
    const { buildBattle } = await import("./battle-server");
    const inserted = await db.from("Skills").insert([{ name: "ボスのいかり", category: "attack" }, { name: "ボスのかたさ", category: "passive" }]).select("id");
    ok(inserted);
    const [atk, pas] = inserted.data!;
    ok(await db.from("Skill_Passives").insert({ skill_id: pas.id, effect_type: "stat", stat: "def", mode: "percent", value: 100 }, { defaultToNull: false }));
    const plain = await buildBattle(db, userId, [{ id: "boss1", species_id: slime, level: 5, isBoss: true }], true, {});
    const boss = await buildBattle(db, userId, [{ id: "boss1", species_id: slime, level: 5, isBoss: true, skill_ids: [atk.id, pas.id] }], true, {});
    const b0 = plain.fighters.find((f) => f.key === "boss1")!;
    const b1 = boss.fighters.find((f) => f.key === "boss1")!;
    expect(b1.skillIds).toEqual([atk.id]);
    expect(b1.passiveSkillIds).toEqual([pas.id]);
    expect(b1.stats.def).toBe(b0.stats.def * 2);
  });

  it("パッシブ特技: 戦闘のステータス・使う特技の一覧・ペリーカの倍率に効く", async () => {
    const { buildBattle } = await import("./battle-server");
    const { partyPericaRate } = await import("./passives");
    const before = await buildBattle(db, userId, [{ id: "e1", species_id: slime, level: 1, isBoss: false }], false, {});
    const heroBefore = before.fighters.find((f) => f.monsterId === heroId)!;

    const skill = (await db.from("Skills").insert({ name: "テストかいりき", category: "passive" }).select("id").single()).data!;
    ok(await db.from("Skill_Passives").insert([
      { skill_id: skill.id, effect_type: "stat", stat: "atk", mode: "percent", value: 100 },
      { skill_id: skill.id, effect_type: "perica_rate", value: 50 },
      { skill_id: skill.id, effect_type: "exp_rate", value: 100 },
    ], { defaultToNull: false }));
    ok(await db.from("Monster_Skills").insert({ monster_id: heroId, slot: 1, skill_id: skill.id }));

    const after = await buildBattle(db, userId, [{ id: "e1", species_id: slime, level: 1, isBoss: false }], false, {});
    const hero = after.fighters.find((f) => f.monsterId === heroId)!;
    expect(hero.stats.atk).toBe(heroBefore.stats.atk * 2);
    expect(hero.skillIds).not.toContain(skill.id);
    expect(hero.passiveSkillIds).toEqual([skill.id]);
    expect(hero.expRate).toBe(2);
    expect(await partyPericaRate(db, userId)).toBe(1.5);

    ok(await db.from("Monster_Skills").delete().eq("monster_id", heroId));
  });

  it("パッシブ特技「仲間になりやすくなる」: スタンバイを含むパーティのだれかが持っていれば効き、重ねると掛け算（料理とも）。ボス戦には効かない", async () => {
    const { buildBattle } = await import("./battle-server");
    const { loadDish } = await import("./dish");
    const lure = async (name: string, value: number) => {
      const skill = (await db.from("Skills").insert({ name, category: "passive" }).select("id").single()).data!;
      ok(await db.from("Skill_Passives").insert({ skill_id: skill.id, effect_type: "recruit_rate", value }, { defaultToNull: false }));
      return skill.id;
    };
    const s50 = await lure("テストさそう", 50);
    const s100 = await lure("テストまねく", 100);
    // バトルメンバー（勇者）に +50%、スタンバイ（枠 5）のモンスターに +100%
    const sub = (await db.rpc("grant_monster", { p_owner_id: userId, p_species_id: slime, p_level: 1, p_source: "test" })).data![0].monster_id;
    ok(await db.from("Player_Monsters").update({ party_slot: 5 }).eq("id", sub));
    ok(await db.from("Monster_Skills").insert([
      { monster_id: heroId, slot: 1, skill_id: s50 },
      { monster_id: sub, slot: 1, skill_id: s100 },
    ]));
    const enemies = [{ id: "e1", species_id: slime, level: 1, isBoss: false }];
    const plain = await buildBattle(db, userId, enemies, false, {});
    expect(plain.itemBoosts.e1).toEqual([3]);
    expect(plain.fighters.find((f) => f.monsterId === sub)!.onField).toBe(false);
    // 料理（仲間になりやすい +50%）とも掛け算
    const dish = (await db.from("Items").insert({ name: "テストおにぎり", effect_type: "dish", dish_recruit_percent: 50 }).select("id").single()).data!.id;
    expect((await buildBattle(db, userId, enemies, false, {}, await loadDish(db, dish))).itemBoosts.e1).toEqual([4.5]);
    // ボス戦には効かない
    expect((await buildBattle(db, userId, [{ id: "b1", species_id: slime, level: 1, isBoss: true }], true, {})).itemBoosts).toEqual({});
    // パーティから外すと効かない
    ok(await db.from("Player_Monsters").update({ party_slot: null }).eq("id", sub));
    expect((await buildBattle(db, userId, enemies, false, {})).itemBoosts.e1).toEqual([1.5]);
    ok(await db.from("Monster_Skills").delete().eq("monster_id", heroId));
    ok(await db.from("Player_Monsters").delete().eq("id", sub));
  });

  it("料理: セットした料理を探索を始めるときに 1 個消費し、その探索の戦闘の味方全員・仲間になる確率に効く", async () => {
    const { buildBattle } = await import("./battle-server");
    const { loadDish } = await import("./dish");
    const before = await buildBattle(db, userId, [{ id: "e1", species_id: slime, level: 1, isBoss: false }], false, {});
    const heroBefore = before.fighters.find((f) => f.monsterId === heroId)!;

    const dish = (await db.from("Items").insert({ name: "テストカレー", effect_type: "dish", dish_recruit_percent: 50 }).select("id").single()).data!.id;
    ok(await db.from("Dish_Effects").insert({ item_id: dish, effect_type: "stat", stat: "atk", mode: "percent", value: 50 }, { defaultToNull: false }));
    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: dish, p_quantity: 1 }));
    ok(await db.from("profiles").update({ dish_item_id: dish }).eq("id", userId));

    // 1 個あるので持っていく（消費する）
    const first = await startExpedition(db, userId, areaId);
    const exp1 = (await db.from("Expeditions").select("dish_item_id").eq("id", first.expeditionId).single()).data!;
    expect(exp1.dish_item_id).toBe(dish);
    const left = (await db.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", dish).single()).data!;
    expect(left.quantity).toBe(0);

    // 戦闘: 味方の攻撃 +50%、ボス以外の敵は仲間になる確率 1.5 倍
    const withDish = await buildBattle(db, userId, [{ id: "e1", species_id: slime, level: 1, isBoss: false }], false, {}, await loadDish(db, dish));
    expect(withDish.fighters.find((f) => f.monsterId === heroId)!.stats.atk).toBe(Math.floor(heroBefore.stats.atk * 1.5));
    expect(withDish.itemBoosts.e1).toEqual([1.5]);
    // 3 マス目で戦闘になる（探索の中の戦闘にも、持っていった料理が効く）
    await advanceExpedition(db, userId, first.expeditionId, { random: () => 0 });
    await advanceExpedition(db, userId, first.expeditionId, { random: () => 0 });
    const r3 = await advanceExpedition(db, userId, first.expeditionId, { random: () => 0 });
    const b = (await db.from("Battles").select("state").eq("id", r3.battleId!).single()).data!;
    expect(Object.values((b.state as { itemBoosts: Record<string, number[]> }).itemBoosts)).toEqual([[1.5]]);
    await fleeFromBattle(db, userId, r3.battleId!);

    // もう持っていないので、料理なしで出発する（セットはそのまま）
    const second = await startExpedition(db, userId, areaId);
    expect((await db.from("Expeditions").select("dish_item_id").eq("id", second.expeditionId).single()).data!.dish_item_id).toBeNull();
    await retreatExpedition(db, userId, second.expeditionId);
    expect((await db.from("profiles").select("dish_item_id").eq("id", userId).single()).data!.dish_item_id).toBe(dish);
    ok(await db.from("profiles").update({ dish_item_id: null }).eq("id", userId));
  });

  it("同じターンを 2 回送ると拒否される（二重送信対策）", async () => {
    const { expeditionId } = await startExpedition(db, userId, areaId);
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const r = await advanceExpedition(db, userId, expeditionId, { random: () => 0 });
    const b = (await db.from("Battles").select("state, turn").eq("id", r.battleId!).single()).data!;
    const args = { p_battle_id: r.battleId!, p_expected_turn: b.turn, p_state: b.state };
    expect((await db.rpc("commit_battle_turn", args)).error).toBeNull();
    expect((await db.rpc("commit_battle_turn", args)).error?.message).toContain("状態が変わっています");
  });
  it("探索スキップ: クリア済みのエリアだけ、チケット 1 枚で最後まで進む（戦闘はパーティに関係なく勝ち）", async () => {
    // 前のテストの探索（戦闘中）を片付ける
    ok(await db.from("Expeditions").update({ status: "abandoned", battle_id: null }).eq("owner_id", userId).eq("status", "exploring"));
    // 勇者を弱くして、ふつうなら必ず負けるようにする
    ok(await db.from("Monster_Species").update({ hp: 1, atk: 0, def: 0 }).eq("name", "テスト勇者"));
    const always = () => 0;

    await expect(skipExpedition(db, userId, areaId, { random: always })).rejects.toThrow("チケットを持っていません");
    const other = (await db.from("Areas").insert({ name: "テストの未踏の地" }).select("id").single()).data!.id;
    await expect(skipExpedition(db, userId, other, { random: always })).rejects.toThrow("クリアしたことのあるエリア");

    const ticket = (await db.from("Items").insert({ name: "テストスキップチケット", effect_type: "explore_skip" }).select("id").single()).data!.id;
    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: ticket, p_quantity: 1 }));
    const before = (await db.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", item).maybeSingle()).data?.quantity ?? 0;
    const hero = (await db.from("Player_Monsters").select("level, exp").eq("id", heroId).single()).data!;

    const { expeditionId, result } = await skipExpedition(db, userId, areaId, { random: always });
    const exp = (await db.from("Expeditions").select("status, skipped, skip_result").eq("id", expeditionId).single()).data!;
    expect(exp).toMatchObject({ status: "cleared", skipped: true });
    expect(exp.skip_result).toEqual(result);
    expect(result.battles).toBe(2);
    expect(result.recruited).toEqual([{ species_id: slime, level: 3, in_storage: expect.any(Boolean) }]);
    expect(result.loot).toEqual([{ item_id: item, quantity: 2 }]);
    expect(result.clear).toEqual({ currency_code: "perica", amount: 500 });
    expect(result.exp).toEqual([expect.objectContaining({ monster_id: heroId, name: expect.any(String) })]);
    expect(result.exp[0].amount).toBeGreaterThan(0);
    // チケットは 1 枚使った。拾ったもの・経験値は受け取り、宝箱は未開封で残る（リザルト画面で開ける）
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", ticket).maybeSingle()).data?.quantity ?? 0).toBe(0);
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", item).single()).data!.quantity).toBe(before + 2);
    const after = (await db.from("Player_Monsters").select("level, exp").eq("id", heroId).single()).data!;
    expect(after.level > hero.level || after.exp > hero.exp).toBe(true);
    expect((await db.from("Treasure_Chests").select("status").eq("expedition_id", expeditionId)).data).toEqual([{ status: "unopened" }]);

    // チケットがなくなったので、もうスキップできない
    await expect(skipExpedition(db, userId, areaId, { random: always })).rejects.toThrow("チケットを持っていません");
  });
  it("ダメージチャレンジ: ボスは倒れず、決めたターンで終わってクリア。与えたダメージを記録し、最高記録だけランキングに残る", async () => {
    const boss = (await db.from("Area_Bosses").select("species_id").eq("area_id", areaId).single()).data!.species_id;
    const ch = (
      await db.from("Areas").insert({ name: "テストの的", kind: "event", clear_amount: 10, challenge_turns: 3 }).select("id").single()
    ).data!.id;
    ok(await db.from("Area_Bosses").insert({ area_id: ch, slot: 1, species_id: boss, level: 1 }));
    const always = () => 0.5;
    const play = async () => {
      const { expeditionId } = await startExpedition(db, userId, ch);
      const r = await advanceExpedition(db, userId, expeditionId, { random: always });
      expect(r.event).toMatchObject({ type: "battle_start", boss: true });
      expect(r.battleState?.challenge).toEqual({ turns: 3, damage: 0 });
      const b = await fightToEnd(r.battleId!, always);
      expect(b.state.result).toBe("won");
      expect(b.state.turn).toBe(4);
      expect(b.state.fighters.find((f) => f.side === "enemy")!.fainted).toBe(false);
      expect((await db.from("Expeditions").select("status").eq("id", expeditionId).single()).data!.status).toBe("cleared");
      return b;
    };
    const first = await play();
    const dmg = first.state.challenge!.damage;
    expect(dmg).toBeGreaterThan(0);
    expect(first.details.challenge).toMatchObject({ damage: dmg, best: dmg, improved: true, previous: null, rank: 1 });

    // 2 回目は記録を下回ったことにしても、最高記録は変わらない
    ok(await db.from("Challenge_Scores").update({ damage: dmg * 10 }).eq("area_id", ch).eq("owner_id", userId));
    const second = await play();
    expect(second.details.challenge).toMatchObject({ improved: false, best: dmg * 10, rank: 1 });

    // ランキング: プレイヤーとして読む（名前・パーティつき）
    const player = createClient<Database>(url!, process.env.TEST_SUPABASE_ANON_KEY ?? key!, { auth: { persistSession: false } });
    ok(await player.auth.signInWithPassword({ email: playerEmail, password: "password123" }));
    const ranking = (await player.rpc("challenge_ranking", { p_area_id: ch })).data!;
    expect(ranking).toEqual([expect.objectContaining({ rank: 1, damage: dmg * 10, is_me: true })]);
    expect((ranking[0].party as { name: string }[])[0].name).toBeTruthy();
    // プレイヤーは記録を書けない・ランキングを消せない
    expect((await player.rpc("record_challenge_score", { p_owner_id: userId, p_area_id: ch, p_damage: 1, p_party: [] })).error).toBeTruthy();
    expect((await player.rpc("reset_challenge_scores", { p_area_id: ch })).error?.message).toContain("管理者");
    // スキップはできない
    await expect(skipExpedition(db, userId, ch, { random: always })).rejects.toThrow("スキップできません");
  });
  it("レイド: ダメージチャレンジで与えたダメージをみんなの合計に足し、HP が 0 になったら討伐完了で挑戦できなくなる", async () => {
    const boss = (await db.from("Area_Bosses").select("species_id").eq("area_id", areaId).single()).data!.species_id;
    const ch = (
      await db.from("Areas").insert({ name: "レイドの的", kind: "event", clear_amount: 10, challenge_turns: 2 }).select("id").single()
    ).data!.id;
    ok(await db.from("Area_Bosses").insert({ area_id: ch, slot: 1, species_id: boss, level: 1 }));
    const ev = (
      await db
        .from("Events")
        .insert({ name: "レイドのテスト", starts_at: new Date(Date.now() - 3600e3).toISOString(), ends_at: new Date(Date.now() + 86400e3).toISOString() })
        .select("id")
        .single()
    ).data!.id;
    ok(await db.from("Areas").update({ event_id: ev }).eq("id", ch));
    const raid = (await db.from("Event_Raids").insert({ event_id: ev, area_id: ch, name: "大ボス", hp: 1 }).select("id").single()).data!.id;
    try {
      const always = () => 0.5;
      // 始まる前は挑戦できない
      ok(await db.from("Event_Raids").update({ starts_at: new Date(Date.now() + 3600e3).toISOString() }).eq("id", raid));
      await expect(startExpedition(db, userId, ch)).rejects.toThrow("に始まります");
      ok(await db.from("Event_Raids").update({ starts_at: null }).eq("id", raid));

      const { expeditionId } = await startExpedition(db, userId, ch);
      const r = await advanceExpedition(db, userId, expeditionId, { random: always });
      const b = await fightToEnd(r.battleId!, always);
      const dmg = b.state.challenge!.damage;
      expect(dmg).toBeGreaterThan(0);
      expect((b.details.challenge as { raid: unknown }).raid).toMatchObject({ id: raid, hp: 1, total: dmg, mine: dmg, rank: 1, defeated: true });
      const row = (await db.from("Event_Raids").select("damage_total, defeated_at").eq("id", raid).single()).data!;
      expect(Number(row.damage_total)).toBe(dmg);
      expect(row.defeated_at).not.toBeNull();
      expect((await db.from("Raid_Contributions").select("damage, runs").eq("raid_id", raid).eq("owner_id", userId).single()).data).toMatchObject({ runs: 1 });
      // 倒されたあとは挑戦できない
      await expect(startExpedition(db, userId, ch)).rejects.toThrow("もう倒されました");
    } finally {
      await db.from("Events").delete().eq("id", ev);
      await db.from("Areas").delete().eq("id", ch);
    }
  });

  it("選択イベント: 道を見せて選ぶまで進まない。選んだ道で採取・特別な宝箱・モンスターハウス（勝つと特別な宝箱）が起き、スキップではランダムに選ぶ", async () => {
    ok(await db.from("Expeditions").update({ status: "abandoned", battle_id: null }).eq("owner_id", userId).eq("status", "exploring"));
    const always = () => 0;
    const area = (await db.from("Areas").insert({ name: "テストの分かれ道", route_choices: 3 }).select("id").single()).data!.id;
    ok(await db.from("Area_Squares").insert([1, 2, 3].map((position) => ({ area_id: area, position, choice_rate: 100 })), { defaultToNull: false }));
    const routes = (
      await db
        .from("Area_Routes")
        .insert([
          { area_id: area, sort_order: 1, name: "森の小道", events: [{ kind: "gathering", weight: 1 }] },
          { area_id: area, sort_order: 2, name: "古い遺跡", events: [{ kind: "special_chest", weight: 1 }] },
          { area_id: area, sort_order: 3, name: "暗い洞窟", events: [{ kind: "monster_house", weight: 1 }] },
        ])
        .select("id, name")
    ).data!;
    const route = (name: string) => routes.find((r) => r.name === name)!.id;
    ok(await db.from("Area_Event_Encounters").insert({ area_id: area, species_id: slime, weight: 1, min_level: 2, max_level: 2 }));
    ok(await db.from("Area_Event_Loot").insert([
      { area_id: area, route_id: route("森の小道"), kind: "gathering", item_id: item, weight: 1, min_quantity: 3, max_quantity: 3 },
      { area_id: area, kind: "special_chest", currency_code: "perica", weight: 1, min_quantity: 777, max_quantity: 777 },
    ]));
    // 釣り・採取の候補は道ごと（特別な宝箱だけエリアごと）
    expect((await db.from("Area_Event_Loot").insert({ area_id: area, kind: "gathering", item_id: item, weight: 1, min_quantity: 1, max_quantity: 1 })).error).not.toBeNull();

    const { expeditionId } = await startExpedition(db, userId, area);
    const offer = await advanceExpedition(db, userId, expeditionId, { random: always });
    expect(offer.event).toEqual({ type: "choice_offer", position: 1, routes: expect.any(Array) });
    expect(offer.event.type === "choice_offer" && offer.event.routes.map((r) => r.name)).toEqual(["森の小道", "古い遺跡", "暗い洞窟"]);
    expect(offer.position).toBe(0);
    // 読み込み直しても、同じ道が出る（選び直せない）
    expect((await advanceExpedition(db, userId, expeditionId, { random: () => 0.99 })).event).toEqual(offer.event);
    await expect(chooseRoute(db, userId, expeditionId, -1)).rejects.toThrow("その道は選べません");

    // 採取
    const r1 = await chooseRoute(db, userId, expeditionId, route("森の小道"), { random: always });
    expect(r1.event).toEqual({ type: "route", position: 1, route: "森の小道", kind: "gathering", gain: { item_id: item, quantity: 3 } });
    expect(r1.position).toBe(1);
    await expect(chooseRoute(db, userId, expeditionId, route("森の小道"))).rejects.toThrow("いまは道を選べません");

    // 特別な宝箱（中身は記録に残らない）
    await advanceExpedition(db, userId, expeditionId, { random: always });
    const r2 = await chooseRoute(db, userId, expeditionId, route("古い遺跡"), { random: always });
    expect(r2.event).toEqual({ type: "route", position: 2, route: "古い遺跡", kind: "special_chest", gain: null, found: true });
    expect((await db.from("Treasure_Chests").select("special, status").eq("expedition_id", expeditionId)).data).toEqual([{ special: true, status: "carried" }]);

    // モンスターハウス: 敵は詰められるだけ（4 体）。勝つと特別な宝箱
    await advanceExpedition(db, userId, expeditionId, { random: always });
    const r3 = await chooseRoute(db, userId, expeditionId, route("暗い洞窟"), { random: always });
    expect(r3.event).toMatchObject({ type: "battle_start", boss: false, house: true, route: "暗い洞窟" });
    expect(r3.event.type === "battle_start" && r3.event.enemies).toHaveLength(4);
    expect(r3.battleState?.house).toBe(true);
    const won = await winExpeditionBattle(db, userId, r3.battleId!, always);
    expect(won.details).toMatchObject({ houseChest: true });

    // ボスがいないので、そのままクリア。宝箱は 2 つとも特別な宝箱で未開封
    expect((await advanceExpedition(db, userId, expeditionId, { random: always })).finish).toBe("cleared");
    const chests = (await db.from("Treasure_Chests").select("special, status").eq("expedition_id", expeditionId)).data!;
    expect(chests).toEqual([
      { special: true, status: "unopened" },
      { special: true, status: "unopened" },
    ]);
    const log = (await db.from("Expeditions").select("log").eq("id", expeditionId).single()).data!.log as { type: string; houseChest?: boolean }[];
    expect(log.some((e) => e.type === "choice_offer")).toBe(false);
    expect(log.find((e) => e.type === "battle_end")).toMatchObject({ houseChest: true });

    // スキップ: 見せられた道からランダムに選ぶ（random 0 なら最初の道 = 採取）
    const ticket = (await db.from("Items").insert({ name: "テストスキップチケット2", effect_type: "explore_skip" }).select("id").single()).data!.id;
    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: ticket, p_quantity: 1 }));
    const skipped = await skipExpedition(db, userId, area, { random: always });
    expect(skipped.result.loot).toEqual([{ item_id: item, quantity: 9 }]);
  });

  it("釣り: 合わせのタイミングはサーバーの時計でも確かめ、難しさ 3 以上はファイトの記録をサーバーで計算し直す", async () => {
    ok(await db.from("Expeditions").update({ status: "abandoned", battle_id: null }).eq("owner_id", userId).eq("status", "exploring"));
    const always = () => 0;
    const area = (await db.from("Areas").insert({ name: "テストの釣り場", route_choices: 2 }).select("id").single()).data!.id;
    ok(await db.from("Area_Squares").insert([1, 2, 3, 4, 5].map((position) => ({ area_id: area, position, choice_rate: 100 })), { defaultToNull: false }));
    const routes = (
      await db
        .from("Area_Routes")
        .insert([
          { area_id: area, sort_order: 1, name: "浅瀬", events: [{ kind: "fishing", weight: 1 }] },
          { area_id: area, sort_order: 2, name: "深み", events: [{ kind: "fishing", weight: 1 }] },
        ])
        .select("id, name")
    ).data!;
    const route = (name: string) => routes.find((r) => r.name === name)!.id;
    ok(await db.from("Area_Event_Loot").insert([
      { area_id: area, route_id: route("浅瀬"), kind: "fishing", item_id: item, weight: 1, min_quantity: 1, max_quantity: 1, difficulty: 1 },
      { area_id: area, route_id: route("深み"), kind: "fishing", item_id: item, weight: 1, min_quantity: 5, max_quantity: 5, difficulty: 3 },
    ]));
    const { expeditionId } = await startExpedition(db, userId, area);
    const fishingRow = async () => (await db.from("Expedition_Fishing").select("data").eq("expedition_id", expeditionId).single()).data!.data as Record<string, number>;
    /** ウキが沈んでから ms 経ったことにする */
    const passWait = async (ms: number) => {
      const d = await fishingRow();
      ok(await db.from("Expedition_Fishing").update({ data: { ...d, issuedAt: Date.now() - d.waitMs - ms } }).eq("expedition_id", expeditionId));
    };
    const cast = async (name: string) => {
      await advanceExpedition(db, userId, expeditionId, { random: always });
      return chooseRoute(db, userId, expeditionId, route(name), { random: always });
    };

    // 1 マス目: 何がかかったかは見せない。読み込み直しても同じ釣り（残りの待ち時間）
    const r1 = await cast("浅瀬");
    expect(r1.event).toMatchObject({ type: "fishing", position: 1, route: "浅瀬", difficulty: 1 });
    expect(JSON.stringify(r1.event)).not.toContain(`"item_id"`);
    expect(r1.position).toBe(0);
    expect((await advanceExpedition(db, userId, expeditionId)).event).toMatchObject({ type: "fishing", route: "浅瀬" });
    // 沈む前に「合わせた」と言い張っても、サーバーの時計で早すぎと分かる
    const early = await hookFish(db, userId, expeditionId, 100);
    expect(early.result?.event).toMatchObject({ type: "route", kind: "fishing", gain: null, fail: "early" });
    expect(early.result?.position).toBe(1);

    // 2 マス目: ちょうどよく合わせると釣れる（難しさ 1 はファイトなし）
    await cast("浅瀬");
    await passWait(300);
    const caught = await hookFish(db, userId, expeditionId, 300);
    expect(caught).toMatchObject({ fight: false, result: { event: { type: "route", kind: "fishing", gain: { item_id: item, quantity: 1 } } } });

    // 3 マス目: 受付（1 秒）を過ぎたら遅すぎ
    await cast("浅瀬");
    await passWait(1500);
    expect((await hookFish(db, userId, expeditionId, 1500)).result?.event).toMatchObject({ fail: "late" });

    // 4 マス目: 難しさ 3 はファイト。押しっぱなしの記録は糸が切れる。記録を速く送りすぎると受け付けない
    await cast("深み");
    await passWait(200);
    expect(await hookFish(db, userId, expeditionId, 200)).toEqual({ fight: true });
    const spec = FISH_LEVELS[3].fight!;
    const d4 = await fishingRow();
    await expect(fightFish(db, userId, expeditionId, [{ t: 0, down: true }])).rejects.toThrow("早すぎ");
    ok(await db.from("Expedition_Fishing").update({ data: { ...d4, hookedAt: Date.now() - 60000 } }).eq("expedition_id", expeditionId));
    expect((await fightFish(db, userId, expeditionId, [{ t: 0, down: true }])).event).toMatchObject({ fail: "snapped" });

    // 5 マス目: 暴れる前に離し、テンションを見ながら巻くと釣れる
    await cast("深み");
    await passWait(200);
    await hookFish(db, userId, expeditionId, 200);
    const d5 = await fishingRow();
    const thrashes = thrashTimes(spec, d5.seed);
    const inputs: FightInput[] = [];
    let st = startFight(spec);
    let hold = false;
    while (st.result === "ongoing") {
      const now = st.tick * FIGHT_TICK;
      const next = !thrashes.some((t) => t > now && t - now <= THRASH_WARN_MS) && st.tension < 65;
      if (next !== hold) inputs.push({ t: now, down: next });
      hold = next;
      st = stepFight(spec, thrashes, st, hold);
    }
    expect(st.result).toBe("caught");
    ok(await db.from("Expedition_Fishing").update({ data: { ...d5, hookedAt: Date.now() - 60000 } }).eq("expedition_id", expeditionId));
    const r5 = await fightFish(db, userId, expeditionId, inputs);
    expect(r5.event).toMatchObject({ type: "route", kind: "fishing", gain: { item_id: item, quantity: 5 } });
    expect(r5.position).toBe(5);
    expect((await db.from("Expedition_Fishing").select("expedition_id").eq("expedition_id", expeditionId)).data).toEqual([]);
  });

  it("ドロップアイテム: 勝つと種族ごとの確率で落とし、落とし物と同じくクリアで受け取る（全滅したら失う）", async () => {
    ok(await db.from("Expeditions").update({ status: "abandoned", battle_id: null }).eq("owner_id", userId).eq("status", "exploring"));
    const always = () => 0;
    const gem = (await db.from("Items").insert({ name: "テストの宝石" }).select("id").single()).data!.id;
    const boss = (await db.from("Monster_Species").insert({ name: "テストドロップボス", rank: "E", hp: 493, mp: 49, atk: 277, def: 277, int: 277, spd: 277 }).select("id").single()).data!.id;
    ok(await db.from("Species_Drops").insert([
      { species_id: slime, item_id: gem, chance: 100, min_quantity: 3, max_quantity: 3 },
      { species_id: boss, item_id: gem, chance: 100, min_quantity: 1, max_quantity: 1, rarity: "rare" },
    ], { defaultToNull: false }));
    const area = (await db.from("Areas").insert({ name: "テストのドロップ", min_enemies: 1, max_enemies: 1 }).select("id").single()).data!.id;
    ok(await db.from("Area_Squares").insert({ area_id: area, position: 1, monster_rate: 100 }, { defaultToNull: false }));
    ok(await db.from("Area_Encounters").insert({ area_id: area, species_id: slime, min_level: 3, max_level: 3 }));
    ok(await db.from("Area_Bosses").insert({ area_id: area, slot: 1, species_id: boss, level: 3 }));
    const held = async () => (await db.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", gem).maybeSingle()).data?.quantity ?? 0;

    const { expeditionId } = await startExpedition(db, userId, area);
    const r1 = await advanceExpedition(db, userId, expeditionId, { random: always });
    const w1 = await winExpeditionBattle(db, userId, r1.battleId!, always);
    expect(w1.details).toMatchObject({ drops: [{ item_id: gem, quantity: 3, name: "テストの宝石", from: [expect.stringContaining("テストスライム")], rare: false }] });
    // 図鑑: 落とした時点で、その種族から手に入れたことが記録される
    const records = async () => (await db.from("Player_Drop_Records").select("species_id").eq("owner_id", userId).eq("item_id", gem)).data!.map((r) => r.species_id).sort();
    expect(await records()).toEqual([slime]);
    // クリアするまでは受け取らない
    expect(await held()).toBe(0);
    const r2 = await advanceExpedition(db, userId, expeditionId, { random: always });
    const w2 = await winExpeditionBattle(db, userId, r2.battleId!, always);
    expect(w2.details).toMatchObject({ drops: [{ rare: true }] });
    expect(await held()).toBe(4);
    expect(await records()).toEqual([slime, boss].sort());
    const log = (await db.from("Expeditions").select("status, log").eq("id", expeditionId).single()).data!;
    expect(log.status).toBe("cleared");
    expect(log.log).toContainEqual(expect.objectContaining({ type: "battle_end", drops: [{ item_id: gem, quantity: 3 }] }));

    // 勝ってドロップしたあとに全滅すると失う
    const { expeditionId: e2 } = await startExpedition(db, userId, area);
    const r3 = await advanceExpedition(db, userId, e2, { random: always });
    await winExpeditionBattle(db, userId, r3.battleId!, always);
    const r4 = await advanceExpedition(db, userId, e2, { random: always });
    await fleeFromBattle(db, userId, r4.battleId!);
    expect(await held()).toBe(4);
  });
});
