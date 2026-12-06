"use client";

import { useState } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { CharacterEditor, type EditorCharacter } from "./CharacterEditor";
import { SceneEditor, type EditorScene } from "./SceneEditor";
import { TriggerEditor } from "./TriggerEditor";

const TABS = { scenes: "シーン", characters: "キャラクターと立ち絵", triggers: "表示する場所" } as const;

/** シーンエディタ（管理者のみ）: キャラクターと立ち絵・シーン（台詞）・決まった場面で出すシーン */
export default function ScenesAdminPage() {
  const [tab, setTab] = useState<keyof typeof TABS>("scenes");
  const state = useLoad(async (supabase) => {
    const [chars, portraits, scenes, lines, triggers, areaScenes] = await Promise.all([
      supabase.from("Characters").select("id, name, sort_order").order("sort_order").order("id"),
      supabase.from("Character_Portraits").select("id, character_id, label, image_path, sort_order").order("sort_order"),
      supabase.from("Scenes").select("id, name, note").order("name"),
      supabase.from("Scene_Lines").select("scene_id, sort_order, character_id, portrait_id, position, speaker, text").order("sort_order"),
      supabase.from("Scene_Triggers").select("trigger, scene_id, once"),
      supabase.from("Area_Scenes").select("scene_id, area:Areas(name)"),
    ]);
    for (const r of [chars, portraits, scenes, lines, triggers, areaScenes]) if (r.error) throw new Error(r.error.message);
    const characters: EditorCharacter[] = (chars.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      sort_order: c.sort_order,
      portraits: (portraits.data ?? []).filter((p) => p.character_id === c.id).map((p) => ({ id: p.id, label: p.label, image_path: p.image_path })),
    }));
    const sceneList: EditorScene[] = (scenes.data ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      note: s.note ?? "",
      lines: (lines.data ?? [])
        .filter((l) => l.scene_id === s.id)
        .map((l) => ({
          character_id: l.character_id,
          portrait_id: l.portrait_id,
          position: l.position as "left" | "center" | "right",
          speaker: l.speaker ?? "",
          text: l.text,
        })),
      usedBy: [
        ...(triggers.data ?? []).filter((t) => t.scene_id === s.id).map((t) => t.trigger),
        ...(areaScenes.data ?? []).filter((a) => a.scene_id === s.id).map((a) => `エリア「${a.area?.name ?? "?"}」`),
      ],
    }));
    return { characters, scenes: sceneList, triggers: triggers.data ?? [] };
  });

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="scenes" />
        <p className="text-sm opacity-70">テキストと立ち絵の会話（シーン）を作り、チュートリアル・ショップ・エリアの中などで出します。</p>
      </header>
      <div className="flex gap-2 px-4 pt-4">
        {Object.entries(TABS).map(([k, v]) => (
          <button
            key={k}
            onClick={() => setTab(k as keyof typeof TABS)}
            className={`rounded-t-lg px-4 py-2 text-sm font-semibold ${tab === k ? "bg-white dark:bg-neutral-950" : "bg-black/5 opacity-70 dark:bg-white/10"}`}
          >
            {v}
          </button>
        ))}
      </div>
      <Loaded state={state}>
        {(d) => (
          <div className={tab === "scenes" ? "" : "hidden"}>
            <SceneEditor scenes={d.scenes} characters={d.characters} />
          </div>
        )}
      </Loaded>
      <Loaded state={state}>
        {(d) => (
          <div className={tab === "characters" ? "" : "hidden"}>
            <CharacterEditor characters={d.characters} />
          </div>
        )}
      </Loaded>
      <Loaded state={state}>
        {(d) => (
          <div className={tab === "triggers" ? "" : "hidden"}>
            <TriggerEditor scenes={d.scenes} initial={d.triggers} />
          </div>
        )}
      </Loaded>
    </div>
  );
}
