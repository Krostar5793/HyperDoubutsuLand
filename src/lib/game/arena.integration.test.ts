/**
 * 闘技場の結合テスト（ローカルの Supabase が必要。expedition.integration.test.ts と同じ環境変数）
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { fieldOf, type BattleState } from "./battle";
import { arenaChallenge, arenaCommand, arenaCreate, arenaJoin, arenaList, arenaSurrender, arenaTick } from "./arena-server";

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
    const sp = (await db.from("Monster_Species").insert({ name: "テスト闘士", rank: "C", hp: 50, mp: 10, atk: 30, def: 20, int: 10, spd: 20 }).select("id").single()).data!.id;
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

  it("登録パーティと対戦: 公開した人だけ一覧に出て、挑戦すると相手は AI ですぐ進む", async () => {
    await expect(arenaChallenge(db, host, guest)).rejects.toThrow("公開されていません");
    expect((await arenaList(db, host)).entries.some((e) => e.ownerId === guest)).toBe(false);
    await db.from("Arena_Entries").upsert({ owner_id: guest, listed: true });
    const list = await arenaList(db, host);
    const entry = list.entries.find((e) => e.ownerId === guest)!;
    expect(entry.party.map((m) => m.slot)).toEqual([1, 5]);
    expect((await arenaList(db, guest)).entries.some((e) => e.ownerId === guest)).toBe(false);

    const { matchId } = await arenaChallenge(db, host, guest);
    const m = await match(matchId);
    expect(m.mode).toBe("ghost");
    expect(m.guest_id).toBeNull();
    expect(m.turn_deadline).toBeNull();
    const state = m.state as unknown as BattleState;
    await arenaCommand(db, host, matchId, 1, fieldOf(state, "ally").map((f) => ({ actor: f.key, type: "defend" as const })));
    const after = await match(matchId);
    expect(after.turn).toBe(2);
    expect((after.state as unknown as BattleState).log[0].join()).toContain("身を守っている");

    await arenaSurrender(db, host, matchId);
    const done = await match(matchId);
    expect(done.status).toBe("finished");
    expect(done.winner_id).toBe(guest);
  });
});
