/**
 * マイハウス（料理・農園）の DB 関数の結合テスト（ローカルの Supabase が必要）
 *   TEST_SUPABASE_URL / TEST_SUPABASE_SERVICE_ROLE_KEY / TEST_SUPABASE_ANON_KEY を付けて実行する。なければスキップする
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const anon = process.env.TEST_SUPABASE_ANON_KEY;
const run = url && key && anon && /127\.0\.0\.1|localhost/.test(url) ? describe : describe.skip;

run("マイハウス（結合テスト）", () => {
  let db: SupabaseClient<Database>;
  let player: SupabaseClient<Database>;
  let userId = "";
  const ids: Record<string, number> = {};

  const ok = <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  };
  const qty = async (item: number) =>
    (await db.from("Player_Items").select("quantity").eq("owner_id", userId).eq("item_id", item).maybeSingle()).data?.quantity ?? 0;

  beforeAll(async () => {
    db = createClient<Database>(url!, key!, { auth: { persistSession: false } });
    const email = `house-${Date.now()}@example.com`;
    const { data, error } = await db.auth.admin.createUser({ email, password: "password123", email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    player = createClient<Database>(url!, anon!, { auth: { persistSession: false } });
    const signIn = await player.auth.signInWithPassword({ email, password: "password123" });
    if (signIn.error) throw signIn.error;

    const add = async (name: string, row: Partial<Database["public"]["Tables"]["Items"]["Insert"]> = {}) =>
      (ids[name] = ok(await db.from("Items").insert({ name, ...row }).select("id").single())!.id);
    await add("テストにんじん");
    await add("テストシチュー", { effect_type: "dish" });
    await add("テストにんじんのタネ", { effect_type: "seed", seed_grow_minutes: 60, seed_min_quantity: 2, seed_max_quantity: 3 });
    ok(await db.from("Items").update({ seed_crop_item_id: ids["テストにんじん"] }).eq("id", ids["テストにんじんのタネ"]));
    await add("テスト農園チケット", { effect_type: "farm_expand", effect_value: 2, usable_in_field: true });
    ok(await db.from("Dish_Ingredients").insert({ dish_item_id: ids["テストシチュー"], item_id: ids["テストにんじん"], quantity: 2 }));
  });

  it("料理: 材料を消費して作る。足りなければ作れない。料理だけセットできる", async () => {
    const stew = ids["テストシチュー"];
    const carrot = ids["テストにんじん"];
    expect((await player.rpc("cook_dish", { p_item_id: stew, p_count: 1 })).error?.message).toContain("アイテムが足りません");
    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: carrot, p_quantity: 5 }));
    expect(ok(await player.rpc("cook_dish", { p_item_id: stew, p_count: 2 }))).toBe(2);
    expect(await qty(carrot)).toBe(1);
    expect(await qty(stew)).toBe(2);
    // 材料のない料理・料理でないアイテムは作れない
    expect((await player.rpc("cook_dish", { p_item_id: carrot, p_count: 1 })).error?.message).toContain("料理ではありません");

    ok(await player.rpc("set_dish", { p_item_id: stew }));
    expect((await player.rpc("set_dish", { p_item_id: carrot })).error?.message).toContain("料理ではありません");
    expect(ok(await player.from("profiles").select("dish_item_id").eq("id", userId).single())!.dish_item_id).toBe(stew);
    ok(await player.rpc("set_dish", { p_item_id: null as never }));
  });

  it("農園: タネ 1 個で区画を 1 つ使い、育ったら範囲の個数を収穫する（タネも戻る）。チケットで区画が増える", async () => {
    const seed = ids["テストにんじんのタネ"];
    const carrot = ids["テストにんじん"];
    // 新しいタネは 0〜2 個戻る。このテストでは 1 個ちょうどにする（植えた時点の設定が使われる）
    expect(ok(await db.from("Items").select("seed_return_min, seed_return_max").eq("id", seed).single())).toEqual({ seed_return_min: 0, seed_return_max: 2 });
    ok(await db.from("Items").update({ seed_return_min: 1, seed_return_max: 1 }).eq("id", seed));
    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: seed, p_quantity: 3 }));
    ok(await player.rpc("plant_seed", { p_slot: 1, p_seed_item_id: seed }));
    expect(await qty(seed)).toBe(2);
    expect((await player.rpc("plant_seed", { p_slot: 1, p_seed_item_id: seed })).error?.message).toContain("もう植えてあります");
    // はじめは 3 区画
    expect((await player.rpc("plant_seed", { p_slot: 4, p_seed_item_id: seed })).error?.message).toContain("まだ使えません");
    expect((await player.rpc("plant_seed", { p_slot: 2, p_seed_item_id: carrot })).error?.message).toContain("タネではありません");

    expect((await player.rpc("harvest_plot", { p_slot: 1 })).error?.message).toContain("まだ育っていません");
    ok(await db.from("Player_Farm_Plots").update({ ready_at: new Date(Date.now() - 1000).toISOString() }).eq("owner_id", userId).eq("slot", 1));
    const before = await qty(carrot);
    ok(await db.from("Items").update({ seed_return_min: 0, seed_return_max: 0 }).eq("id", seed));
    const got = ok(await player.rpc("harvest_plot", { p_slot: 1 })) as { quantity: number; seeds: number };
    expect(got.quantity).toBeGreaterThanOrEqual(2);
    expect(got.quantity).toBeLessThanOrEqual(3);
    expect(got.seeds).toBe(1);
    expect(await qty(carrot)).toBe(before + got.quantity);
    expect(await qty(seed)).toBe(3);
    expect((await player.rpc("harvest_plot", { p_slot: 1 })).error?.message).toContain("何も植えていません");

    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: ids["テスト農園チケット"], p_quantity: 1 }));
    ok(await player.rpc("use_field_item", { p_item_id: ids["テスト農園チケット"] }));
    expect(ok(await player.from("profiles").select("farm_slots").eq("id", userId).single())!.farm_slots).toBe(5);
    ok(await player.rpc("plant_seed", { p_slot: 5, p_seed_item_id: seed }));
  });
  it("タマゴ: 孵化すると、ランクの通常合成で生まれるモンスターから 1 匹が決めたレベルで生まれる", async () => {
    // 必ず候補がいるように、このテスト用の種族を足す（合成で選べないものは生まれない）
    const sp = ok(
      await db
        .from("Monster_Species")
        .insert([
          { name: "テストたまごドラゴン", rank: "D", fusion_selectable: true, hp: 100, mp: 10, atk: 50, def: 50, int: 50, spd: 50 },
          { name: "テスト合成不可ドラゴン", rank: "D", fusion_selectable: false, hp: 100, mp: 10, atk: 50, def: 50, int: 50, spd: 50 },
        ])
        .select("id, name"),
    )!;
    const egg = ok(await db.from("Items").insert({ name: "テストタマゴ", effect_type: "egg", egg_rank: "D", egg_level: 5 }).select("id").single())!.id;
    const blank = ok(await db.from("Items").insert({ name: "テスト空タマゴ", effect_type: "egg" }).select("id").single())!.id;
    expect((await player.rpc("hatch_egg", { p_item_id: egg })).error?.message).toContain("アイテムが足りません");
    expect((await player.rpc("hatch_egg", { p_item_id: ids["テストにんじん"] })).error?.message).toContain("タマゴではありません");
    expect((await player.rpc("hatch_egg", { p_item_id: blank })).error?.message).toContain("ランクが決まっていません");

    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: egg, p_quantity: 20 }));
    const born = new Set<number>();
    for (let i = 0; i < 20; i++) {
      const r = ok(await player.rpc("hatch_egg", { p_item_id: egg })) as { species_id: number; level: number; monster_id: string };
      expect(r.level).toBe(5);
      born.add(r.species_id);
    }
    expect(await qty(egg)).toBe(0);
    const species = ok(await db.from("Monster_Species").select("id, rank, fusion_selectable").in("id", [...born]))!;
    expect(species.every((s) => s.rank === "D" && s.fusion_selectable)).toBe(true);
    expect(born.has(sp.find((s) => s.name === "テスト合成不可ドラゴン")!.id)).toBe(false);
    const mine = ok(await db.from("Player_Monsters").select("level, source").eq("owner_id", userId).eq("source", "egg"))!;
    expect(mine).toHaveLength(20);
    expect(mine.every((m) => m.level === 5)).toBe(true);
  });
});
