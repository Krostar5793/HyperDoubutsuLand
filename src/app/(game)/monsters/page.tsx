"use client";

import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad } from "@/lib/session";
import { loadBoardAction } from "./actions";
import { DishPicker } from "./DishPicker";
import { MonsterBoard } from "./MonsterBoard";

function MonstersPageContent() {
  const state = useLoad(() => loadBoardAction());
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">モンスター</h1>
      <DishPicker />
      <Loaded state={state}>{(d) => <MonsterBoard monsters={d.monsters} boxCapacity={d.boxCapacity} />}</Loaded>
    </div>
  );
}

export default function MonstersPage() {
  return (
    <GameScreen screen="monsters">
      <MonstersPageContent />
    </GameScreen>
  );
}
