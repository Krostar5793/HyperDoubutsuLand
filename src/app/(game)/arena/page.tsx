"use client";

import { TriggerScene } from "@/components/scene/TriggerScene";
import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { loadScreenLayoutCached } from "@/lib/ui/load";
import { loadArenaBoard, loadSavedParties } from "./actions";
import { ArenaLobby } from "./ArenaLobby";

function ArenaContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [board, battleLayout, saved] = await Promise.all([
      loadArenaBoard(),
      loadScreenLayoutCached(supabase, "battle"),
      loadSavedParties(supabase, user.id),
    ]);
    return { board, battleLayout, saved };
  });
  return (
    <Loaded state={state}>
      {(d) => <ArenaLobby initialBoard={d.board} battleLayout={d.battleLayout} initialSaved={d.saved} />}
    </Loaded>
  );
}

export default function ArenaPage() {
  return (
    <GameScreen screen="arena">
      <ArenaContent />
      <TriggerScene trigger="arena.open" />
    </GameScreen>
  );
}
