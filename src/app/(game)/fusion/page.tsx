"use client";

import { TriggerScene } from "@/components/scene/TriggerScene";
import { GameScreen } from "@/components/stage/GameScreen";
import { FUSION } from "@/lib/game/fusion";
import { useState } from "react";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { loadPassiveNames } from "@/lib/game/equipment";
import { confirmPartyParents, FusionLab, type LabMonster } from "./FusionLab";
import { FusionSearch } from "./FusionSearch";

type Mode = "normal" | "search";
const MODES: Record<Mode, { label: string; help: string }> = {
  normal: { label: "通常の合成", help: "親を 2 体選んで、生まれるモンスターから選ぶ" },
  search: { label: "検索合成", help: "生み出したいモンスターを探して、できる親の組み合わせから選ぶ" },
};

function FusionContent() {
  const { user } = useSession();
  const [mode, setMode] = useState<Mode | null>(null);
  const [picked, setPicked] = useState<{ parents: [string, string]; child: number } | null>(null);
  const state = useLoad(async (supabase) => {
    const [{ data: monsters, error }, { data: elements }, passiveNames] = await Promise.all([
      supabase
        .from("Player_Monsters")
        .select("id, nickname, level, party_slot, in_storage, in_daycare, locked, species:Monster_Species(id, name, rank, image_path, element_id)")
        .eq("owner_id", user.id)
        .order("level", { ascending: false }),
      supabase.from("Elements").select("id, name"),
      loadPassiveNames(supabase),
    ]);
    if (error) throw new Error(error.message);
    const elementName = new Map((elements ?? []).map((e) => [e.id, e.name]));
    const list: LabMonster[] = (monsters ?? []).map((m) => ({
      id: m.id,
      name: m.nickname ?? m.species?.name ?? "？",
      speciesName: m.species?.name ?? "？",
      speciesId: m.species?.id ?? 0,
      rank: m.species?.rank ?? null,
      element: m.species?.element_id ? (elementName.get(m.species.element_id) ?? null) : null,
      imagePath: m.species?.image_path ?? null,
      level: m.level,
      locked: m.locked,
      place: m.in_daycare ? "預り所" : m.in_storage ? "保管庫" : m.party_slot === null ? "控え" : m.party_slot <= 4 ? "バトル" : "スタンバイ",
    }));
    return { list, elementNames: Object.fromEntries(elementName), passiveNames };
  });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">合成</h1>
      <p className="text-sm opacity-80">
        Lv{FUSION.minParentLevel} 以上のモンスター 2 体を合成して、新しいモンスターを生み出します。合成した 2 体はいなくなり、子は Lv1 から育て直しです。
      </p>
      <Loaded state={state}>
        {(d) =>
          !mode ? (
            // 合成を開いたら、まず通常の合成か検索合成かを選ぶ
            <div className="grid max-w-2xl grid-cols-2 gap-3">
              {(Object.keys(MODES) as Mode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className="rounded-xl border-2 border-emerald-600 bg-white p-4 text-left hover:bg-emerald-50 dark:bg-neutral-900 dark:hover:bg-emerald-950"
                >
                  <span className="block text-lg font-bold text-emerald-700 dark:text-emerald-400">{MODES[m].label}</span>
                  <span className="block text-sm opacity-80">{MODES[m].help}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex gap-1">
                {(Object.keys(MODES) as Mode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      setMode(m);
                      setPicked(null);
                    }}
                    className={`rounded-md px-3 py-1.5 text-sm font-semibold ${mode === m ? "bg-emerald-600 text-white" : "bg-black/5 dark:bg-white/10"}`}
                  >
                    {MODES[m].label}
                  </button>
                ))}
              </div>
              {mode === "normal" ? (
                <FusionLab
                  key={picked ? `${picked.parents.join("-")}-${picked.child}` : "free"}
                  monsters={d.list}
                  elementNames={d.elementNames}
                  passiveNames={d.passiveNames}
                  initial={picked}
                />
              ) : (
                <FusionSearch
                  monsters={d.list}
                  elementNames={d.elementNames}
                  onPick={(parents, child) => {
                    if (!confirmPartyParents(d.list, parents)) return;
                    setPicked({ parents, child });
                    setMode("normal");
                  }}
                />
              )}
            </div>
          )
        }
      </Loaded>
    </div>
  );
}

export default function FusionPage() {
  return (
    <GameScreen screen="fusion">
      <FusionContent />
      <TriggerScene trigger="fusion.open" />
    </GameScreen>
  );
}
