"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { EVENT_COLUMNS, type EventRow } from "@/lib/game/events";
import { Loaded, useLoad } from "@/lib/session";
import { EventEditor, type ExchangeDraft, type MissionDraft, type RaidDraft } from "./EventEditor";

/** イベントエディタ（管理者のみ）: 期間限定イベントの期間・バナー・限定エリア/アイテム・特別交換・ミッション */
export default function EventsAdminPage() {
  const state = useLoad(async (supabase) => {
    const [events, exchanges, missions, raids, areas, items, equipments, species, wiki] = await Promise.all([
      supabase.from("Events").select(EVENT_COLUMNS).order("starts_at", { ascending: false }),
      supabase.from("Event_Exchanges").select("*").order("sort_order"),
      supabase.from("Event_Missions").select("*, rewards:Event_Mission_Rewards(*)").order("sort_order"),
      supabase.from("Event_Raids").select("id, event_id, area_id, name, hp, starts_at, damage_total, rewards:Raid_Rewards(*)").order("sort_order"),
      supabase.from("Areas").select("id, name, kind, event_id, is_tutorial, challenge_turns").order("sort_order").order("id"),
      supabase.from("Items").select("id, name, event_id").order("id"),
      supabase.from("Equipments").select("id, name").order("id"),
      supabase.from("Monster_Species").select("id, name, rank").order("id"),
      supabase.from("Wiki_Pages").select("id, title, published").order("sort_order").order("id"),
    ]);
    for (const r of [events, exchanges, missions, raids, areas, items, equipments, species, wiki]) if (r.error) throw new Error(r.error.message);
    return {
      events: (events.data ?? []) as EventRow[],
      exchanges: (exchanges.data ?? []) as unknown as (ExchangeDraft & { event_id: number })[],
      missions: (missions.data ?? []).map(({ rewards, prereq_mission_id, ...m }) => ({
        ...m,
        ref: m.id,
        prereq: prereq_mission_id,
        rewards: [...(rewards ?? [])]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((r) => ({ reward_kind: r.reward_kind, reward_id: r.reward_id, reward_quantity: r.reward_quantity, reward_level: r.reward_level })),
      })) as unknown as (MissionDraft & { event_id: number })[],
      raids: (raids.data ?? []).map((r) => ({
        ...r,
        hp: Number(r.hp),
        damage_total: Number(r.damage_total),
        rewards: [...(r.rewards ?? [])]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((w) => ({ ...w, threshold: Number(w.threshold) })),
      })) as unknown as (Omit<RaidDraft, "starts"> & { event_id: number; starts_at: string | null })[],
      areas: (areas.data ?? []).filter((a) => !a.is_tutorial),
      items: items.data ?? [],
      equipments: equipments.data ?? [],
      species: (species.data ?? []).map((s) => ({ id: s.id, name: s.rank ? `${s.name}（${s.rank}）` : s.name })),
      wiki: (wiki.data ?? []).map((w) => ({ id: w.id, name: w.published ? w.title : `${w.title}（下書き）` })),
    };
  });
  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="space-y-1 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="events" />
        <p className="text-sm opacity-70">期間限定イベント。開始の時刻になると自動で始まり、終了の時刻に自動で終わります（時刻は日本時間）。</p>
      </header>
      <Loaded state={state}>{(d) => <EventEditor {...d} />}</Loaded>
    </div>
  );
}
