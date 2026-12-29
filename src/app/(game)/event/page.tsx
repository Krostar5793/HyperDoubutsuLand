"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GameScreen } from "@/components/stage/GameScreen";
import { WikiMarkdown } from "@/components/wiki/WikiMarkdown";
import {
  EVENT_COLUMNS,
  RAID_COLUMNS,
  formatJst,
  formatPeriod,
  isEventAnnounced,
  isEventOpen,
  timeLeft,
  type AreaScope,
  type EventRow,
  type MissionMetric,
  type RaidRow,
  type Reward,
  type RewardNames,
} from "@/lib/game/events";
import { publicImageUrl } from "@/lib/game/storage";
import { gameDay } from "@/lib/game/weekdays";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { EventExchange, type ExchangeRow } from "./EventExchange";
import { EventMissions, type MissionRow } from "./EventMissions";
import { EventRaid, type RaidRankRow, type RaidRewardRow, type RaidView } from "./EventRaid";

const PERIOD_DAY = "2000-01-01";

function EventContent() {
  const { user } = useSession();
  const id = Number(useSearchParams().get("id"));
  const state = useLoad(async (supabase) => {
    const { data: ev, error } = await supabase.from("Events").select(EVENT_COLUMNS).eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!ev) return null;
    // 予告中: 名前・期間・説明だけ（交換・ミッションなどは始まってから）
    if (!isEventOpen(ev as EventRow)) return isEventAnnounced(ev as EventRow) ? { preview: true as const, ev: ev as EventRow } : null;
    const [areas, items, exchanges, missions, myExchanges, myMissions, raids, active] = await Promise.all([
      supabase.from("Areas").select("id, name, description").eq("event_id", id).eq("is_active", true).order("sort_order").order("id"),
      supabase.from("Items").select("id, name, image_path").eq("event_id", id).order("id"),
      supabase
        .from("Event_Exchanges")
        .select("id, cost_item_id, cost_quantity, reward_kind, reward_id, reward_quantity, reward_level, limit_per_player")
        .eq("event_id", id)
        .order("sort_order"),
      supabase
        .from("Event_Missions")
        .select(
          "id, kind, title, metric, area_scope, area_id, item_id, target, prereq_mission_id, rewards:Event_Mission_Rewards(reward_kind, reward_id, reward_quantity, reward_level, sort_order)",
        )
        .eq("event_id", id)
        .order("sort_order"),
      supabase.from("Player_Event_Exchanges").select("exchange_id, count").eq("owner_id", user.id),
      supabase.from("Player_Event_Missions").select("mission_id, day, progress, claimed_at").eq("owner_id", user.id).in("day", [PERIOD_DAY, gameDay()]),
      supabase.from("Event_Raids").select(`${RAID_COLUMNS}, area:Areas(challenge_turns)`).eq("event_id", id).order("sort_order"),
      supabase.from("Expeditions").select("id").eq("owner_id", user.id).eq("status", "exploring").limit(1),
    ]);
    for (const r of [areas, items, exchanges, missions, raids]) if (r.error) throw new Error(r.error.message);
    // レイド: ほうび・自分の記録・受け取り済み・ランキング
    const raidIds = (raids.data ?? []).map((r) => r.id);
    const [raidRewards, myRaid, ranking] = await Promise.all([
      raidIds.length
        ? supabase
            .from("Raid_Rewards")
            .select("id, raid_id, kind, threshold, reward_kind, reward_id, reward_quantity, reward_level")
            .in("raid_id", raidIds)
            .order("sort_order")
        : Promise.resolve({ data: [] as never[], error: null }),
      raidIds.length ? supabase.from("Raid_Contributions").select("raid_id, damage, runs").eq("owner_id", user.id).in("raid_id", raidIds) : Promise.resolve({ data: [] as never[] }),
      Promise.all(raidIds.map((rid) => supabase.rpc("raid_ranking", { p_raid_id: rid, p_limit: 10 }))),
    ]);
    if (raidRewards.error) throw new Error(raidRewards.error.message);
    const rewardIds = (raidRewards.data ?? []).map((w) => w.id);
    const claims = rewardIds.length
      ? await supabase.from("Player_Raid_Claims").select("reward_id").eq("owner_id", user.id).in("reward_id", rewardIds)
      : { data: [] as { reward_id: number }[] };
    const claimed = new Set((claims.data ?? []).map((c) => c.reward_id));
    const raidViews = (raids.data ?? []).map((r, i): RaidView => {
      const mine = (myRaid.data ?? []).find((c) => c.raid_id === r.id);
      return {
        ...(r as unknown as RaidRow),
        hp: Number(r.hp),
        damage_total: Number(r.damage_total),
        turns: (r.area as { challenge_turns: number | null } | null)?.challenge_turns ?? null,
        mine: Number(mine?.damage ?? 0),
        runs: mine?.runs ?? 0,
        rewards: (raidRewards.data ?? [])
          .filter((w) => w.raid_id === r.id)
          .map((w) => ({ ...(w as unknown as RaidRewardRow), threshold: Number(w.threshold), claimed: claimed.has(w.id) })),
        ranking: ((ranking[i]?.data ?? []) as RaidRankRow[]),
      };
    });
    const raidAreaIds = new Set(raidViews.map((r) => r.area_id));
    // 報酬・交換に出てくるものの名前と、持っている数
    const rewards = [...(exchanges.data ?? []), ...(missions.data ?? []).flatMap((m) => m.rewards ?? []), ...(raidRewards.data ?? [])] as Reward[];
    const ids = (kind: Reward["reward_kind"]) => [...new Set(rewards.filter((r) => r.reward_kind === kind && r.reward_id).map((r) => r.reward_id!))];
    const itemIds = [...new Set([...ids("item"), ...(exchanges.data ?? []).map((x) => x.cost_item_id), ...(items.data ?? []).map((i) => i.id)])];
    const [itemNames, equipNames, speciesNames, have] = await Promise.all([
      itemIds.length ? supabase.from("Items").select("id, name, image_path").in("id", itemIds) : Promise.resolve({ data: [] }),
      ids("equipment").length ? supabase.from("Equipments").select("id, name").in("id", ids("equipment")) : Promise.resolve({ data: [] }),
      ids("monster").length ? supabase.from("Monster_Species").select("id, name").in("id", ids("monster")) : Promise.resolve({ data: [] }),
      itemIds.length ? supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", user.id).in("item_id", itemIds) : Promise.resolve({ data: [] }),
    ]);
    const names: RewardNames = {
      items: Object.fromEntries((itemNames.data ?? []).map((r) => [r.id, r.name])),
      equipments: Object.fromEntries((equipNames.data ?? []).map((r) => [r.id, r.name])),
      species: Object.fromEntries((speciesNames.data ?? []).map((r) => [r.id, r.name])),
    };
    const areaNames = Object.fromEntries((areas.data ?? []).map((a) => [a.id, a.name]));
    const used = new Map((myExchanges.data ?? []).map((r) => [r.exchange_id, r.count]));
    const progress = new Map((myMissions.data ?? []).map((r) => [`${r.mission_id}:${r.day}`, r]));
    return {
      preview: false as const,
      ev: ev as EventRow,
      areas: (areas.data ?? []).filter((a) => !raidAreaIds.has(a.id)),
      raids: raidViews,
      busyExpedition: (active.data ?? []).length > 0,
      items: items.data ?? [],
      names,
      itemImages: Object.fromEntries((itemNames.data ?? []).map((r) => [r.id, r.image_path])) as Record<number, string | null>,
      have: Object.fromEntries((have.data ?? []).map((r) => [r.item_id, r.quantity])) as Record<number, number>,
      exchanges: (exchanges.data ?? []).map((x): ExchangeRow => ({ ...(x as ExchangeRow), used: used.get(x.id) ?? 0 })),
      missions: (missions.data ?? []).map((m): MissionRow => {
        const p = progress.get(`${m.id}:${m.kind === "daily" ? gameDay() : PERIOD_DAY}`);
        return {
          ...(m as unknown as Omit<MissionRow, "progress" | "claimed" | "metric" | "area_scope" | "areaName" | "rewards">),
          rewards: [...(m.rewards ?? [])].sort((a, b) => a.sort_order - b.sort_order) as Reward[],
          metric: m.metric as MissionMetric,
          area_scope: m.area_scope as AreaScope,
          areaName: m.area_id ? (areaNames[m.area_id] ?? null) : null,
          progress: Number(p?.progress ?? 0),
          claimed: !!p?.claimed_at,
        };
      }),
    };
  });

  return (
    <Loaded state={state}>
      {(d) =>
        !d ? (
          <div className="space-y-3">
            <p className="opacity-70">このイベントは開催していません（期間が終わったか、まだ始まっていません）。</p>
            <Link href="/" className="text-sm underline">
              ← ホームへ
            </Link>
          </div>
        ) : d.preview ? (
          <div className="space-y-5">
            <EventHeader ev={d.ev} />
            <p className="rounded-xl border-2 border-sky-400 bg-sky-50 p-4 text-sm font-semibold text-sky-900 dark:bg-sky-950/50 dark:text-sky-100">
              {formatJst(d.ev.starts_at)}（日本時間）に始まります（{timeLeft(d.ev.starts_at).replace("あと", "開始まであと")}）。
              限定エリア・特別交換・ミッションなどは、始まってから遊べます。
            </p>
            {d.ev.description && (
              <section className="rounded-xl bg-black/5 p-4 text-sm dark:bg-white/10">
                <WikiMarkdown body={d.ev.description} />
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <EventHeader ev={d.ev} />
            {d.ev.description && (
              <section className="rounded-xl bg-black/5 p-4 text-sm dark:bg-white/10">
                <WikiMarkdown body={d.ev.description} />
              </section>
            )}

            {d.raids.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-lg font-bold">レイド</h2>
                {d.busyExpedition && <p className="text-xs opacity-70">探索中は挑戦できません（いまの探索を終えてから挑戦してください）。</p>}
                {d.raids.map((r) => (
                  <EventRaid key={r.id} raid={r} names={d.names} busyExpedition={d.busyExpedition} />
                ))}
              </section>
            )}

            {d.areas.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-lg font-bold">限定エリア</h2>
                <ul className="space-y-2">
                  {d.areas.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 rounded-lg border-2 border-orange-300 p-3">
                      <div>
                        <div className="font-semibold">{a.name}</div>
                        {a.description && <div className="text-xs opacity-70">{a.description}</div>}
                      </div>
                      <Link href="/explore?kind=event" className="shrink-0 rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white">
                        探索へ →
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {d.items.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-lg font-bold">限定アイテム</h2>
                <ul className="flex flex-wrap gap-2">
                  {d.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 rounded-lg border border-black/10 px-3 py-1.5 text-sm dark:border-white/15">
                      {publicImageUrl(i.image_path) && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={publicImageUrl(i.image_path)!} alt="" className="h-6 w-6 object-contain" />
                      )}
                      {i.name}
                      <span className="tabular-nums opacity-70">×{(d.have[i.id] ?? 0).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs opacity-60">限定アイテムは、イベントが終わっても持ったままです（特別交換はイベントの期間中だけです）。</p>
              </section>
            )}

            {d.exchanges.length > 0 && <EventExchange rows={d.exchanges} names={d.names} have={d.have} itemImages={d.itemImages} />}
            {d.missions.length > 0 && <EventMissions rows={d.missions} names={d.names} />}
          </div>
        )
      }
    </Loaded>
  );
}

/** バナー・名前・期間・攻略記事へのボタン */
function EventHeader({ ev }: { ev: EventRow }) {
  const open = isEventOpen(ev);
  return (
    <header className="space-y-2">
      {publicImageUrl(ev.banner_path) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={publicImageUrl(ev.banner_path)!} alt="" className="aspect-[4/1] w-full rounded-xl object-cover" />
      )}
      <h1 className="text-2xl font-bold">{ev.name}</h1>
      <p className="text-sm">
        {open ? (
          <span className="mr-2 rounded bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white">開催中</span>
        ) : (
          <span className="mr-2 rounded bg-sky-600 px-1.5 py-0.5 text-xs font-bold text-white">開催予告</span>
        )}
        {formatPeriod(ev)}（日本時間{open ? `・${timeLeft(ev.ends_at)}` : ""}）
      </p>
      {ev.wiki_page_id && (
        <Link
          href={`/wiki/article?id=${ev.wiki_page_id}`}
          className="inline-block rounded-lg border-2 border-sky-500 px-3 py-1.5 text-sm font-semibold text-sky-800 dark:text-sky-200"
        >
          📖 攻略記事を読む
        </Link>
      )}
    </header>
  );
}

export default function EventPage() {
  return (
    <GameScreen screen="event">
      <Suspense>
        <EventContent />
      </Suspense>
    </GameScreen>
  );
}
