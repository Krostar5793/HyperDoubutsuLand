"use client";

import { TriggerScene } from "@/components/scene/TriggerScene";
import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { loadScreenLayoutCached } from "@/lib/ui/load";
import { loadArenaBoard } from "./actions";
import { ArenaLobby } from "./ArenaLobby";

function ArenaContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [board, battleLayout, { data: entry }] = await Promise.all([
      loadArenaBoard(),
      loadScreenLayoutCached(supabase, "battle"),
      supabase.from("Arena_Entries").select("listed").eq("owner_id", user.id).maybeSingle(),
    ]);
    return { board, battleLayout, listed: entry?.listed ?? false };
  });
  return (
    <Loaded state={state}>
      {(d) => <ArenaLobby initialBoard={d.board} battleLayout={d.battleLayout} initialListed={d.listed} />}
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
