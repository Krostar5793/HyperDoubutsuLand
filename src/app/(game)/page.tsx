"use client";

import Link from "next/link";
import { EventBanners } from "@/components/EventBanners";
import { GameScreen } from "@/components/stage/GameScreen";
import { eventPath, loadOpenEvents } from "@/lib/game/events";
import { Loaded, useLoad, useSession } from "@/lib/session";
import { devGrantItems, devGrantMonster, devGrantPerica } from "./dev-actions";
import { expeditionPath } from "./explore/actions";

const MENU = [
  { href: "/explore", title: "探索", text: "エリアを選んで探索に出かけよう" },
  { href: "/monsters", title: "モンスター", text: "パーティの編成と育成" },
  { href: "/items", title: "アイテム", text: "持っているアイテムを確認・使用" },
];

function HomeContent() {
  const { user } = useSession();
  const state = useLoad(async (supabase) => {
    const [{ data: profile }, { count }, { data: active }, events] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
      supabase.from("Player_Monsters").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
      supabase.from("Expeditions").select("id").eq("owner_id", user.id).eq("status", "exploring").maybeSingle(),
      // イベントが読めなくても、ホームは出す
      loadOpenEvents(supabase).catch(() => []),
    ]);
    return { profile, count: count ?? 0, active, events };
  });

  return (
    <Loaded state={state}>
      {({ profile, count, active, events }) => (
        <div className="space-y-6">
          <section>
            <h1 className="text-2xl font-bold">ようこそ、{profile?.display_name ?? user.email} さん</h1>
            <p className="mt-1 text-sm opacity-70">所持モンスター {count} 体</p>
          </section>

          <EventBanners events={events} hrefOf={(e) => eventPath(e.id)} />

          {active && (
            <Link
              href={expeditionPath(active.id)}
              className="block rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
            >
              探索の途中です。続きから再開する →
            </Link>
          )}

          <section className="grid gap-3 sm:grid-cols-3">
            {MENU.map((m) => (
              <Link key={m.href} href={m.href} className="rounded-xl border border-black/10 p-4 hover:border-emerald-500 dark:border-white/15">
                <div className="text-lg font-bold">{m.title}</div>
                <div className="mt-1 text-sm opacity-70">{m.text}</div>
              </Link>
            ))}
          </section>

          {process.env.NODE_ENV !== "production" && (
            <section className="rounded-xl border border-dashed border-amber-500 p-4">
              <h2 className="font-bold text-amber-700 dark:text-amber-400">開発用ツール</h2>
              <p className="mt-1 text-xs opacity-70">
                テストプレイ用です。本番のビルドでは表示されません（Edge Function 側で ALLOW_DEV_ACTIONS=true のときだけ動きます）。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={devGrantMonster} className="rounded-md border border-amber-500 px-3 py-1.5 text-sm">
                  モンスターを1体もらう
                </button>
                <button onClick={devGrantPerica} className="rounded-md border border-amber-500 px-3 py-1.5 text-sm">
                  1000 P もらう
                </button>
                <button onClick={devGrantItems} className="rounded-md border border-amber-500 px-3 py-1.5 text-sm">
                  全アイテムを5個ずつもらう
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </Loaded>
  );
}

export default function Home() {
  return (
    <GameScreen screen="home">
      <HomeContent />
    </GameScreen>
  );
}
