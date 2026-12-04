import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { normalizeCommands, runTurn, surrenderBattle, type BattleState, type Command } from "./battle";
import { buildArenaBattle } from "./battle-server";
import { check, one, rows } from "./db";

/**
 * 闘技場のリアルタイム対戦（サーバー側）。引数の supabase は管理者クライアント。
 *   ・ホストが部屋を作ると対戦コードが出る。ゲストがコードを入れると始まる
 *   ・毎ターン、2 人がコマンドを送る。そろったら 1 ターン進める（どちらが先に送っても、進めるのは 1 回だけ）
 *   ・制限時間（ARENA.turnSeconds）を過ぎたら、送っていない側は全員「戦う」。ARENA.maxTimeouts 回続けて時間切れなら負け
 *   ・降参したらその場で負け
 * 戦闘の状態はホストを味方（ally）、ゲストを敵（enemy）として持つ。ゲストの画面では mirrorBattle で入れ替えて見せる
 */
export const ARENA = {
  turnSeconds: 60,
  maxTimeouts: 3,
  /** 相手を待つ部屋の有効時間（分） */
  waitMinutes: 30,
  codeLength: 6,
} as const;

type Admin = SupabaseClient<Database>;
type Match = Database["public"]["Tables"]["Arena_Matches"]["Row"];
type Side = "host" | "guest";

/** 紛らわしい文字（0/O、1/I/L）を除いた対戦コード */
const CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCode = () => Array.from({ length: ARENA.codeLength }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const deadline = () => new Date(Date.now() + ARENA.turnSeconds * 1000).toISOString();

async function displayName(supabase: Admin, userId: string) {
  const { data } = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  return data?.display_name || "名無しのトレーナー";
}

async function loadMatch(supabase: Admin, matchId: string, userId: string): Promise<{ match: Match; side: Side }> {
  const match = check(await supabase.from("Arena_Matches").select("*").eq("id", matchId).maybeSingle());
  if (!match || (match.host_id !== userId && match.guest_id !== userId)) throw new Error("対戦が見つかりません");
  return { match, side: match.host_id === userId ? "host" : "guest" };
}

/** 自分が入っている、受付中・対戦中の部屋 */
export async function arenaCurrent(supabase: Admin, userId: string) {
  const list = rows(
    await supabase
      .from("Arena_Matches")
      .select("id, status, code")
      .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
      .in("status", ["waiting", "active"])
      .order("created_at", { ascending: false }),
  );
  return { match: list[0] ?? null };
}

/** 部屋を作る（対戦コードを返す）。前に作った受付中の部屋は閉じる */
export async function arenaCreate(supabase: Admin, userId: string) {
  const party = rows(await supabase.from("Arena_Party").select("slot").eq("owner_id", userId));
  if (!party.some((r) => r.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーを登録してください");
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active"),
  );
  if (active.length) throw new Error("対戦中の試合があります");
  check(await supabase.from("Arena_Matches").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("host_id", userId).eq("status", "waiting"));
  const name = await displayName(supabase, userId);
  // コードが重なったら作り直す（受付中・対戦中のコードは DB で重ならないようにしている）
  for (let i = 0; i < 5; i++) {
    const res = await supabase.from("Arena_Matches").insert({ code: newCode(), host_id: userId, host_name: name }).select("id, code").single();
    if (!res.error) return { matchId: res.data.id, code: res.data.code! };
    if (!res.error.message.includes("duplicate")) throw new Error(res.error.message);
  }
  throw new Error("対戦コードを作れませんでした。もう一度お試しください");
}

/** 受付中の部屋を閉じる（ホストだけ） */
export async function arenaCancel(supabase: Admin, userId: string, matchId: string) {
  check(
    await supabase
      .from("Arena_Matches")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", matchId)
      .eq("host_id", userId)
      .eq("status", "waiting"),
  );
  return {};
}

/** 対戦コードで参加する。2 人のパーティで戦闘を作って始める */
export async function arenaJoin(supabase: Admin, userId: string, code: string) {
  const normalized = code.trim().toUpperCase();
  const match = check(
    await supabase.from("Arena_Matches").select("*").eq("code", normalized).eq("status", "waiting").maybeSingle(),
  );
  if (!match) throw new Error("その対戦コードの部屋が見つかりません");
  if (match.host_id === userId) throw new Error("自分の部屋には参加できません");
  if (Date.now() - new Date(match.created_at).getTime() > ARENA.waitMinutes * 60 * 1000) {
    await arenaCancel(supabase, match.host_id, match.id);
    throw new Error("その部屋は時間切れで閉じられました");
  }
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active"),
  );
  if (active.length) throw new Error("対戦中の試合があります");

  const state = await buildArenaBattle(supabase, match.host_id, userId);
  const name = await displayName(supabase, userId);
  // 同時に 2 人が参加しても、始まるのは 1 回だけ（受付中のときだけ書き換える）
  const updated = rows(
    await supabase
      .from("Arena_Matches")
      .update({
        guest_id: userId,
        guest_name: name,
        status: "active",
        state: state as unknown as Json,
        turn: state.turn,
        turn_deadline: deadline(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", match.id)
      .eq("status", "waiting")
      .select("id"),
  );
  if (!updated.length) throw new Error("その部屋はもう始まっています");
  return { matchId: match.id };
}

/** そのターンのコマンドを送る。2 人そろったらターンを進める（登録パーティとの対戦なら、相手は AI ですぐ進む） */
export async function arenaCommand(supabase: Admin, userId: string, matchId: string, turn: number, commands: Command[]) {
  const { match, side } = await loadMatch(supabase, matchId, userId);
  if (match.status !== "active" || !match.state) throw new Error("この対戦は終わっています");
  if (match.turn !== turn) throw new Error("ターンがずれています。画面を読み直してください");
  const state = match.state as unknown as BattleState;
  if (match.mode === "ghost") {
    // 相手のコマンドを渡さない → AI が動かす
    const next = runTurn(state, commands);
    if (next.result) {
      await finish(supabase, match, next, next.result === "won" ? match.host_id : match.opponent_id, "ko");
      return {};
    }
    check(
      await supabase
        .from("Arena_Matches")
        .update({ state: next as unknown as Json, turn: next.turn, updated_at: new Date().toISOString() })
        .eq("id", matchId)
        .eq("turn", turn)
        .eq("status", "active"),
    );
    return {};
  }
  // 送られたコマンドが正しいか、自分の側として確かめる（相手のモンスターは動かせない）
  normalizeCommands(state, commands, side === "host" ? "ally" : "enemy");
  check(
    await supabase
      .from("Arena_Commands")
      .upsert({ match_id: matchId, side, turn, commands: commands as unknown as NonNullable<Json> }, { onConflict: "match_id,side" }),
  );
  check(
    await supabase
      .from("Arena_Matches")
      .update(side === "host" ? { host_ready: true, host_timeouts: 0 } : { guest_ready: true, guest_timeouts: 0 })
      .eq("id", matchId)
      .eq("turn", turn),
  );
  await resolveIfReady(supabase, matchId, turn, false);
  return {};
}

/** 制限時間を過ぎていたら、送っていない側を「戦う」にしてターンを進める（どちらの画面から呼んでもよい） */
export async function arenaTick(supabase: Admin, userId: string, matchId: string) {
  const { match } = await loadMatch(supabase, matchId, userId);
  if (match.status === "active" && match.turn_deadline && new Date(match.turn_deadline).getTime() <= Date.now()) {
    await resolveIfReady(supabase, matchId, match.turn, true);
  }
  return {};
}

/** 降参する。その場で負け */
export async function arenaSurrender(supabase: Admin, userId: string, matchId: string) {
  const { match, side } = await loadMatch(supabase, matchId, userId);
  if (match.status !== "active" || !match.state) throw new Error("この対戦は終わっています");
  const name = (side === "host" ? match.host_name : match.guest_name) ?? "相手";
  const next = surrenderBattle(match.state as unknown as BattleState, side === "host" ? "ally" : "enemy", name);
  await finish(supabase, match, next, side === "host" ? (match.guest_id ?? match.opponent_id) : match.host_id, "surrender");
  return {};
}

async function finish(supabase: Admin, match: Match, state: BattleState, winnerId: string | null, reason: "ko" | "surrender" | "timeout") {
  check(
    await supabase
      .from("Arena_Matches")
      .update({
        status: "finished",
        state: state as unknown as Json,
        turn: state.turn,
        winner_id: winnerId,
        end_reason: reason,
        host_ready: false,
        guest_ready: false,
        turn_deadline: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", match.id)
      .eq("status", "active"),
  );
  check(await supabase.from("Arena_Commands").delete().eq("match_id", match.id));
}

/**
 * 2 人のコマンドがそろっていれば（timeout なら足りなくても）ターンを進める。
 * 進めるのは「ターンがまだ turn のとき」だけ（2 人が同時に送っても 1 回だけ進む）
 */
async function resolveIfReady(supabase: Admin, matchId: string, turn: number, timeout: boolean) {
  const match = one(await supabase.from("Arena_Matches").select("*").eq("id", matchId).single());
  if (match.status !== "active" || match.turn !== turn || !match.state) return;
  if (!timeout && !(match.host_ready && match.guest_ready)) return;

  const cmds = rows(await supabase.from("Arena_Commands").select("side, turn, commands").eq("match_id", matchId).eq("turn", turn));
  const of = (side: Side) => (cmds.find((c) => c.side === side)?.commands ?? []) as unknown as Command[];
  const state = match.state as unknown as BattleState;

  // 時間切れ: 送っていない側を数える。続けて ARENA.maxTimeouts 回なら負け
  const hostTimeouts = !match.host_ready ? match.host_timeouts + 1 : 0;
  const guestTimeouts = !match.guest_ready ? match.guest_timeouts + 1 : 0;
  if (timeout && (hostTimeouts >= ARENA.maxTimeouts || guestTimeouts >= ARENA.maxTimeouts)) {
    const loser: Side = hostTimeouts >= ARENA.maxTimeouts ? "host" : "guest";
    const name = (loser === "host" ? match.host_name : match.guest_name) ?? "相手";
    const next = structuredClone(state);
    next.result = loser === "host" ? "lost" : "won";
    next.log.push([`${name} は時間切れが続いたため、負けになった。`]);
    (next.events ??= []).push([]);
    next.turn += 1;
    await finish(supabase, match, next, loser === "host" ? match.guest_id : match.host_id, "timeout");
    return;
  }

  let next: BattleState;
  try {
    next = runTurn(state, of("host"), Math.random, of("guest"));
  } catch {
    // 送られたあとに状態が変わってコマンドが使えなくなった（ありえないはず）ときは、全員「戦う」で進める
    next = runTurn(state, [], Math.random, []);
  }
  if (next.result) {
    const winner = next.result === "won" ? match.host_id : match.guest_id;
    await finish(supabase, match, next, winner, "ko");
    return;
  }
  const updated = rows(
    await supabase
      .from("Arena_Matches")
      .update({
        state: next as unknown as Json,
        turn: next.turn,
        host_ready: false,
        guest_ready: false,
        host_timeouts: timeout ? hostTimeouts : 0,
        guest_timeouts: timeout ? guestTimeouts : 0,
        turn_deadline: deadline(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", matchId)
      .eq("turn", turn)
      .eq("status", "active")
      .select("id"),
  );
  if (updated.length) check(await supabase.from("Arena_Commands").delete().eq("match_id", matchId).lte("turn", turn));
}

// ---------------------------------------------------------------- 登録パーティと対戦

export type ArenaListEntry = {
  ownerId: string;
  name: string;
  party: { slot: number; name: string; speciesName: string; rank: string | null; imagePath: string | null; size: number }[];
};

/** 一覧に公開されている対戦用パーティ（自分以外。バトルメンバーがいる人だけ）。新しく公開した順に ARENA_LIST_LIMIT 件 */
const ARENA_LIST_LIMIT = 50;

export async function arenaList(supabase: Admin, userId: string): Promise<{ entries: ArenaListEntry[] }> {
  const listed = rows(
    await supabase.from("Arena_Entries").select("owner_id").eq("listed", true).neq("owner_id", userId).order("updated_at", { ascending: false }).limit(ARENA_LIST_LIMIT),
  ).map((e) => e.owner_id);
  if (!listed.length) return { entries: [] };
  const [party, profiles] = await Promise.all([
    supabase
      .from("Arena_Party")
      .select("owner_id, slot, monster:Player_Monsters(nickname, species:Monster_Species(name, rank, image_path, size))")
      .in("owner_id", listed)
      .order("slot"),
    supabase.from("profiles").select("id, display_name").in("id", listed),
  ]);
  const members = rows(party);
  const names = new Map(rows(profiles).map((p) => [p.id, p.display_name]));
  const entries = listed
    .map((ownerId): ArenaListEntry => ({
      ownerId,
      name: names.get(ownerId) || "名無しのトレーナー",
      party: members
        .filter((m) => m.owner_id === ownerId && m.monster?.species)
        .map((m) => ({
          slot: m.slot,
          name: m.monster!.nickname ?? m.monster!.species!.name,
          speciesName: m.monster!.species!.name,
          rank: m.monster!.species!.rank,
          imagePath: m.monster!.species!.image_path,
          size: Math.max(1, m.monster!.species!.size ?? 1),
        })),
    }))
    .filter((e) => e.party.some((m) => m.slot <= 4));
  return { entries };
}

/** 登録パーティに挑戦する。相手は対戦に参加せず、相手のモンスターは AI が動かす。制限時間なし */
export async function arenaChallenge(supabase: Admin, userId: string, opponentId: string) {
  if (opponentId === userId) throw new Error("自分のパーティには挑戦できません");
  const entry = check(await supabase.from("Arena_Entries").select("listed").eq("owner_id", opponentId).maybeSingle());
  if (!entry?.listed) throw new Error("そのパーティは公開されていません");
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active"),
  );
  if (active.length) throw new Error("対戦中の試合があります");
  const mine = rows(await supabase.from("Arena_Party").select("slot").eq("owner_id", userId));
  if (!mine.some((r) => r.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーを登録してください");

  const state = await buildArenaBattle(supabase, userId, opponentId);
  const [hostName, opponentName] = await Promise.all([displayName(supabase, userId), displayName(supabase, opponentId)]);
  const res = one(
    await supabase
      .from("Arena_Matches")
      .insert({
        mode: "ghost",
        host_id: userId,
        host_name: hostName,
        guest_name: opponentName,
        opponent_id: opponentId,
        status: "active",
        state: state as unknown as Json,
        turn: state.turn,
      })
      .select("id")
      .single(),
  );
  return { matchId: res.id };
}
