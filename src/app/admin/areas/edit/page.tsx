"use client";

import { useSearchParams } from "next/navigation";
import type { AreaBossLine, AreaBossPattern, RouteEventKind } from "@/lib/game/explore";
import { Suspense } from "react";
import { Loaded, useLoad } from "@/lib/session";
import { AreaEditor } from "./AreaEditor";

/** エリアエディタ（管理者のみ） */
function AreaEditorContent() {
  const areaId = Number(useSearchParams().get("id"));
  const state = useLoad(
    async (supabase) => {
      const [{ data: area, error }, { data: species }, { data: items }, { data: currencies }, { count: playing }, { data: scenes }, { data: areaScenes }, { data: skills }, { data: speciesSkills }, { data: chapters }, { data: elements }, { data: types }] = await Promise.all([
        supabase
          .from("Areas")
          .select(
            "*, squares:Area_Squares(position, monster_rate, item_rate, chest_rate, choice_rate), encounters:Area_Encounters(species_id, weight, min_level, max_level), loot:Area_Loot(source, item_id, currency_code, weight, min_quantity, max_quantity), bosses:Area_Bosses(slot, species_id, level, skill_ids, lines, pattern), routes:Area_Routes(id, sort_order, name, description, events), eventEncounters:Area_Event_Encounters(species_id, weight, min_level, max_level), eventLoot:Area_Event_Loot(kind, route_id, item_id, currency_code, weight, min_quantity, max_quantity, difficulty)",
          )
          .eq("id", areaId)
          .maybeSingle(),
        supabase.from("Monster_Species").select("id, name, rank, image_path, size").order("id"),
        supabase.from("Items").select("id, name").order("id"),
        supabase.from("Currencies").select("code, name, short_name").order("sort_order"),
        supabase.from("Expeditions").select("id", { count: "exact", head: true }).eq("area_id", areaId).eq("status", "exploring"),
        supabase.from("Scenes").select("id, name").order("name"),
        supabase.from("Area_Scenes").select("timing, position, scene_id, once").eq("area_id", areaId).order("sort_order"),
        supabase.from("Skills").select("id, name, category").order("id"),
        supabase.from("Species_Skills").select("species_id, slot, skill_id").order("slot"),
        supabase.from("Story_Chapters").select("id, title").order("sort_order").order("id"),
        supabase.from("Elements").select("id, name").order("id"),
        supabase.from("Skill_Types").select("id, name").order("sort_order"),
      ]);
      if (error) throw new Error(error.message);
      if (!area) throw new Error("エリアが見つかりません");
      return {
        area, species: species ?? [], items: items ?? [], currencies: currencies ?? [], playing: playing ?? 0,
        scenes: scenes ?? [], areaScenes: areaScenes ?? [],
        skills: skills ?? [], speciesSkills: speciesSkills ?? [], chapters: chapters ?? [],
        elements: elements ?? [], types: types ?? [],
      };
    },
    [areaId],
  );

  return (
    <Loaded state={state}>
      {({ area, species, items, currencies, playing, scenes, areaScenes, skills, speciesSkills, chapters, elements, types }) => (
        <AreaEditor
          key={area.id}
          areaId={area.id}
          initial={{
            area: {
              name: area.name,
              description: area.description ?? "",
              clear_currency_code: area.clear_currency_code,
              clear_amount: area.clear_amount,
              min_enemies: area.min_enemies,
              max_enemies: area.max_enemies,
              is_active: area.is_active,
              is_tutorial: area.is_tutorial,
              kind: area.kind === "event" ? "event" : "story",
              sort_order: area.sort_order,
              chapter_id: area.chapter_id,
              weekdays: area.weekdays ?? [],
              challenge_turns: area.challenge_turns,
            },
            squares: [...(area.squares ?? [])]
              .sort((a, b) => a.position - b.position)
              .map((s) => ({
                monster_rate: Number(s.monster_rate),
                item_rate: Number(s.item_rate),
                chest_rate: Number(s.chest_rate),
                choice_rate: Number(s.choice_rate),
              })),
            encounters: (area.encounters ?? []).map((e) => ({ ...e, weight: Number(e.weight) })),
            loot: (area.loot ?? []).map((l) => ({ ...l, source: l.source as "field" | "chest", weight: Number(l.weight) })),
            bosses: [...(area.bosses ?? [])].sort((a, b) => a.slot - b.slot).map((b) => ({ species_id: b.species_id, level: b.level, skill_ids: b.skill_ids ?? null, lines: Array.isArray(b.lines) ? (b.lines as AreaBossLine[]) : [], pattern: b.pattern && typeof b.pattern === "object" && !Array.isArray(b.pattern) ? (b.pattern as AreaBossPattern) : null })),
            choice: {
              settings: {
                route_choices: area.route_choices,
                fishing_miss_rate: Number(area.fishing_miss_rate),
                gathering_miss_rate: Number(area.gathering_miss_rate),
              },
              routes: [...(area.routes ?? [])]
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((r) => ({
                  name: r.name,
                  description: r.description,
                  events: (Array.isArray(r.events) ? (r.events as { kind: RouteEventKind; weight: number }[]) : []).map((e) => ({ kind: e.kind, weight: Number(e.weight) })),
                  loot: (area.eventLoot ?? [])
                    .filter((l) => l.route_id === r.id)
                    .map((l) => ({
                      kind: l.kind as "fishing" | "gathering",
                      item_id: l.item_id,
                      currency_code: l.currency_code,
                      weight: Number(l.weight),
                      min_quantity: l.min_quantity,
                      max_quantity: l.max_quantity,
                      difficulty: l.difficulty,
                    })),
                })),
              encounters: (area.eventEncounters ?? []).map((e) => ({ ...e, weight: Number(e.weight) })),
              loot: (area.eventLoot ?? [])
                .filter((l) => l.kind === "special_chest")
                .map((l) => ({ kind: "special_chest" as const, item_id: l.item_id, currency_code: l.currency_code, weight: Number(l.weight), min_quantity: l.min_quantity, max_quantity: l.max_quantity })),
            },
            scenes: areaScenes.map((x) => ({ ...x, timing: x.timing as "start" | "square" | "boss" | "clear" })),
          }}
          scenes={scenes}
          chapters={chapters}
          elements={elements}
          types={types}
          skills={skills.map((k) => ({ id: k.id, name: k.name ?? "特技", passive: k.category === "passive" }))}
          speciesSkills={speciesSkills}
          species={species}
          items={items}
          currencies={currencies}
          playingCount={playing}
        />
      )}
    </Loaded>
  );
}

export default function AreaEditorPage() {
  return (
    <Suspense>
      <AreaEditorContent />
    </Suspense>
  );
}
