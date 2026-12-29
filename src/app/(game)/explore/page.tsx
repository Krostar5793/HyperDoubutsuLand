"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GameScreen } from "@/components/stage/GameScreen";
import { eventPath, formatJst, isEventOpen, raidHpLeft, raidStatus, timeLeft } from "@/lib/game/events";
import { WEEKDAY_NAMES, formatWeekdays, isWeekdayQuest, gameWeekday, openToday } from "@/lib/game/weekdays";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { expeditionPath } from "./actions";
import { SkipButton } from "./SkipButton";
import { StartButton } from "./StartButton";

type AreaKind = "story" | "event";

/** 探索の種類ごとの名前・説明・色（エリアのカードもこの色にする） */
const KINDS: Record<AreaKind, { label: string; text: string; card: string; badge: string; button: string }> = {
  story: {
    label: "ストーリー探索",
    text: "物語を進めるエリア",
    card: "border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/60",
    badge: "bg-sky-600 text-white",
    button: "border-sky-400 bg-sky-50 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950/60 dark:hover:bg-sky-900",
  },
  event: {
    label: "イベント探索",
    text: "曜日クエストや期間限定のイベントのエリア",
    card: "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/60",
    badge: "bg-amber-500 text-white",
    button: "border-amber-400 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:hover:bg-amber-900",
  },
};

const kindOf = (v: string | null | undefined): AreaKind => (v === "event" ? "event" : "story");

function ExplorePageContent() {
  const { user } = useSession();
  const params = useSearchParams();
  const selected = params.get("kind") === "story" || params.get("kind") === "event" ? kindOf(params.get("kind")) : null;
  const state = useLoad(async (supabase) => {
    const [{ data: areas, error }, { data: active }, { data: cleared }, { data: tickets }, { data: chapters }] = await Promise.all([
      supabase
        .from("Areas")
        .select(
          "id, name, description, kind, clear_amount, clear_currency_code, chapter_id, weekdays, challenge_turns, event_id, event:Events(id, name, starts_at, ends_at), raid:Event_Raids(id, name, hp, starts_at, damage_total, defeated_at), squares:Area_Squares(count)",
        )
        .eq("is_active", true)
        .eq("is_tutorial", false)
        .order("sort_order")
        .order("id"),
      supabase.from("Expeditions").select("id, area_id, skipped, area:Areas(name)").eq("owner_id", user.id).eq("status", "exploring").maybeSingle(),
      // 探索スキップ: クリアしたことのあるエリアと、持っているチケットの枚数
      supabase.rpc("cleared_area_ids"),
      supabase.from("Player_Items").select("quantity, item:Items!inner(effect_type)").eq("owner_id", user.id).eq("item.effect_type", "explore_skip"),
      supabase.from("Story_Chapters").select("id, title, description").order("sort_order").order("id"),
    ]);
    if (error) throw new Error(error.message);
    return {
      // 限定エリアは、イベントの期間中だけ出す
      areas: (areas ?? []).filter((a) => a.event_id == null || (a.event && isEventOpen(a.event))),
      chapters: chapters ?? [],
      active,
      cleared: new Set((cleared ?? []).map(Number)),
      tickets: (tickets ?? []).reduce((sum, t) => sum + t.quantity, 0),
    };
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{selected ? KINDS[selected].label : "探索"}</h1>
        {selected && (
          <Link href="/explore" className="text-sm text-emerald-700 underline dark:text-emerald-300">
            ← 探索の種類を選ぶ
          </Link>
        )}
      </div>
      <Loaded state={state}>
        {({ areas, chapters, active, cleared, tickets }) => {
          const list = selected ? areas.filter((a) => kindOf(a.kind) === selected) : [];
          return (
            <>
              {active?.skipped ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-violet-500 bg-violet-50 p-4 font-semibold text-violet-900 dark:bg-violet-950 dark:text-violet-100">
                  <span>「{active.area?.name}」のスキップが途中で止まっています。</span>
                  <SkipButton areaId={active.area_id} areaName={active.area?.name ?? ""} tickets={tickets} resume />
                </div>
              ) : active && (
                <Link
                  href={expeditionPath(active.id)}
                  className="block rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
                >
                  「{active.area?.name}」を探索中です。続きから再開する →
                </Link>
              )}
              {!selected ? (
                // まず、ストーリー探索かイベント探索かを選ぶ
                <ul className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(KINDS) as AreaKind[]).map((k) => {
                    const count = areas.filter((a) => kindOf(a.kind) === k).length;
                    return (
                      <li key={k}>
                        <Link href={`/explore?kind=${k}`} className={`block rounded-xl border-2 p-5 transition ${KINDS[k].button}`}>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KINDS[k].badge}`}>{k === "story" ? "STORY" : "EVENT"}</span>
                          <h2 className="mt-2 text-xl font-bold">{KINDS[k].label}</h2>
                          <p className="mt-1 text-sm opacity-80">{KINDS[k].text}</p>
                          <p className="mt-2 text-xs opacity-70">{count ? `${count} エリア` : "いまは探索できるエリアがありません"}</p>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : !list.length ? (
                <p className="text-sm opacity-70">
                  {selected === "event" ? "いま開催中のイベント探索はありません。" : "探索できるエリアがありません。管理画面の「エリア」で登録してください。"}
                </p>
              ) : selected === "story" ? (
                <StoryList areas={list} chapters={chapters} cleared={cleared} active={!!active} tickets={tickets} />
              ) : (
                <EventList areas={list} cleared={cleared} active={!!active} tickets={tickets} />
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

type AreaRow = {
  id: number;
  name: string;
  description: string | null;
  kind: string;
  clear_amount: number;
  chapter_id: number | null;
  weekdays: number[] | null;
  challenge_turns: number | null;
  event_id: number | null;
  event: { id: number; name: string; starts_at: string; ends_at: string } | null;
  raid: { id: number; name: string; hp: number; starts_at: string | null; damage_total: number; defeated_at: string | null } | null;
  squares: { count: number }[] | null;
};
type ListProps = { areas: AreaRow[]; cleared: Set<number>; active: boolean; tickets: number };

/** ストーリー探索: 章ごとにまとめる（まだクリアしていないエリアがある章は開いておく） */
function StoryList({ areas, chapters, ...rest }: ListProps & { chapters: { id: number; title: string; description: string | null }[] }) {
  const ids = new Set(chapters.map((c) => c.id));
  const groups = [
    ...chapters.map((c) => ({ key: String(c.id), title: c.title, description: c.description, areas: areas.filter((a) => a.chapter_id === c.id) })),
    { key: "none", title: chapters.length ? "その他" : "", description: null, areas: areas.filter((a) => a.chapter_id == null || !ids.has(a.chapter_id)) },
  ].filter((g) => g.areas.length > 0);
  // 章がない（または 1 つしかない）ときは、今までどおり並べるだけ
  if (groups.length === 1 && !groups[0].title) return <AreaCards areas={groups[0].areas} {...rest} />;
  return (
    <div className="space-y-3">
      {groups.map((g) => {
        const done = g.areas.filter((a) => rest.cleared.has(a.id)).length;
        const complete = done === g.areas.length;
        return (
          <details key={g.key} open={!complete} className="group rounded-xl border-2 border-sky-200 bg-white/60 dark:border-sky-900 dark:bg-neutral-950/40">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3">
              <span>
                <span className="text-lg font-bold">{g.title}</span>
                {g.description && <span className="block text-sm opacity-70">{g.description}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-sm">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${complete ? "bg-emerald-600 text-white" : "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100"}`}>
                  {complete ? "クリア" : `${done} / ${g.areas.length}`}
                </span>
                <span className="transition group-open:rotate-180">▼</span>
              </span>
            </summary>
            <div className="px-3 pb-3">
              <AreaCards areas={g.areas} {...rest} />
            </div>
          </details>
        );
      })}
    </div>
  );
}

/** イベント探索: 今日の曜日クエスト → いつでも挑戦できるイベント → ほかの曜日のクエスト（暗く表示） */
function EventList({ areas: all, ...rest }: ListProps) {
  const today = gameWeekday();
  // 期間限定イベントのエリアは、イベントごとにいちばん上へ
  const limited = all.filter((a) => a.event);
  const events = [...new Map(limited.map((a) => [a.event!.id, a.event!])).values()];
  const areas = all.filter((a) => !a.event);
  const weekly = areas.filter((a) => isWeekdayQuest(a.weekdays));
  const todays = weekly.filter((a) => openToday(a.weekdays, today));
  const others = weekly.filter((a) => !openToday(a.weekdays, today));
  const always = areas.filter((a) => !isWeekdayQuest(a.weekdays));
  return (
    <div className="space-y-5">
      {events.map((ev) => (
        <section key={ev.id} className="space-y-2 rounded-xl border-2 border-rose-400 bg-rose-50/50 p-3 dark:bg-rose-950/30">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">
              <span className="mr-2 rounded bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white">期間限定</span>
              {ev.name}
            </h2>
            <Link href={eventPath(ev.id)} className="text-sm font-semibold text-rose-700 underline dark:text-rose-300">
              イベントページへ →
            </Link>
          </div>
          <p className="text-xs opacity-70">
            {formatJst(ev.ends_at)} まで（日本時間・{timeLeft(ev.ends_at)}）
          </p>
          <AreaCards areas={limited.filter((a) => a.event!.id === ev.id)} {...rest} />
        </section>
      ))}
      {weekly.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">曜日クエスト</h2>
            <div className="flex gap-1" aria-label={`今日は${WEEKDAY_NAMES[today]}曜日`}>
              {WEEKDAY_NAMES.map((n, d) => (
                <span
                  key={d}
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${d === today ? "bg-violet-600 font-bold text-white" : "bg-black/5 opacity-60 dark:bg-white/10"}`}
                >
                  {n}
                </span>
              ))}
            </div>
          </div>
          <p className="text-xs opacity-70">曜日ごとに挑戦できるエリアが変わります（日本時間の朝 6 時に切り替わります）。</p>
          {todays.length ? <AreaCards areas={todays} {...rest} /> : <p className="text-sm opacity-70">今日（{WEEKDAY_NAMES[today]}曜日）の曜日クエストはありません。</p>}
        </section>
      )}
      {always.length > 0 && (
        <section className="space-y-2">
          {weekly.length > 0 && <h2 className="text-lg font-bold">イベント</h2>}
          <AreaCards areas={always} {...rest} />
        </section>
      )}
      {others.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold opacity-70">ほかの曜日のクエスト</h2>
          <AreaCards areas={others} {...rest} locked />
        </section>
      )}
    </div>
  );
}

function AreaCards({ areas, cleared, active, tickets, locked = false }: ListProps & { locked?: boolean }) {
  return (
    <ul className="space-y-3">
      {areas.map((a) => {
        const kind = kindOf(a.kind);
        return (
          <li key={a.id} className={`rounded-xl border-2 p-4 ${KINDS[kind].card} ${locked ? "opacity-50 grayscale" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KINDS[kind].badge}`}>{kind === "story" ? "ストーリー" : "イベント"}</span>
                {isWeekdayQuest(a.weekdays) && (
                  <span className="ml-1 rounded-full bg-violet-600 px-2 py-0.5 text-xs font-semibold text-white">{formatWeekdays(a.weekdays!)}曜日</span>
                )}
                {a.challenge_turns != null && (
                  <span className="ml-1 rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">ダメージチャレンジ</span>
                )}
                {a.event && <span className="ml-1 rounded-full bg-rose-500 px-2 py-0.5 text-xs font-semibold text-white">期間限定</span>}
                {a.raid && <span className="ml-1 rounded-full bg-purple-600 px-2 py-0.5 text-xs font-semibold text-white">レイド</span>}
                {cleared.has(a.id) && <span className="ml-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">クリア済み</span>}
                <h2 className="mt-1 text-lg font-bold">{a.name}</h2>
                {a.description && <p className="mt-1 text-sm opacity-80">{a.description}</p>}
                <p className="mt-2 text-xs opacity-70">
                  {a.squares?.[0]?.count ? `${a.squares[0].count} マス + ` : ""}
                  {a.challenge_turns != null ? `ボスに ${a.challenge_turns} ターンで与えたダメージを競う` : "ボス"} / クリア報酬{" "}
                  {a.clear_amount.toLocaleString()} P
                </p>
                {a.raid && (
                  <div className="mt-2 max-w-sm">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold">{a.raid.name} の HP（みんなで削る）</span>
                      <span className="tabular-nums">
                        {raidHpLeft(a.raid).toLocaleString()} / {Number(a.raid.hp).toLocaleString()}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
                      <div className="h-full bg-gradient-to-r from-rose-500 to-purple-600" style={{ width: `${(raidHpLeft(a.raid) / a.raid.hp) * 100}%` }} />
                    </div>
                  </div>
                )}
                {a.challenge_turns != null && (
                  <Link href={`/explore/ranking?area=${a.id}`} className="mt-1 inline-block text-sm font-semibold text-rose-700 underline dark:text-rose-300">
                    ランキングを見る →
                  </Link>
                )}
              </div>
              {locked ? (
                <span className="shrink-0 text-right text-sm font-semibold">{formatWeekdays(a.weekdays ?? [])}曜日に
                  <br />
                  挑戦できます
                </span>
              ) : (
                a.raid && raidStatus(a.raid) !== "open" ? (
                  <span className="shrink-0 text-right text-sm font-semibold">
                    {raidStatus(a.raid) === "defeated" ? "討伐完了！" : `${formatJst(a.raid.starts_at!)} に開始`}
                  </span>
                ) : !active && (
                  <div className="flex flex-col items-end gap-2">
                    <StartButton areaId={a.id} />
                    {cleared.has(a.id) && a.challenge_turns == null && <SkipButton areaId={a.id} areaName={a.name} tickets={tickets} />}
                  </div>
                )
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function ExplorePage() {
  return (
    <GameScreen screen="explore">
      <Suspense>
        <ExplorePageContent />
      </Suspense>
    </GameScreen>
  );
}
