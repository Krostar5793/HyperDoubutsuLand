"use client";

import { Loaded, useLoad } from "@/lib/session";
import { loadAllLayouts } from "@/lib/ui/load";
import { UiEditor } from "./UiEditor";

export default function UiEditorPage() {
  // 保存のあとに読み直しても、エディタは最初に渡した値だけを使う（編集中の内容は消えない）
  const state = useLoad(async (supabase) => {
    const [layouts, { data: sample }] = await Promise.all([
      loadAllLayouts(supabase),
      // カードの見本に使う画像（図鑑で画像が登録されている種族があれば）
      supabase.from("Monster_Species").select("image_path").not("image_path", "is", null).limit(1).maybeSingle(),
    ]);
    return { layouts, sample: sample?.image_path ?? null };
  });
  return <Loaded state={state}>{(d) => <UiEditor initialLayouts={d.layouts} sampleImage={d.sample} />}</Loaded>;
}
