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
  it("預り所（ふ化）: ランクのタマゴを置くと、時間のあとにランクの通常合成で生まれるモンスターが決めたレベルで生まれる", async () => {
    const sp = ok(
      await db
        .from("Monster_Species")
        .insert([
          { name: "テストたまごドラゴン", rank: "D", fusion_selectable: true, hp: 100, mp: 10, atk: 50, def: 50, int: 50, spd: 50 },
          { name: "テスト合成不可ドラゴン", rank: "D", fusion_selectable: false, hp: 100, mp: 10, atk: 50, def: 50, int: 50, spd: 50 },
        ])
        .select("id, name"),
    )!;
    const egg = ok(await db.from("Items").insert({ name: "テストタマゴ", effect_type: "egg", egg_rank: "D", egg_level: 5, egg_hatch_minutes: 30 }).select("id").single())!.id;
    const blank = ok(await db.from("Items").insert({ name: "テスト空タマゴ", effect_type: "egg" }).select("id").single())!.id;
    expect((await player.rpc("incubate_egg", { p_slot: 1, p_item_id: egg })).error?.message).toContain("アイテムが足りません");
    expect((await player.rpc("incubate_egg", { p_slot: 1, p_item_id: ids["テストにんじん"] })).error?.message).toContain("タマゴではありません");
    expect((await player.rpc("incubate_egg", { p_slot: 1, p_item_id: blank })).error?.message).toContain("決まっていません");

    ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: egg, p_quantity: 10 }));
    expect((await player.rpc("incubate_egg", { p_slot: 4, p_item_id: egg })).error?.message).toContain("使えません");
    const born = new Set<number>();
    for (let i = 0; i < 10; i++) {
      ok(await player.rpc("incubate_egg", { p_slot: 1, p_item_id: egg }));
      if (i === 0) {
        expect((await player.rpc("incubate_egg", { p_slot: 1, p_item_id: egg })).error?.message).toContain("もうタマゴを置いています");
        expect((await player.rpc("hatch_collect", { p_slot: 1 })).error?.message).toContain("まだふ化していません");
        const plot = ok(await player.from("Player_Hatchery").select("egg_name, started_at, ready_at").eq("slot", 1).single())!;
        expect(plot.egg_name).toBe("テストタマゴ");
        expect(new Date(plot.ready_at).getTime() - new Date(plot.started_at).getTime()).toBeCloseTo(30 * 60000, -3);
      }
      ok(await db.from("Player_Hatchery").update({ ready_at: new Date(Date.now() - 1000).toISOString() }).eq("owner_id", userId));
      const r = ok(await player.rpc("hatch_collect", { p_slot: 1 })) as unknown as { species_id: number; level: number };
      expect(r.level).toBe(5);
      born.add(r.species_id);
    }
    expect(await qty(egg)).toBe(0);
    const species = ok(await db.from("Monster_Species").select("id, rank, fusion_selectable").in("id", [...born]))!;
    expect(species.every((s) => s.rank === "D" && s.fusion_selectable)).toBe(true);
    expect(born.has(sp.find((s) => s.name === "テスト合成不可ドラゴン")!.id)).toBe(false);
    expect(ok(await db.from("Player_Monsters").select("level").eq("owner_id", userId).eq("source", "egg"))!).toHaveLength(10);
  });

  it("預り所（預かる）: 同じ種族の控えの 2 体を預けると、預けている間は編成・お別れできず、時間のあとにその種族のタマゴがもらえる", async () => {
    const dragon = ok(await db.from("Monster_Species").select("id, name").eq("name", "テストたまごドラゴン").limit(1).single())!;
    const other = ok(await db.from("Monster_Species").select("id").eq("name", "テスト合成不可ドラゴン").limit(1).single())!;
    const grant = async (species: number) =>
      (ok(await db.rpc("grant_monster", { p_owner_id: userId, p_species_id: species, p_level: 3, p_source: "test" })) as { monster_id: string }[])[0].monster_id;
    ok(await db.from("Player_Monsters").delete().eq("owner_id", userId));
    ok(await db.from("profiles").update({ box_capacity: 100 }).eq("id", userId));
    const a = await grant(dragon.id);
    const b = await grant(dragon.id);
    const c = await grant(other.id);
    const d = await grant(dragon.id);

    expect((await player.rpc("daycare_deposit", { p_slot: 1, p_monster_a: a, p_monster_b: c })).error?.message).toContain("同じ種族");
    expect((await player.rpc("daycare_deposit", { p_slot: 1, p_monster_a: a, p_monster_b: a })).error?.message).toContain("ちがうモンスター");
    ok(await db.from("Player_Monsters").update({ party_slot: 1 }).eq("id", d));
    expect((await player.rpc("daycare_deposit", { p_slot: 1, p_monster_a: a, p_monster_b: d })).error?.message).toContain("控えにいるモンスターだけ");
    expect((await player.rpc("daycare_deposit", { p_slot: 4, p_monster_a: a, p_monster_b: b })).error?.message).toContain("使えません");

    ok(await player.rpc("daycare_deposit", { p_slot: 1, p_monster_a: a, p_monster_b: b }));
    expect(ok(await db.from("Player_Monsters").select("in_daycare").in("id", [a, b]))!.every((m) => m.in_daycare)).toBe(true);
    // 預けている間: 編成・お別れ・闘技場の登録・二重に預けることはできない
    expect((await player.rpc("set_party_layout", { p_slots: [{ monster_id: a, slot: 2 }] })).error?.message).toContain("預り所に預けているモンスター");
    expect((await player.rpc("release_monster", { p_monster_id: a })).error?.message).toContain("預り所に預けているモンスター");
    expect((await player.rpc("set_arena_slot", { p_monster_id: b, p_slot: 1 })).error?.message).toContain("預り所に預けているモンスター");
    expect((await player.rpc("daycare_deposit", { p_slot: 2, p_monster_a: a, p_monster_b: b })).error?.message).toContain("すでに預けている");
    expect((await player.rpc("daycare_collect", { p_slot: 1 })).error?.message).toContain("まだタマゴが生まれていません");

    ok(await db.from("Player_Daycare").update({ ready_at: new Date(Date.now() - 1000).toISOString() }).eq("owner_id", userId));
    const got = ok(await player.rpc("daycare_collect", { p_slot: 1 })) as unknown as { egg_item_id: number };
    const eggItem = ok(await db.from("Items").select("name, effect_type, egg_species_id").eq("id", got.egg_item_id).single())!;
    expect(eggItem).toEqual({ name: `${dragon.name}のタマゴ`, effect_type: "egg", egg_species_id: dragon.id });
    expect(await qty(got.egg_item_id)).toBe(1);
    expect(ok(await db.from("Player_Monsters").select("in_daycare").in("id", [a, b]))!.every((m) => !m.in_daycare)).toBe(true);

    // 種族のタマゴは、その種族が生まれる（アイテムは種族ごとに 1 つを使い回す）
    ok(await player.rpc("incubate_egg", { p_slot: 2, p_item_id: got.egg_item_id }));
    ok(await db.from("Player_Hatchery").update({ ready_at: new Date(Date.now() - 1000).toISOString() }).eq("owner_id", userId));
    expect((ok(await player.rpc("hatch_collect", { p_slot: 2 })) as unknown as { species_id: number }).species_id).toBe(dragon.id);

    // 途中で引き取ると、タマゴはもらえない
    ok(await player.rpc("daycare_deposit", { p_slot: 2, p_monster_a: a, p_monster_b: b }));
    expect((ok(await player.rpc("daycare_collect", { p_slot: 2, p_cancel: true })) as unknown as { egg_item_id: number | null }).egg_item_id).toBeNull();
    expect(await qty(got.egg_item_id)).toBe(0);
    ok(await player.rpc("daycare_deposit", { p_slot: 1, p_monster_a: a, p_monster_b: b }));
    ok(await player.rpc("daycare_collect", { p_slot: 1, p_cancel: true }));
    expect(ok(await db.from("Items").select("id").eq("egg_species_id", dragon.id))).toHaveLength(1);
    ok(await player.rpc("release_monster", { p_monster_id: a }));
  });
  it("特技を覚えるアイテム: 空きの枠に覚える。枠が足りなければ選んだ特技を忘れさせて覚え、アイテムを 1 個使う", async () => {
    const sp = ok(
      await db.from("Monster_Species").insert({ name: "テスト特技ドラゴン", rank: "D", hp: 100, mp: 10, atk: 50, def: 50, int: 50, spd: 50 }).select("id").single(),
    )!.id;
    const slots = ok(await db.rpc("skill_slots_for_species", { p_species_id: sp })) as number;
    const sk = ok(
      await db
        .from("Skills")
        .insert(Array.from({ length: slots + 1 }, (_, i) => ({ name: `テスト技${i + 1}`, slot_cost: i === slots ? 2 : 1 })))
        .select("id")
        .order("id"),
    )!.map((r) => r.id);
    // 図鑑の特技: 1, 2
    ok(await db.from("Species_Skills").insert([{ species_id: sp, slot: 1, skill_id: sk[0] }, { species_id: sp, slot: 2, skill_id: sk[1] }]));
    const mon = (ok(await db.rpc("grant_monster", { p_owner_id: userId, p_species_id: sp, p_level: 3, p_source: "test" })) as { monster_id: string }[])[0].monster_id;
    const book = async (skill: number) => {
      const id = ok(await db.from("Items").insert({ name: `テストの書${skill}`, effect_type: "skill_learn", learn_skill_id: skill }).select("id").single())!.id;
      ok(await db.rpc("grant_item", { p_owner_id: userId, p_item_id: id, p_quantity: 2 }));
      return id;
    };
    const learn = (item: number, forget: number[] = []) => player.rpc("learn_skill_from_item", { p_item_id: item, p_monster_id: mon, p_forget_slots: forget });
    const skills = async () => ok(await db.from("Monster_Skills").select("slot, skill_id").eq("monster_id", mon).order("slot"))!.map((r) => r.skill_id);

    expect((await learn(ids["テストにんじん"])).error?.message).toContain("特技を覚えるアイテムではありません");
    // 空きの枠に覚える（図鑑の特技を写してから足す）
    const b3 = await book(sk[2]);
    expect(ok(await learn(b3))).toMatchObject({ skill_name: "テスト技3", forgot_names: [] });
    expect(await skills()).toEqual([sk[0], sk[1], sk[2]]);
    expect(await qty(b3)).toBe(1);
    expect((await learn(b3)).error?.message).toContain("もう覚えています");
    // 枠をいっぱいにする
    for (let i = 3; i < slots; i++) ok(await learn(await book(sk[i])));
    expect(await skills()).toHaveLength(slots);
    // 枠 2 の特技: 1 つ忘れても足りない → 2 つ忘れさせて覚える（最初に忘れた特技の場所に入る）
    const big = await book(sk[slots]);
    expect((await learn(big)).error?.message).toContain("忘れさせる特技を選んでください");
    expect((await learn(big, [2])).error?.message).toContain("あと 1 枠");
    expect(ok(await learn(big, [2, 4]))).toMatchObject({ skill_name: `テスト技${slots + 1}`, forgot_names: ["テスト技2", "テスト技4"] });
    const after = await skills();
    expect(after[1]).toBe(sk[slots]);
    expect(after).not.toContain(sk[1]);
    expect(after).not.toContain(sk[3]);
    expect(await qty(big)).toBe(1);
    // 預り所のモンスターには使えない
    ok(await db.from("Player_Monsters").update({ in_daycare: true }).eq("id", mon));
    expect((await learn(await book(sk[1]))).error?.message).toContain("預り所");
  });
});
