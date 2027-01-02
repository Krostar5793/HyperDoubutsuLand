import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { normalizeCommands, runTurn, surrenderBattle, type BattleState, type Command } from "./battle";
import { buildArenaBattle, buildArenaGhostBattle, buildArenaSnapshot, refreshArenaSnapshot, type ArenaSnapshotFighter } from "./battle-server";
import type { FighterInput } from "./battle";
import { check, one, rows } from "./db";
import { scaleEquipmentEffect, type PassiveRow } from "./passives";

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
  // レートと勝利報酬（1 つの対戦につき 1 回だけ。2 人が同時に終わらせても二重にならない）
  check(await supabase.rpc("arena_settle", { p_match_id: match.id }));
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

// ---------------------------------------------------------------- 保存したパーティと、公開したパーティとの対戦

/** 1 人が保存できるパーティの数 */
export const ARENA_SAVED_LIMIT = 10;

/** 公開したときに身に着けていた装備（effects は強化値をかけたあとの効果） */
export type PreviewEquipment = { name: string; plus: number; imagePath: string | null; effects: PassiveRow[] };

type PreviewMember = {
  slot: number;
  name: string;
  speciesName: string;
  rank: string | null;
  imagePath: string | null;
  size: number;
  /** 公開したときの装備（なければ null。装備を記録するようになる前に公開したものは undefined） */
  equipment?: PreviewEquipment | null;
};

export type ArenaListEntry = {
  partyId: number;
  ownerId: string;
  /** 持ち主の名前 */
  name: string;
  partyName: string;
  listedAt: string | null;
  party: PreviewMember[];
};

/** 一覧に出す見た目（公開したときの名前・種族・画像など） */
async function previewOf(supabase: Admin, ownerId: string, slots: { slot: number; monster_id: string }[]): Promise<PreviewMember[]> {
  const ids = slots.map((s) => s.monster_id);
  if (!ids.length) return [];
  const [monsters, equipped] = await Promise.all([
    supabase
      .from("Player_Monsters")
      .select("id, nickname, species:Monster_Species(name, rank, image_path, size)")
      .eq("owner_id", ownerId)
      .in("id", ids)
      .then(rows),
    supabase
      .from("Player_Equipments")
      .select("monster_id, plus, equipment:Equipments(name, image_path, growth_per_level, effects:Equipment_Effects(*))")
      .eq("owner_id", ownerId)
      .in("monster_id", ids)
      .then(rows),
  ]);
  const equipmentOf = (monsterId: string): PreviewEquipment | null => {
    const e = equipped.find((x) => x.monster_id === monsterId);
    if (!e?.equipment) return null;
    const growth = Number(e.equipment.growth_per_level);
    return {
      name: e.equipment.name,
      plus: e.plus,
      imagePath: e.equipment.image_path,
      effects: [...(e.equipment.effects ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((x) => scaleEquipmentEffect({ ...(x as unknown as PassiveRow), skill_id: 0 }, e.plus, growth)),
    };
  };
  return slots
    .map((s) => ({ s, m: monsters.find((m) => m.id === s.monster_id) }))
    .filter((x) => x.m?.species)
    .sort((a, b) => a.s.slot - b.s.slot)
    .map(({ s, m }) => ({
      slot: s.slot,
      name: m!.nickname ?? m!.species!.name,
      speciesName: m!.species!.name,
      rank: m!.species!.rank,
      imagePath: m!.species!.image_path,
      size: Math.max(1, m!.species!.size ?? 1),
      equipment: equipmentOf(m!.id),
    }));
}

/** 公開する（今の状態を固定する）ための値 */
async function publishValues(supabase: Admin, ownerId: string, slots: { slot: number; monster_id: string }[]) {
  const snapshot = await buildArenaSnapshot(supabase, ownerId, slots);
  return {
    listed: true,
    snapshot: snapshot as unknown as Json,
    preview: (await previewOf(supabase, ownerId, slots)) as unknown as Json,
    listed_at: new Date().toISOString(),
  };
}

/**
 * 今の対戦用パーティを保存する。partyId があれば上書き（公開中なら、公開している内容も今の状態にする）、なければ新しく保存
 */
export async function arenaSaveParty(supabase: Admin, userId: string, partyId: number | null, name: string) {
  const trimmed = name.trim().slice(0, 30);
  const slots = rows(await supabase.from("Arena_Party").select("slot, monster_id").eq("owner_id", userId).order("slot"));
  if (!slots.some((s) => s.slot <= 4)) throw new Error("バトルメンバーを登録してから保存してください");
  const now = new Date().toISOString();
  if (partyId === null) {
    if (!trimmed) throw new Error("名前を入れてください");
    const count = rows(await supabase.from("Arena_Saved_Parties").select("id").eq("owner_id", userId)).length;
    if (count >= ARENA_SAVED_LIMIT) throw new Error(`保存できるのは ${ARENA_SAVED_LIMIT} 件までです（いらないものを削除してください）`);
    const r = one(await supabase.from("Arena_Saved_Parties").insert({ owner_id: userId, name: trimmed, slots: slots as never }).select("id").single());
    return { partyId: r.id };
  }
  const saved = check(await supabase.from("Arena_Saved_Parties").select("id, listed").eq("id", partyId).eq("owner_id", userId).maybeSingle());
  if (!saved) throw new Error("保存したパーティが見つかりません");
  check(
    await supabase
      .from("Arena_Saved_Parties")
      .update({
        ...(trimmed ? { name: trimmed } : {}),
        slots: slots as never,
        updated_at: now,
        ...(saved.listed ? await publishValues(supabase, userId, slots) : {}),
      })
      .eq("id", partyId),
  );
  return { partyId };
}

/** 保存したパーティを公開する（このときの状態を固定する）/ 公開をやめる */
export async function arenaPublish(supabase: Admin, userId: string, partyId: number, listed: boolean) {
  const saved = check(await supabase.from("Arena_Saved_Parties").select("id, slots").eq("id", partyId).eq("owner_id", userId).maybeSingle());
  if (!saved) throw new Error("保存したパーティが見つかりません");
  const values = listed
    ? await publishValues(supabase, userId, saved.slots as { slot: number; monster_id: string }[])
    : { listed: false, snapshot: null, preview: null, listed_at: null };
  check(await supabase.from("Arena_Saved_Parties").update(values).eq("id", partyId));
  return {};
}

/** 公開されているパーティ（自分以外）。新しく公開した順に ARENA_LIST_LIMIT 件 */
const ARENA_LIST_LIMIT = 50;

export async function arenaList(supabase: Admin, userId: string): Promise<{ entries: ArenaListEntry[] }> {
  const listed = rows(
    await supabase
      .from("Arena_Saved_Parties")
      .select("id, owner_id, name, preview, listed_at")
      .eq("listed", true)
      .neq("owner_id", userId)
      .order("listed_at", { ascending: false })
      .limit(ARENA_LIST_LIMIT),
  );
  if (!listed.length) return { entries: [] };
  const profiles = rows(await supabase.from("profiles").select("id, display_name").in("id", [...new Set(listed.map((l) => l.owner_id))]));
  const names = new Map(profiles.map((p) => [p.id, p.display_name]));
  return {
    entries: listed.map((l) => ({
      partyId: l.id,
      ownerId: l.owner_id,
      name: names.get(l.owner_id) || "名無しのトレーナー",
      partyName: l.name,
      listedAt: l.listed_at,
      // 一覧では装備は使わない（詳細で見せる）
      party: ((l.preview ?? []) as unknown as PreviewMember[]).map(({ equipment: _equipment, ...m }) => m),
    })),
  };
}

/** 公開されたパーティのモンスター 1 体の詳細（公開したときの状態。闘技場のレベル・装備やパッシブ特技の効果を含む） */
export type ArenaPartyMember = PreviewMember & {
  level: number;
  stats: FighterInput["stats"];
  skillIds: number[];
  passiveSkillIds: number[];
  skillMods: NonNullable<FighterInput["skillMods"]>;
  tactic: FighterInput["tactic"] | null;
  elementResist: FighterInput["elementResist"];
  statusResist: FighterInput["statusResist"];
  typeResist: NonNullable<FighterInput["typeResist"]>;
  /** パッシブ特技・装備の効果（戦闘で使う形。「その他の効果」に出す） */
  multiAction: FighterInput["multiAction"] | null;
  evasion: number;
  actionSpeed: number;
  damageTaken: number;
  damageTakenBy: NonNullable<FighterInput["damageTakenBy"]>;
  endure: number | null;
  statusTriggers: NonNullable<FighterInput["statusTriggers"]>;
  counters: NonNullable<FighterInput["counters"]>;
};

/** 公開されているパーティの詳細（ほかのプレイヤーのものも見られる。公開したときの状態） */
export async function arenaPartyDetail(supabase: Admin, partyId: number) {
  const party = check(
    await supabase.from("Arena_Saved_Parties").select("id, owner_id, name, listed, snapshot, preview, listed_at").eq("id", partyId).maybeSingle(),
  );
  if (!party?.listed || !party.snapshot) throw new Error("そのパーティは公開されていません");
  // パッシブ特技・装備の効果は今の定義で（対戦と同じ）
  const raw = party.snapshot as unknown as ArenaSnapshotFighter[];
  const snapshot = await refreshArenaSnapshot(supabase, raw);
  const preview = (party.preview ?? []) as unknown as PreviewMember[];
  // 装備の効果も今の定義で（名前・強化値は公開したときのもの）
  const eqIds = [...new Set(raw.flatMap((f) => (f.build?.equipment ?? []).map((e) => e.equipmentId)))];
  const eqDefs = eqIds.length
    ? rows(await supabase.from("Equipments").select("id, name, image_path, growth_per_level, effects:Equipment_Effects(*)").in("id", eqIds))
    : [];
  const currentEquipment = (slot: number): PreviewEquipment | null | undefined => {
    const build = raw.find((f) => f.slot === slot)?.build;
    if (!build) return undefined;
    const held = build.equipment[0];
    const def = held && eqDefs.find((d) => d.id === held.equipmentId);
    if (!held || !def) return null;
    return {
      name: def.name,
      plus: held.plus,
      imagePath: def.image_path,
      effects: [...(def.effects ?? [])]
        .sort((x, y) => x.sort_order - y.sort_order)
        .map((x) => scaleEquipmentEffect({ ...(x as unknown as PassiveRow), skill_id: 0 }, held.plus, Number(def.growth_per_level))),
    };
  };
  const members: ArenaPartyMember[] = snapshot
    .map((f) => {
      const p = preview.find((x) => x.slot === f.slot);
      return {
        slot: f.slot,
        name: p?.name ?? f.name,
        speciesName: p?.speciesName ?? f.name,
        rank: p?.rank ?? f.rank,
        imagePath: p?.imagePath ?? f.imagePath ?? null,
        size: p?.size ?? f.size ?? 1,
        equipment: currentEquipment(f.slot) ?? (p ? p.equipment : undefined),
        level: f.level,
        stats: f.stats,
        skillIds: f.skillIds ?? [],
        passiveSkillIds: f.passiveSkillIds ?? [],
        skillMods: f.skillMods ?? [],
        tactic: f.tactic ?? null,
        elementResist: f.elementResist ?? {},
        statusResist: f.statusResist ?? {},
        typeResist: f.typeResist ?? {},
        multiAction: f.multiAction ?? null,
        evasion: f.evasion ?? 0,
        actionSpeed: f.actionSpeed ?? 0,
        damageTaken: f.damageTaken ?? 1,
        damageTakenBy: f.damageTakenBy ?? [],
        endure: f.endure ?? null,
        statusTriggers: f.statusTriggers ?? [],
        counters: f.counters ?? [],
      };
    })
    .sort((a, b) => a.slot - b.slot);
  return { partyName: party.name, ownerName: await displayName(supabase, party.owner_id), listedAt: party.listed_at, members };
}

/** 公開されたパーティに挑戦する。相手は公開したときの状態で、AI が動かす。制限時間なし */
export async function arenaChallenge(supabase: Admin, userId: string, partyId: number) {
  const party = check(
    await supabase.from("Arena_Saved_Parties").select("id, owner_id, name, listed, snapshot").eq("id", partyId).maybeSingle(),
  );
  if (!party?.listed || !party.snapshot) throw new Error("そのパーティは公開されていません");
  if (party.owner_id === userId) throw new Error("自分のパーティには挑戦できません");
  const active = rows(
    await supabase.from("Arena_Matches").select("id").or(`host_id.eq.${userId},guest_id.eq.${userId}`).eq("status", "active"),
  );
  if (active.length) throw new Error("対戦中の試合があります");
  const mine = rows(await supabase.from("Arena_Party").select("slot").eq("owner_id", userId));
  if (!mine.some((r) => r.slot <= 4)) throw new Error("対戦用パーティのバトルメンバーを登録してください");

  const state = await buildArenaGhostBattle(supabase, userId, party.snapshot as unknown as ArenaSnapshotFighter[]);
  const [hostName, opponentName] = await Promise.all([displayName(supabase, userId), displayName(supabase, party.owner_id)]);
  const res = one(
    await supabase
      .from("Arena_Matches")
      .insert({
        mode: "ghost",
        host_id: userId,
        host_name: hostName,
        guest_name: `${opponentName}「${party.name}」`,
        opponent_id: party.owner_id,
        opponent_party_id: party.id,
        status: "active",
        state: state as unknown as Json,
        turn: state.turn,
      })
      .select("id")
      .single(),
  );
  return { matchId: res.id };
}
