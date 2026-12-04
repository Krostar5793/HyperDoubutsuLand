"use client";

import { useCallback, useEffect, useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { callGame, tryGame } from "@/lib/game/api";
import type { ArenaListEntry } from "@/lib/game/arena-server";
import { PARTY_SIZE_LIMIT } from "@/lib/game/size";
import { useSession } from "@/lib/session";
import type { ScreenLayout } from "@/lib/ui/types";
import { MonsterBoard, type BoardMonster } from "../monsters/MonsterBoard";
import { loadArenaBoard, setArenaSlotAction } from "./actions";
import { ArenaBattle, type ArenaMatch } from "./ArenaBattle";

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/**
 * 闘技場: 対戦用パーティの登録、リアルタイム対戦（対戦コード）、
 * 登録パーティと対戦（公開されたパーティに挑戦。相手は AI）
 */
export function ArenaLobby({
  initialBoard,
  battleLayout,
  initialListed,
}: {
  initialBoard: BoardMonster[];
  battleLayout: ScreenLayout;
  /** 自分の対戦用パーティを一覧に公開しているか */
  initialListed: boolean;
}) {
  const { supabase } = useSession();
  const [listed, setListed] = useState(initialListed);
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
  const challenge = (opponentId: string) =>
    run(async () => {
      const r = await callGame("arena_challenge", { opponentId });
      setMatch(await readMatch(r.matchId));
    });
  const toggleListed = (value: boolean) => {
    // すぐにチェックを切り替え、保存に失敗したら元に戻す
    setListed(value);
    run(async () => {
      const { error } = await supabase.rpc("set_arena_listed", { p_listed: value });
      if (error) {
        setListed(!value);
        throw new Error(error.message);
      }
    });
  };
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={listed} disabled={busy} onChange={(e) => toggleListed(e.target.checked)} />
          自分の対戦用パーティを一覧に公開して、ほかのプレイヤーが挑戦できるようにする
        </label>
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
              <li key={e.ownerId} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                <span className="w-40 truncate font-semibold">{e.name}</span>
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
                <button
                  onClick={() => challenge(e.ownerId)}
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

      <section className="space-y-2">
        <h2 className="text-lg font-bold">対戦用パーティ</h2>
        <p className="text-sm opacity-80">
          探索の編成とは別に登録します。バトルメンバー・スタンバイは、それぞれサイズの合計 {PARTY_SIZE_LIMIT} まで。
        </p>
        <MonsterBoard
          monsters={board}
          boxCapacity={0}
          arena={{ move: setArenaSlotAction }}
          onChanged={async () => setBoard(await loadArenaBoard())}
        />
      </section>
    </div>
  );
}
