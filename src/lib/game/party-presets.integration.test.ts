/**
 * 編成のプリセットの DB 関数の結合テスト（ローカルの Supabase が必要）
 *   TEST_SUPABASE_URL / TEST_SUPABASE_SERVICE_ROLE_KEY / TEST_SUPABASE_ANON_KEY を付けて実行する。なければスキップする
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const anon = process.env.TEST_SUPABASE_ANON_KEY;
const run = url && key && anon && /127\.0\.0\.1|localhost/.test(url) ? describe : describe.skip;

run("編成のプリセット（結合テスト）", () => {
  let db: SupabaseClient<Database>;
  let player: SupabaseClient<Database>;
  let userId = "";
  let species = 0;

  const ok = <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  };
  const grant = async () =>
    (ok(await db.rpc("grant_monster", { p_owner_id: userId, p_species_id: species, p_level: 3, p_source: "test" })) as { monster_id: string }[])[0].monster_id;
  const layout = async () =>
    Object.fromEntries(
      ok(await db.from("Player_Monsters").select("id, party_slot").eq("owner_id", userId).not("party_slot", "is", null))!.map((m) => [m.id, m.party_slot]),
    );

  beforeAll(async () => {
    db = createClient<Database>(url!, key!, { auth: { persistSession: false } });
    const email = `preset-${Date.now()}@example.com`;
    const { data, error } = await db.auth.admin.createUser({ email, password: "password123", email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    player = createClient<Database>(url!, anon!, { auth: { persistSession: false } });
    const signIn = await player.auth.signInWithPassword({ email, password: "password123" });
    if (signIn.error) throw signIn.error;
    species = ok(await db.from("Monster_Species").insert({ name: `テストプリセットスライム${Date.now()}`, size: 1 }).select("id").single())!.id;
    ok(await db.from("profiles").update({ box_capacity: 100 }).eq("id", userId));
  });

  it("保存・呼び出し・上書き・名前の変更・削除。いなくなったモンスターは飛ばす", async () => {
    const [a, b, c, d] = [await grant(), await grant(), await grant(), await grant()];
    ok(await player.rpc("set_party_layout", { p_slots: [{ monster_id: a, slot: 1 }, { monster_id: b, slot: 2 }, { monster_id: c, slot: 5 }] }));
    const p1 = ok(await player.rpc("save_party_preset", { p_id: null as unknown as number, p_name: "  いつもの  " }))!;

    ok(await player.rpc("set_party_layout", { p_slots: [{ monster_id: d, slot: 1 }] }));
    expect(await layout()).toEqual({ [d]: 1 });
    expect(ok(await player.rpc("load_party_preset", { p_id: p1 }))).toBe(0);
    expect(await layout()).toEqual({ [a]: 1, [b]: 2, [c]: 5 });

    // 上書き保存・名前の変更
    ok(await player.rpc("set_party_layout", { p_slots: [{ monster_id: b, slot: 3 }, { monster_id: d, slot: 4 }] }));
    ok(await player.rpc("save_party_preset", { p_id: p1, p_name: "" }));
    ok(await player.rpc("rename_party_preset", { p_id: p1, p_name: "ボス用" }));
    const row = ok(await player.from("Party_Presets").select("name, slots").eq("id", p1).single())!;
    expect(row.name).toBe("ボス用");
    expect(row.slots).toEqual([{ monster_id: b, slot: 3 }, { monster_id: d, slot: 4 }]);

    // 保管庫に入れたモンスターは飛ばす
    ok(await player.rpc("set_party_layout", { p_slots: [{ monster_id: a, slot: 1 }] }));
    ok(await db.from("Player_Monsters").update({ in_storage: true }).eq("id", d));
    expect(ok(await player.rpc("load_party_preset", { p_id: p1 }))).toBe(1);
    expect(await layout()).toEqual({ [b]: 3 });

    // バトルメンバーがいない編成は保存できない
    ok(await player.rpc("set_party_layout", { p_slots: [{ monster_id: c, slot: 5 }] }));
    expect((await player.rpc("save_party_preset", { p_id: null as unknown as number, p_name: "x" })).error?.message).toContain("バトルメンバー");

    ok(await player.rpc("delete_party_preset", { p_id: p1 }));
    expect((await player.rpc("load_party_preset", { p_id: p1 })).error?.message).toContain("見つかりません");
  });

  it("ログインしていない人には見えない。10 件まで", async () => {
    const anonClient = createClient<Database>(url!, anon!, { auth: { persistSession: false } });
    expect((await anonClient.from("Party_Presets").select("id")).data ?? []).toEqual([]);

    const m = await grant();
    ok(await player.rpc("set_party_layout", { p_slots: [{ monster_id: m, slot: 1 }] }));
    for (let i = 0; i < 10; i++) ok(await player.rpc("save_party_preset", { p_id: null as unknown as number, p_name: `p${i}` }));
    expect((await player.rpc("save_party_preset", { p_id: null as unknown as number, p_name: "11" })).error?.message).toContain("10 件まで");
  });
});
