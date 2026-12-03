/**
 * Edge Function「game」の中身の結合テスト（ローカルの Supabase が必要。expedition.integration と同じ環境変数）
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { handleGameAction } from "./handlers";

const url = process.env.TEST_SUPABASE_URL;
const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const run = url && key && /127\.0\.0\.1|localhost/.test(url) ? describe : describe.skip;

run("Edge Function game（結合テスト）", () => {
  let db: SupabaseClient<Database>;
  let userId = "";

  beforeAll(async () => {
    db = createClient<Database>(url!, key!, { auth: { persistSession: false } });
    const { data, error } = await db.auth.admin.createUser({ email: `edge-${Date.now()}@example.com`, password: "password123", email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
  });

  it("知らない操作・不正な引数・開発用の操作（許可なし）は拒否する", async () => {
    await expect(handleGameAction(db, userId, "nope", {})).rejects.toThrow("不明な操作です");
    await expect(handleGameAction(db, userId, "advance", {})).rejects.toThrow("expeditionId が不正です");
    await expect(handleGameAction(db, userId, "start_expedition", { areaId: "1" })).rejects.toThrow();
    await expect(handleGameAction(db, userId, "dev_grant_perica", {})).rejects.toThrow("開発用の機能は使えません");
  });

  it("バトルメンバーがいなければ出発できない", async () => {
    await expect(handleGameAction(db, userId, "start_expedition", { areaId: 1 })).rejects.toThrow("バトルメンバーが 1 体もいません");
  });

  it("チュートリアルをスキップして最初のモンスターを選ぶと、出発できる", async () => {
    await handleGameAction(db, userId, "tutorial_skip", {});
    const starter = (await db.from("Starter_Options").select("species_id").limit(1).single()).data!;
    const r = (await handleGameAction(db, userId, "choose_starter", { speciesId: starter.species_id })) as { monsterId: string };
    expect(r.monsterId).toBeTruthy();
    const area = (await db.from("Areas").select("id").eq("is_active", true).eq("is_tutorial", false).limit(1).single()).data!;
    const e = (await handleGameAction(db, userId, "start_expedition", { areaId: area.id })) as { expeditionId: string };
    expect(e.expeditionId).toBeTruthy();
    await handleGameAction(db, userId, "retreat", { expeditionId: e.expeditionId });
  });

  it("開発用の操作は、許可したときだけ使える", async () => {
    await handleGameAction(db, userId, "dev_grant_perica", {}, { allowDev: true });
    const money = (await db.from("Player_Currencies").select("amount").eq("owner_id", userId).single()).data!;
    expect(money.amount).toBe(1000);
  });
});
