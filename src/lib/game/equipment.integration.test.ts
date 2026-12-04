/**
 * 装備の結合テスト（ローカルの Supabase が必要。expedition.integration.test.ts と同じ環境変数）
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { buildBattle } from "./battle-server";

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const run = url && key && /127\.0\.0\.1|localhost/.test(url) ? describe : describe.skip;

run("装備（結合テスト）", () => {
  let db: SupabaseClient<Database>;
  let userId = "";
  let monsterId = "";
  let speciesId = 0;

  beforeAll(async () => {
    db = createClient<Database>(url!, key!, { auth: { persistSession: false } });
    const { data, error } = await db.auth.admin.createUser({ email: `equip-${Date.now()}@example.com`, password: "password123", email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    speciesId = (await db.from("Monster_Species").insert({ name: "テスト剣士", rank: "B", hp: 30, mp: 10, atk: 20, def: 10, int: 5, spd: 10 }).select("id").single()).data!.id;
    monsterId = (await db.rpc("grant_monster", { p_owner_id: userId, p_species_id: speciesId, p_level: 5, p_source: "test" })).data![0].monster_id;
    await db.from("Player_Monsters").update({ party_slot: 1 }).eq("id", monsterId);
  });

  const atk = async () => {
    const st = await buildBattle(db, userId, [{ id: "e1", species_id: speciesId, level: 1, isBoss: false }], false, {});
    return st.fighters.find((f) => f.key === "a1")!.stats.atk;
  };

  it("身に着けた装備の効果がステータスに入る（強化値で伸びる）", async () => {
    const base = await atk();
    const eq = (await db.from("Equipments").insert({ name: "テストの剣", slot: "weapon", growth_per_level: 10 }).select("id").single()).data!.id;
    await db.from("Equipment_Effects").insert({ equipment_id: eq, effect_type: "stat", stat: "atk", mode: "fixed", value: 10 });
    const owned = (await db.rpc("grant_equipment", { p_owner_id: userId, p_equipment_id: eq, p_plus: 2 })).data!;
    expect(await atk()).toBe(base); // 持っているだけでは効かない
    await db.from("Player_Equipments").update({ monster_id: monsterId }).eq("id", owned);
    expect(await atk()).toBe(base + 12); // 10 × (1 + 2 × 10%)
  });
});
