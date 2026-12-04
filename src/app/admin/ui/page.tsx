"use client";

import { useState } from "react";
import { StatusIconProvider } from "@/components/card/StatusIcons";
import { Loaded, useLoad } from "@/lib/session";
import { loadAllLayouts } from "@/lib/ui/load";
import { loadStatusIcons } from "@/lib/ui/status-icons";
import { loadTexts } from "@/lib/ui/texts";
import { TextsEditor } from "./TextsEditor";
import { UiEditor } from "./UiEditor";

export default function UiEditorPage() {
  // 「画面の配置」と「テキスト」を切り替える（どちらも編集中の内容を消さないよう、隠すだけにする）
  const [mode, setMode] = useState<"layout" | "texts">("layout");
  // 保存のあとに読み直しても、エディタは最初に渡した値だけを使う（編集中の内容は消えない）
  const state = useLoad(async (supabase) => {
    const [layouts, icons, texts, { data: sample }] = await Promise.all([
      loadAllLayouts(supabase),
      loadStatusIcons(supabase).catch(() => ({})),
      loadTexts(supabase).catch(() => ({})),
      // カードの見本に使う画像（図鑑で画像が登録されている種族があれば）
      supabase.from("Monster_Species").select("image_path").not("image_path", "is", null).limit(1).maybeSingle(),
    ]);
    return { layouts, icons, texts, sample: sample?.image_path ?? null };
  });
  return (
    <Loaded state={state}>
      {(d) => (
        <StatusIconProvider value={d.icons}>
          <div className={mode === "layout" ? "" : "hidden"}>
            <UiEditor initialLayouts={d.layouts} sampleImage={d.sample} onOpenTexts={() => setMode("texts")} />
          </div>
          <div className={mode === "texts" ? "" : "hidden"}>
            <TextsEditor initial={d.texts} onBack={() => setMode("layout")} />
          </div>
        </StatusIconProvider>
      )}
    </Loaded>
  );
}
