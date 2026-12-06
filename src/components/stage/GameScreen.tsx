"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CardLayoutProvider, type CardLayouts } from "@/components/card/CardLayouts";
import { StatusIconProvider } from "@/components/card/StatusIcons";
import { GameTextProvider } from "@/components/GameTexts";
import { LoadError, Loading, useSession } from "@/lib/session";
import { loadScreenLayoutCached } from "@/lib/ui/load";
import { loadStatusIconsCached, type StatusIconMap } from "@/lib/ui/status-icons";
import { loadTextsCached, type TextMap } from "@/lib/ui/texts";
import { mainWidgetOf, type ScreenKey, type ScreenLayout } from "@/lib/ui/types";
import { ScreenRenderer, type WidgetMap } from "./ScreenRenderer";
import { StatusBar } from "./StatusBar";

const runPath = (id: string) => `/explore/run?id=${encodeURIComponent(id)}`;

/**
 * UI エディタで設定した配置で画面を描く。children には、その画面の中身（モンスター一覧など）を渡す。
 * チュートリアルが終わっていない・探索中のときは、そちらの画面へ案内する。
 */
export function GameScreen({
  screen,
  children,
  fill = false,
}: {
  screen: ScreenKey;
  children: React.ReactNode;
  /** true なら中身を表示領域の高さいっぱいにする（中身の中で、一覧などを独立してスクロールさせたいとき） */
  fill?: boolean;
}) {
  const { supabase, user } = useSession();
  const router = useRouter();
  const [ready, setReady] = useState<{ layout: ScreenLayout; cards: CardLayouts; icons: StatusIconMap; texts: TextMap } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: p, error } = await supabase
        .from("profiles")
        .select("tutorial_state, starter_chosen")
        .eq("id", user.id)
        .maybeSingle();
      // 読み込めないときに黙って先へ進まないよう、原因を表示する
      if (error) throw new Error(`プロフィールを読み込めませんでした: ${error.message}`);
      if (!p) throw new Error("プロフィールが見つかりません。ログインし直してください");
      if (p.tutorial_state === "pending") return router.replace("/welcome");
      if (screen !== "explore_run") {
        // 探索中（チュートリアルを含む）は、探索の画面から離れられない
        const { data: active } = await supabase
          .from("Expeditions")
          .select("id")
          .eq("owner_id", user.id)
          .eq("status", "exploring")
          .maybeSingle();
        if (active) return router.replace(runPath(active.id));
        if (!p.starter_chosen) return router.replace("/welcome/starter");
      }
      const [layout, battle, monster, icons, texts] = await Promise.all([
        loadScreenLayoutCached(supabase, screen),
        loadScreenLayoutCached(supabase, "card_battle"),
        loadScreenLayoutCached(supabase, "card_monster"),
        // アイコンが読めなくても、仮のアイコンで続ける
        loadStatusIconsCached(supabase).catch(() => ({})),
        // 文章も、読めなければ初期の文章で続ける
        loadTextsCached(supabase).catch(() => ({})),
      ]);
      if (alive) setReady({ layout, cards: { battle, monster }, icons, texts });
    })().catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [supabase, user.id, screen, router]);

  if (error) return <LoadError error={error} />;
  if (!ready) return <Loading />;

  const widgets: WidgetMap = {
    status_bar: <StatusBar />,
    [mainWidgetOf(screen)]: <div className={fill ? "h-full p-4" : "p-4"}>{children}</div>,
  };
  return (
    <CardLayoutProvider value={ready.cards}>
      <StatusIconProvider value={ready.icons}>
        <GameTextProvider value={ready.texts}>
          <ScreenRenderer layout={ready.layout} widgets={widgets} />
        </GameTextProvider>
      </StatusIconProvider>
    </CardLayoutProvider>
  );
}
