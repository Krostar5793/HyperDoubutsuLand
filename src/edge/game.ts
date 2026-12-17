/**
 * Supabase Edge Function「game」の入口（Deno で動く）。
 * このファイルは直接デプロイせず、`npm run edge:build` で supabase/functions/game/index.js にまとめてからデプロイする。
 *
 * ブラウザからは supabase.functions.invoke("game", { body: { action, args } }) で呼ぶ。
 * ログイン中のユーザーのアクセストークンで本人確認をしてから、管理者クライアントでゲームの処理を行う。
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { handleGameAction } from "./handlers";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // 事前確認（OPTIONS）の結果をブラウザに覚えてもらい、毎回の往復を減らす（ブラウザごとの上限まで）
  "Access-Control-Max-Age": "86400",
};

/**
 * Supabase が関数に渡すキー。従来のキー（SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY）がなければ、
 * 新しい形式（SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS。{"default": "sb_..."} の JSON）から読む
 */
function envKey(legacy: string, keys: string): string | undefined {
  const v = Deno.env.get(legacy);
  if (v) return v;
  try {
    const all = JSON.parse(Deno.env.get(keys) ?? "{}") as Record<string, string>;
    return all.default ?? Object.values(all)[0];
  } catch {
    return undefined;
  }
}

/**
 * 本人確認用のクライアント（関数が温まっている間は使い回す）。
 * ログインのトークンが非対称鍵（ES256 など）で署名されていれば、公開鍵（JWKS。取得したら覚えておく）で
 * この場で確かめるので、毎回 Auth サーバーに問い合わせなくてよい（対称鍵なら従来どおり問い合わせる）
 */
let authClient: ReturnType<typeof createClient> | null = null;
function authOf(url: string, anonKey: string) {
  authClient ??= createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return authClient;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST で呼んでください" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = envKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");
  const serviceKey = envKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
  if (!url || !anonKey || !serviceKey) return json({ error: "サーバーの設定が足りません" }, 500);

  // 本人確認（ゲストも含む）
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "ログインしてください" }, 401);
  // 本人確認と、リクエストの本文の読み込みは同時に進める
  const [claims, body] = await Promise.all([
    authOf(url, anonKey).auth.getClaims(token),
    req.json().then(
      (b: { action?: unknown; args?: unknown }) => b,
      () => null,
    ),
  ]);
  const userId = claims.error ? null : claims.data?.claims.sub;
  if (!userId) return json({ error: "ログインしてください" }, 401);
  if (!body) return json({ error: "リクエストが不正です" }, 400);
  if (typeof body.action !== "string") return json({ error: "action がありません" }, 400);

  const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const result = await handleGameAction(admin, userId, body.action, (body.args ?? {}) as Record<string, unknown>, {
      allowDev: Deno.env.get("ALLOW_DEV_ACTIONS") === "true",
    });
    return json({ result: result ?? {} });
  } catch (e) {
    // ゲームのルール上のエラー（「戦闘中です」など）は 200 で返し、画面に表示する
    return json({ error: e instanceof Error ? e.message : String(e) });
  }
});
