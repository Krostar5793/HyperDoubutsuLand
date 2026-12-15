"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { callGame, tryGame } from "@/lib/game/api";
import type { ArenaListEntry } from "@/lib/game/arena-server";

/** 保存できるパーティの数（サーバーの ARENA_SAVED_LIMIT と同じ） */
const ARENA_SAVED_LIMIT = 10;
import { PARTY_SIZE_LIMIT } from "@/lib/game/size";
import { useSession } from "@/lib/session";
import type { ScreenLayout } from "@/lib/ui/types";
import { MonsterBoard, type BoardMonster } from "../monsters/MonsterBoard";
import { loadArenaBoard, loadSavedParties, setArenaLayoutAction, type SavedParty } from "./actions";
import { ArenaBattle, type ArenaMatch } from "./ArenaBattle";
import { ArenaShop, ArenaStatus } from "./ArenaExtras";

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/**
 * 闘技場: 対戦用パーティの登録、リアルタイム対戦（対戦コード）、
 * 登録パーティと対戦（公開されたパーティに挑戦。相手は AI）
 */
export function ArenaLobby({
  initialBoard,
  battleLayout,
  initialSaved,
}: {
  initialBoard: BoardMonster[];
  battleLayout: ScreenLayout;
  /** 保存したパーティ */
  initialSaved: SavedParty[];
}) {
  const { supabase, user } = useSession();
  const [saved, setSaved] = useState(initialSaved);
  const [newName, setNewName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [entries, setEntries] = useState<ArenaListEntry[] | null>(null);
  const [board, setBoard] = useState(initialBoard);
  const [match, setMatch] = useState<ArenaMatch | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readMatch = useCallback(
    async (id: string) => {
      const { data } = await supabase.from("Arena_Matches").select("*").eq("id", id).maybeSingle();
      return data;
    },
    [supabase],
  );

  // 入っている部屋（受付中・対戦中）があれば開く
  useEffect(() => {
    (async () => {
      const res = await tryGame("arena_current", {});
      if (res.result?.match) setMatch(await readMatch(res.result.match.id));
    })();
  }, [readMatch]);

  // 受付中: 相手が参加したら対戦を始める
  useEffect(() => {
    if (match?.status !== "waiting") return;
    const t = setInterval(async () => {
      const m = await readMatch(match.id);
      if (m && m.status !== "waiting") setMatch(m.status === "cancelled" ? null : m);
    }, 2000);
    return () => clearInterval(t);
  }, [match, readMatch]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      const r = await callGame("arena_create", {});
      setMatch(await readMatch(r.matchId));
    });
  const join = () =>
    run(async () => {
      const r = await callGame("arena_join", { code });
      setMatch(await readMatch(r.matchId));
      setCode("");
    });
  const loadList = () =>
    run(async () => {
      setEntries((await callGame("arena_list", {})).entries);
    });
  const challenge = (partyId: number) =>
    run(async () => {
      const r = await callGame("arena_challenge", { partyId });
      setMatch(await readMatch(r.matchId));
    });

  // ---- 保存したパーティ
  const reloadSaved = async () => setSaved(await loadSavedParties(supabase, user.id));
  const savedRun = (fn: () => Promise<string | void>) =>
    run(async () => {
      setNotice(null);
      const msg = await fn();
      await reloadSaved();
      if (msg) setNotice(msg);
    });
  const saveNew = () =>
    savedRun(async () => {
      await callGame("arena_save_party", { partyId: null, name: newName });
      setNewName("");
      return `「${newName.trim()}」として保存しました`;
    });
  const overwrite = (p: SavedParty) =>
    savedRun(async () => {
      if (!confirm(`「${p.name}」を今の対戦用パーティで上書きしますか？${p.listed ? "\n公開中なので、公開している内容も今の状態になります。" : ""}`)) return;
      await callGame("arena_save_party", { partyId: p.id, name: "" });
      return `「${p.name}」を上書きしました`;
    });
  const loadParty = (p: SavedParty) =>
    savedRun(async () => {
      const { data: skipped, error } = await supabase.rpc("load_arena_party", { p_id: p.id });
      if (error) throw new Error(error.message);
      setBoard(await loadArenaBoard());
      return `「${p.name}」を呼び出しました${skipped ? `（いなくなった・保管庫や預り所にいるモンスター ${skipped} 体は外しました）` : ""}`;
    });
  const rename = (p: SavedParty) =>
    savedRun(async () => {
      const name = prompt("新しい名前", p.name);
      if (!name?.trim() || name.trim() === p.name) return;
      const { error } = await supabase.rpc("rename_arena_party", { p_id: p.id, p_name: name });
      if (error) throw new Error(error.message);
    });
  const remove = (p: SavedParty) =>
    savedRun(async () => {
      if (!confirm(`「${p.name}」を削除しますか？${p.listed ? "\n公開も終わります。" : ""}`)) return;
      const { error } = await supabase.rpc("delete_arena_party", { p_id: p.id });
      if (error) throw new Error(error.message);
      return `「${p.name}」を削除しました`;
    });
  const publish = (p: SavedParty, listed: boolean) =>
    savedRun(async () => {
      await callGame("arena_publish", { partyId: p.id, listed });
      return listed ? `「${p.name}」を公開しました（今の状態で固定されます）` : `「${p.name}」の公開をやめました`;
    });
  const byId = new Map(board.map((m) => [m.id, m]));
  const cancel = () =>
    run(async () => {
      if (!match) return;
      await callGame("arena_cancel", { matchId: match.id });
      setMatch(null);
    });

  if (match && (match.status === "active" || match.status === "finished")) {
    return <ArenaBattle key={match.id} initial={match} layout={battleLayout} onClose={() => setMatch(null)} />;
  }

  const hasBattleMember = board.some((m) => m.slot !== null && m.slot <= 4);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">闘技場</h1>
      <p className="text-sm opacity-80">
        ほかのプレイヤーと対戦します。レベルはすべて 50 として戦います（LP・合成のボーナス・サイズ・パッシブ特技はそのまま）。
        アイテムは使えず、「逃げる」の代わりに「降参」（その場で負け）があります。
      </p>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <ArenaStatus />

      <section className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
        <h2 className="text-lg font-bold">リアルタイム対戦（対戦コード）</h2>
        {match?.status === "waiting" ? (
          <div className="space-y-2">
            <p>
              対戦コード <span className="rounded bg-emerald-100 px-2 py-1 font-mono text-2xl font-bold tracking-widest text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100">{match.code}</span>
            </p>
            <p className="text-sm opacity-80">このコードを相手に伝えてください。相手が参加すると対戦が始まります…</p>
            <button onClick={cancel} disabled={busy} className="rounded-md border border-black/20 px-3 py-1 text-sm dark:border-white/20">
              部屋を閉じる
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1">
              <p className="text-sm opacity-80">部屋を作って、相手にコードを伝える</p>
              <button
                onClick={create}
                disabled={busy || !hasBattleMember}
                className="rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                部屋を作る
              </button>
            </div>
            <div className="space-y-1">
              <p className="text-sm opacity-80">相手から聞いたコードで参加する</p>
              <div className="flex gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="対戦コード"
                  maxLength={6}
                  className={`${box} w-36 font-mono tracking-widest`}
                />
                <button
                  onClick={join}
                  disabled={busy || !hasBattleMember || code.trim().length < 6}
                  className="rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  参加する
                </button>
              </div>
            </div>
          </div>
        )}
        {!hasBattleMember && <p className="text-sm text-amber-700 dark:text-amber-300">まず下で対戦用パーティのバトルメンバーを登録してください。</p>}
        <p className="text-xs opacity-60">1 ターン 60 秒。時間切れのモンスターは「戦う」で動きます。3 回続けて時間切れになると負けです。</p>
      </section>

      <section className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
        <h2 className="text-lg font-bold">登録パーティと対戦</h2>
        <p className="text-sm opacity-80">
          ほかのプレイヤーが公開した対戦用パーティと戦います。相手のモンスターは AI が動かします（制限時間なし）。
        </p>
        <p className="text-xs opacity-70">自分のパーティを公開するには、下の「保存したパーティ」で「公開する」を押してください。</p>
        <div className="flex items-center gap-2">
          <button
            onClick={loadList}
            disabled={busy}
            className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm text-emerald-700 disabled:opacity-50 dark:text-emerald-400"
          >
            {entries ? "一覧を更新" : "一覧を見る"}
          </button>
          {entries && <span className="text-xs opacity-60">{entries.length} 件</span>}
        </div>
        {entries && entries.length === 0 && <p className="text-sm opacity-60">公開されているパーティはまだありません。</p>}
        {entries && entries.length > 0 && (
          <ul className="space-y-2">
            {entries.map((e) => (
              <li key={e.partyId} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                <span className="w-44 truncate">
                  <span className="block truncate font-semibold">{e.partyName}</span>
                  <span className="block truncate text-xs opacity-70">{e.name}</span>
                </span>
                <span className="flex flex-1 flex-wrap items-center gap-2">
                  {e.party.map((m) => (
                    <span
                      key={m.slot}
                      title={`${m.name}（${m.speciesName}${m.rank ? `・ランク ${m.rank}` : ""}${m.size > 1 ? `・サイズ ${m.size}` : ""}）${m.slot <= 4 ? "" : "・スタンバイ"}`}
                      className={`flex items-center gap-1 rounded px-1 text-xs ${m.slot <= 4 ? "" : "opacity-60"}`}
                    >
                      <MonsterImage imagePath={m.imagePath} name={m.speciesName} size={28} />
                      {m.name}
                    </span>
                  ))}
                </span>
                <Link
                  href={`/arena/party?id=${e.partyId}`}
                  className="rounded-md border border-black/20 px-3 py-1.5 text-sm hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
                >
                  詳細
                </Link>
                <button
                  onClick={() => challenge(e.partyId)}
                  disabled={busy || !hasBattleMember}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  挑戦する
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
        <h2 className="text-lg font-bold">保存したパーティ</h2>
        <p className="text-sm opacity-80">
          下の対戦用パーティを、名前を付けて {ARENA_SAVED_LIMIT} 件まで保存できます。「呼び出す」で対戦用パーティをその並びに戻します。
          「公開する」と、そのときのモンスター（ステータス・特技など）のまま固定して一覧に出し、ほかのプレイヤーが挑戦できます。あとで育てても公開した内容は変わりません。
        </p>
        {notice && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={30} placeholder="パーティの名前" className={`${box} w-56`} />
          <button
            onClick={saveNew}
            disabled={busy || !hasBattleMember || !newName.trim() || saved.length >= ARENA_SAVED_LIMIT}
            className="rounded-md bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            今のパーティを新しく保存
          </button>
          <span className="text-xs opacity-60">
            {saved.length} / {ARENA_SAVED_LIMIT} 件
          </span>
        </div>
        {saved.length === 0 ? (
          <p className="text-sm opacity-60">まだ保存したパーティがありません。</p>
        ) : (
          <ul className="space-y-2">
            {saved.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                <span className="w-44">
                  <span className="block truncate font-semibold">{p.name}</span>
                  {p.listed ? (
                    <span className="block text-xs text-emerald-700 dark:text-emerald-400">
                      公開中{p.listedAt ? `（${new Date(p.listedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} の状態）` : ""}
                    </span>
                  ) : (
                    <span className="block text-xs opacity-60">非公開</span>
                  )}
                </span>
                <span className="flex flex-1 flex-wrap items-center gap-2">
                  {[...p.slots].sort((a, b) => a.slot - b.slot).map((s) => {
                    const m = byId.get(s.monster_id);
                    return (
                      <span key={s.slot} className={`flex items-center gap-1 rounded px-1 text-xs ${s.slot <= 4 ? "" : "opacity-60"}`} title={s.slot <= 4 ? "バトル" : "スタンバイ"}>
                        {m ? <MonsterImage imagePath={m.imagePath} name={m.speciesName} size={28} /> : null}
                        {m ? m.name : <span className="line-through opacity-60">いなくなったモンスター</span>}
                      </span>
                    );
                  })}
                </span>
                <span className="flex flex-wrap gap-1 text-xs">
                  <button onClick={() => loadParty(p)} disabled={busy} className="rounded border border-emerald-600 px-2 py-1 text-emerald-700 disabled:opacity-50 dark:text-emerald-400">
                    呼び出す
                  </button>
                  <button onClick={() => overwrite(p)} disabled={busy || !hasBattleMember} className="rounded border border-black/20 px-2 py-1 disabled:opacity-50 dark:border-white/20">
                    上書き保存
                  </button>
                  <button
                    onClick={() => publish(p, !p.listed)}
                    disabled={busy}
                    className={`rounded px-2 py-1 font-semibold disabled:opacity-50 ${p.listed ? "border border-black/20 dark:border-white/20" : "bg-emerald-600 text-white"}`}
                  >
                    {p.listed ? "公開をやめる" : "公開する"}
                  </button>
                  {p.listed && (
                    <button onClick={() => publish(p, true)} disabled={busy} className="rounded border border-black/20 px-2 py-1 disabled:opacity-50 dark:border-white/20" title="今のモンスターの状態で公開し直す">
                      今の状態で公開し直す
                    </button>
                  )}
                  <button onClick={() => rename(p)} disabled={busy} className="rounded border border-black/20 px-2 py-1 disabled:opacity-50 dark:border-white/20">
                    名前を変える
                  </button>
                  <button onClick={() => remove(p)} disabled={busy} className="px-1 text-red-600 underline disabled:opacity-50">
                    削除
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ArenaShop />

      <section className="space-y-2">
        <h2 className="text-lg font-bold">対戦用パーティ</h2>
        <p className="text-sm opacity-80">
          探索の編成とは別に登録します。バトルメンバー・スタンバイは、それぞれサイズの合計 {PARTY_SIZE_LIMIT} まで。
        </p>
        <MonsterBoard
          monsters={board}
          boxCapacity={0}
          arena={{ setLayout: setArenaLayoutAction }}
          onChanged={async () => setBoard(await loadArenaBoard())}
        />
      </section>
    </div>
  );
}
