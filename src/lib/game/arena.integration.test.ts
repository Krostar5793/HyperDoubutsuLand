/**
 * 闘技場の結合テスト（ローカルの Supabase が必要。expedition.integration.test.ts と同じ環境変数）
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { fieldOf, type BattleState } from "./battle";
import { arenaChallenge, arenaCommand, arenaCreate, arenaJoin, arenaList, arenaPublish, arenaSaveParty, arenaSurrender, arenaTick } from "./arena-server";

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const run = url && key && /127\.0\.0\.1|localhost/.test(url) ? describe : describe.skip;

run("闘技場（結合テスト）", () => {
  let db: SupabaseClient<Database>;
  let host = "";
  let guest = "";

  const match = async (id: string) => (await db.from("Arena_Matches").select("*").eq("id", id).single()).data!;

  beforeAll(async () => {
    db = createClient<Database>(url!, key!, { auth: { persistSession: false } });
    const user = async (name: string) => {
      const { data, error } = await db.auth.admin.createUser({ email: `${name}-${Date.now()}@example.com`, password: "password123", email_confirm: true });
      if (error) throw error;
      return data.user.id;
    };
    host = await user("arena-host");
    guest = await user("arena-guest");
    const sp = (await db.from("Monster_Species").insert({ name: "テスト闘士", rank: "C", hp: 1183, mp: 89, atk: 493, def: 405, int: 329, spd: 405 }).select("id").single()).data!.id;
    for (const owner of [host, guest]) {
      for (const slot of [1, 5]) {
        const m = await db.rpc("grant_monster", { p_owner_id: owner, p_species_id: sp, p_level: 3, p_source: "test" });
        const r = await db.from("Arena_Party").insert({ owner_id: owner, slot, monster_id: m.data![0].monster_id });
        if (r.error) throw new Error(r.error.message);
      }
    }
  });

  it("コードで参加して始まり、Lv50 になる。2 人がコマンドを送ると 1 ターン進む", async () => {
    const { matchId, code } = await arenaCreate(db, host);
    expect(code).toMatch(/^[2-9A-Z]{6}$/);
    await expect(arenaJoin(db, host, code)).rejects.toThrow("自分の部屋");
    await arenaJoin(db, guest, code.toLowerCase());
    const m = await match(matchId);
    expect(m.status).toBe("active");
    const state = m.state as unknown as BattleState;
    expect(state.pvp).toBe(true);
    expect(state.fighters.every((f) => f.level === 50)).toBe(true);
    expect(state.fighters.filter((f) => f.side === "enemy" && f.onField).map((f) => f.key)).toEqual(["b1"]);

    // 相手のモンスターは動かせない
    await expect(arenaCommand(db, host, matchId, 1, [{ actor: "b1", type: "defend" }])).resolves.toEqual({});
    await arenaCommand(db, host, matchId, 1, fieldOf(state, "ally").map((f) => ({ actor: f.key, type: "defend" as const })));
    expect((await match(matchId)).turn).toBe(1);
    expect((await match(matchId)).host_ready).toBe(true);
    await arenaCommand(db, guest, matchId, 1, [{ actor: "b1", type: "defend" }]);
    const after = await match(matchId);
    expect(after.turn).toBe(2);
    expect(after.host_ready).toBe(false);
    // コマンドはプレイヤーから読めない（サーバーが消している）
    expect((await db.from("Arena_Commands").select("*").eq("match_id", matchId)).data).toEqual([]);

    // 時間切れ: 期限を過ぎていれば、送っていない側は「戦う」で進む
    await db.from("Arena_Matches").update({ turn_deadline: new Date(Date.now() - 1000).toISOString() }).eq("id", matchId);
    await arenaTick(db, guest, matchId);
    const ticked = await match(matchId);
    expect(ticked.turn).toBe(3);
    expect(ticked.host_timeouts).toBe(1);
    expect(ticked.guest_timeouts).toBe(1);

    // 降参: その場で負け
    await arenaSurrender(db, guest, matchId);
    const done = await match(matchId);
    expect(done.status).toBe("finished");
    expect(done.winner_id).toBe(host);
    expect(done.end_reason).toBe("surrender");

    // レート（同じ 1500 どうし: 勝ち +16 / 負け −16）と勝利報酬（リアルタイムは勝った人に reward_live 個）
    const result = done.result as { host: { delta: number; rating: number; reward: number }; guest: { delta: number; rating: number; reward: number } };
    expect(result.host).toMatchObject({ delta: 16, rating: 1516, reward: 3 });
    expect(result.guest).toMatchObject({ delta: -16, rating: 1484, reward: 0 });
    const medal = (await db.from("Arena_Settings").select("reward_item_id").eq("id", 1).single()).data!.reward_item_id!;
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", host).eq("item_id", medal).single()).data!.quantity).toBe(3);
    expect((await db.from("Arena_Ratings").select("wins, losses").eq("owner_id", guest).single()).data).toEqual({ wins: 0, losses: 1 });
    // 精算は 1 回だけ（もう一度呼んでも変わらない）
    await db.rpc("arena_settle", { p_match_id: matchId });
    expect((await db.from("Arena_Ratings").select("rating").eq("owner_id", host).single()).data!.rating).toBe(1516);
  });

  it("時間切れが 3 回続くと負け", async () => {
    const { matchId, code } = await arenaCreate(db, host);
    await arenaJoin(db, guest, code);
    for (let i = 0; i < 3; i++) {
      const m = await match(matchId);
      if (m.status !== "active") break;
      const state = m.state as unknown as BattleState;
      await arenaCommand(db, host, matchId, m.turn, fieldOf(state, "ally").map((f) => ({ actor: f.key, type: "defend" as const })));
      await db.from("Arena_Matches").update({ turn_deadline: new Date(Date.now() - 1000).toISOString() }).eq("id", matchId);
      await arenaTick(db, host, matchId);
    }
    const done = await match(matchId);
    expect(done.status).toBe("finished");
    expect(done.winner_id).toBe(host);
    expect(done.end_reason).toBe("timeout");
  });

  it("保存したパーティ: 公開したものだけ一覧に出て、挑戦すると相手は公開したときの状態・AI ですぐ進む", async () => {
    const { partyId } = await arenaSaveParty(db, guest, null, "ゲストの本命");
    await expect(arenaChallenge(db, host, partyId)).rejects.toThrow("公開されていません");
    expect((await arenaList(db, host)).entries.some((e) => e.partyId === partyId)).toBe(false);
    await arenaPublish(db, guest, partyId, true);
    // 公開したあとにパーティを崩しても、公開した内容は変わらない
    await db.from("Arena_Party").delete().eq("owner_id", guest).eq("slot", 5);
    const entry = (await arenaList(db, host)).entries.find((e) => e.partyId === partyId)!;
    expect(entry.partyName).toBe("ゲストの本命");
    expect(entry.party.map((m) => m.slot)).toEqual([1, 5]);
    expect((await arenaList(db, guest)).entries.some((e) => e.partyId === partyId)).toBe(false);
    await expect(arenaChallenge(db, guest, partyId)).rejects.toThrow("自分のパーティ");

    const { matchId } = await arenaChallenge(db, host, partyId);
    const m = await match(matchId);
    expect(m.mode).toBe("ghost");
    expect(m.guest_id).toBeNull();
    expect(m.turn_deadline).toBeNull();
    expect(m.guest_name).toContain("ゲストの本命");
    const state = m.state as unknown as BattleState;
    expect(state.fighters.filter((f) => f.side === "enemy").length).toBe(2);
    await arenaCommand(db, host, matchId, 1, fieldOf(state, "ally").map((f) => ({ actor: f.key, type: "defend" as const })));
    const after = await match(matchId);
    expect(after.turn).toBe(2);
    expect((after.state as unknown as BattleState).log[0].join()).toContain("身を守っている");

    const before = (await db.from("Arena_Ratings").select("rating").eq("owner_id", guest).single()).data!.rating;
    await arenaSurrender(db, host, matchId);
    const done = await match(matchId);
    expect(done.status).toBe("finished");
    expect(done.winner_id).toBe(guest);
    // 登録パーティとの対戦: 挑戦した人のレートだけ変わる。公開した人は報酬をもらわない
    const result = done.result as { host: { delta: number }; guest: unknown };
    expect(result.host.delta).toBeLessThan(0);
    expect(result.guest).toBeNull();
    expect((await db.from("Arena_Ratings").select("rating").eq("owner_id", guest).single()).data!.rating).toBe(before);

    // 公開をやめると一覧から消え、挑戦できない
    await arenaPublish(db, guest, partyId, false);
    expect((await arenaList(db, host)).entries.some((e) => e.partyId === partyId)).toBe(false);
  });

  it("勝利報酬は 1 日の上限まで。闘技場ショップでメダルと交換できる", async () => {
    const medal = (await db.from("Arena_Settings").select("reward_item_id").eq("id", 1).single()).data!.reward_item_id!;
    await db.from("Arena_Settings").update({ daily_reward_limit: 1 }).eq("id", 1);
    const u = (await db.auth.admin.createUser({ email: `arena-r-${Date.now()}@example.com`, password: "password123", email_confirm: true })).data.user!.id;
    expect((await db.rpc("arena_reward", { p_owner_id: u, p_quantity: 2 })).data).toBe(2);
    expect((await db.rpc("arena_reward", { p_owner_id: u, p_quantity: 2 })).data).toBe(0);
    await db.from("Arena_Settings").update({ daily_reward_limit: 10 }).eq("id", 1);
    const item = (await db.from("Items").insert({ name: `闘技場の景品${Date.now()}` }).select("id").single()).data!.id;
    const shop = (await db.from("Arena_Shop_Items").insert({ item_id: item, cost_item_id: medal, cost_quantity: 2 }).select("id").single()).data!.id;
    // shop_buy はログインした本人が呼ぶので、ここでは交換の中身（消費と付与）だけ確かめる
    await db.rpc("consume_item", { p_owner_id: u, p_item_id: medal, p_quantity: 2 });
    expect((await db.from("Player_Items").select("quantity").eq("owner_id", u).eq("item_id", medal).single()).data!.quantity).toBe(0);
    await db.from("Arena_Shop_Items").delete().eq("id", shop);
  });

  it("公開したパーティ: 育成状態（特技・装備）は公開したときのまま、パッシブ特技・装備の効果は対戦のたびに今の定義で", async () => {
    const mon = (await db.from("Arena_Party").select("monster_id").eq("owner_id", guest).eq("slot", 1).single()).data!.monster_id;
    // パッシブ特技（防御 +100）と装備（素早さ +50）を付けて公開する
    const skill = (await db.from("Skills").insert({ name: `闘技場テストのパッシブ${Date.now()}`, category: "passive" }).select("id").single()).data!.id;
    const passive = (await db.from("Skill_Passives").insert({ skill_id: skill, effect_type: "stat", stat: "def", mode: "fixed", value: 100 }).select("id").single()).data!.id;
    await db.from("Monster_Skills").delete().eq("monster_id", mon);
    expect((await db.from("Monster_Skills").insert({ monster_id: mon, slot: 1, skill_id: skill })).error).toBeNull();
    const eq = (await db.from("Equipments").insert({ name: `闘技場テストの装備${Date.now()}` }).select("id").single()).data!.id;
    const effect = (await db.from("Equipment_Effects").insert({ equipment_id: eq, effect_type: "stat", stat: "spd", mode: "fixed", value: 50 }).select("id").single()).data!.id;
    const held = (await db.from("Player_Equipments").insert({ owner_id: guest, equipment_id: eq, monster_id: mon }).select("id").single()).data!.id;
    const { partyId } = await arenaSaveParty(db, guest, null, "定義が変わる");
    await arenaPublish(db, guest, partyId, true);

    const enemyB1 = async () => {
      const { matchId } = await arenaChallenge(db, host, partyId);
      const f = (await match(matchId)).state as unknown as BattleState;
      await arenaSurrender(db, host, matchId);
      return f.fighters.find((x) => x.key === "b1")!;
    };
    const before = await enemyB1();

    // 定義を変える（防御 +300・素早さ +80）。個体のほうは特技を忘れて装備も外す（公開したパーティには関係ない）
    await db.from("Skill_Passives").update({ value: 300 }).eq("id", passive);
    await db.from("Equipment_Effects").update({ value: 80 }).eq("id", effect);
    await db.from("Monster_Skills").delete().eq("monster_id", mon);
    await db.from("Player_Equipments").update({ monster_id: null }).eq("id", held);

    const after = await enemyB1();
    expect(after.stats.def - before.stats.def).toBe(200);
    expect(after.stats.spd - before.stats.spd).toBe(30);
    expect(after.passiveSkillIds).toEqual([skill]);
  });

  it("保存は ARENA_SAVED_LIMIT 件まで。上書きすると並びが変わる", async () => {
    const { partyId } = await arenaSaveParty(db, host, null, "1");
    await arenaSaveParty(db, host, partyId, "");
    const row = (await db.from("Arena_Saved_Parties").select("name, slots").eq("id", partyId).single()).data!;
    expect(row.name).toBe("1");
    for (let i = 2; i <= 10; i++) await arenaSaveParty(db, host, null, String(i));
    await expect(arenaSaveParty(db, host, null, "11")).rejects.toThrow("10 件まで");
  });
});
