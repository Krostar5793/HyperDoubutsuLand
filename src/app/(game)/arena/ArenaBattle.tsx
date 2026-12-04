"use client";

import { useMemo, useState } from "react";
import { mirrorBattle, type BattleState } from "@/lib/game/battle";
import { callGame, tryGame } from "@/lib/game/api";
import { useSession } from "@/lib/session";
import type { Database } from "@/lib/supabase/database.types";
import type { ScreenLayout } from "@/lib/ui/types";
import { BattleView, type BattleTransport, type BattleTurnResult } from "../explore/run/BattleView";

export type ArenaMatch = Database["public"]["Tables"]["Arena_Matches"]["Row"];

const REASONS: Record<string, string> = { ko: "相手のモンスターがすべて倒れた", surrender: "降参", timeout: "時間切れが続いた" };

/**
 * 闘技場のリアルタイム対戦の戦闘画面。戦闘の状態はホストを味方として持っているので、ゲストは左右を入れ替えて見る。
 * 相手の行動・降参・時間切れは、ときどき対戦の行を読み直して受け取る
 */
export function ArenaBattle({ initial, layout, onClose }: { initial: ArenaMatch; layout: ScreenLayout; onClose: () => void }) {
  const { supabase, user } = useSession();
  const [match, setMatch] = useState(initial);
  const [finished, setFinished] = useState(initial.status === "finished");
  const isHost = initial.host_id === user.id;
  const view = (state: unknown) => (isHost ? (state as BattleState) : mirrorBattle(state as BattleState));
  const opponent = (isHost ? match.guest_name : match.host_name) ?? "相手";
  // 登録パーティとの対戦（相手は AI。送ったらすぐ結果が出る。制限時間なし）
  const ghost = initial.mode === "ghost";

  const transport = useMemo<BattleTransport>(() => {
    const read = async (): Promise<ArenaMatch | null> => {
      const { data } = await supabase.from("Arena_Matches").select("*").eq("id", initial.id).maybeSingle();
      return data;
    };
    const toResult = (m: ArenaMatch): BattleTurnResult => ({ state: view(m.state), finished: m.status === "finished", details: {} });
    return {
      submit: async (cmds, state) => {
        const res = await tryGame("arena_command", { matchId: initial.id, turn: state.turn, commands: cmds });
        if (res.error) return { error: res.error };
        if (!ghost) return { waiting: true };
        const m = await read();
        if (!m) return { error: "対戦が見つかりません" };
        setMatch(m);
        return { result: toResult(m) };
      },
      flee: async () => {
        const res = await tryGame("arena_surrender", { matchId: initial.id });
        if (res.error) return { error: res.error };
        const m = await read();
        if (!m) return { error: "対戦が見つかりません" };
        setMatch(m);
        return { result: toResult(m) };
      },
      poll: ghost ? undefined : async () => {
        let m = await read();
        if (!m) return null;
        // 締め切りを過ぎていたら、サーバーに時間切れの処理を頼む（どちらの画面からでもよい）
        if (m.status === "active" && m.turn_deadline && new Date(m.turn_deadline).getTime() + 1000 < Date.now()) {
          await callGame("arena_tick", { matchId: m.id }).catch(() => undefined);
          m = (await read()) ?? m;
        }
        setMatch(m);
        return toResult(m);
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.id, isHost, ghost]);

  const won = match.winner_id === user.id;
  const resultPanel = finished ? (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <p className="text-3xl font-bold">{won ? "勝利！" : "敗北…"}</p>
      <p className="text-sm opacity-80">
        {ghost ? `${opponent} の登録パーティとの対戦` : `${opponent} との対戦`}
        {match.end_reason && `（${match.end_reason === "ko" ? (won ? "相手のモンスターがすべて倒れた" : "こちらのモンスターがすべて倒れた") : `${won ? "相手の" : ""}${REASONS[match.end_reason]}`}）`}
      </p>
      <button onClick={onClose} className="rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white">
        闘技場に戻る
      </button>
    </div>
  ) : null;

  return (
    <BattleView
      battleId={initial.id}
      initial={view(initial.state)}
      items={[]}
      layout={layout}
      title={ghost ? `闘技場 — ${opponent} の登録パーティと対戦` : `闘技場 — ${opponent} と対戦`}
      result={resultPanel}
      transport={transport}
      allowItems={false}
      fleeLabel="降参"
      fleeConfirm={"降参しますか？\nその場で対戦が終わり、負けになります。"}
      deadline={match.status === "active" ? match.turn_deadline : null}
      resultText={(r) => (r === "won" ? "勝利！" : "敗北…")}
      onFinished={() => setFinished(true)}
    />
  );
}
