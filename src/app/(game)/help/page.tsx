"use client";

import { HelpBody } from "@/components/HelpBody";
import { GameScreen } from "@/components/stage/GameScreen";
import { Loaded, useLoad } from "@/lib/session";

/** ヘルプ: 管理画面の「ヘルプ」で編集した項目（チュートリアルのガイドを含む）。本文は Markdown */
function HelpContent() {
  const state = useLoad(async (supabase) => {
    const { data, error } = await supabase.from("Guide_Pages").select("key, title, body").eq("show_in_help", true).order("sort_order");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">ヘルプ</h1>
      <Loaded state={state}>
        {(guides) => (
          <>
            {guides.map((g) => (
              <details key={g.key} className="rounded-xl border border-black/10 p-4 open:bg-black/[0.03] dark:border-white/15 dark:open:bg-white/5">
                <summary className="cursor-pointer text-lg font-bold">{g.title}</summary>
                <div className="mt-2">
                  <HelpBody body={g.body} />
                </div>
              </details>
            ))}
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function HelpPage() {
  return (
    <GameScreen screen="help">
      <HelpContent />
    </GameScreen>
  );
}
