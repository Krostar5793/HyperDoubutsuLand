"use client";

import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad } from "@/lib/session";
import { loadScreenLayoutCached } from "@/lib/ui/load";
import { loadArenaBoard } from "./actions";
import { ArenaLobby } from "./ArenaLobby";

function ArenaContent() {
  const state = useLoad(async (supabase) => {
    const [board, battleLayout] = await Promise.all([loadArenaBoard(), loadScreenLayoutCached(supabase, "battle")]);
    return { board, battleLayout };
  });
  return <Loaded state={state}>{(d) => <ArenaLobby initialBoard={d.board} battleLayout={d.battleLayout} />}</Loaded>;
}

export default function ArenaPage() {
  return (
    <GameScreen screen="arena">
      <ArenaContent />
    </GameScreen>
  );
}
