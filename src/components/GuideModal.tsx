"use client";

import { ScreenRenderer } from "@/components/stage/ScreenRenderer";
import { StageOverlay } from "@/components/stage/StageOverlay";
import { defaultLayout, type ScreenLayout } from "@/lib/ui/types";

export type Guide = { key: string; title: string; body: string };

/** ガイドのウィンドウの中身（ゲーム画面と UI エディタのプレビューで共通） */
export function GuideWindowBody({
  guide,
  onClose,
  buttonLabel = "次へ",
}: {
  guide: Guide;
  onClose?: () => void;
  buttonLabel?: string;
}) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="guide-title" className="flex h-full flex-col">
      <div className="text-[0.7em] font-semibold opacity-70">ガイド</div>
      <h2 id="guide-title" className="text-[1.2em] font-bold">
        {guide.title}
      </h2>
      <p className="mt-2 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap leading-relaxed">{guide.body}</p>
      <div className="mt-2 text-right">
        <button autoFocus onClick={onClose} className="rounded-md bg-emerald-600 px-6 py-2 text-[0.9em] font-semibold text-white hover:bg-emerald-700">
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}

/** ガイドのウィンドウ。画面全体に重ねて、UI エディタの「ガイドのウィンドウ」の配置で表示する */
export function GuideModal({
  guide,
  onClose,
  buttonLabel = "次へ",
  layout = defaultLayout("guide_window"),
}: {
  guide: Guide;
  onClose: () => void;
  buttonLabel?: string;
  layout?: ScreenLayout;
}) {
  return (
    <StageOverlay zIndex={10}>
      <ScreenRenderer layout={layout} widgets={{ guide_window: <GuideWindowBody guide={guide} onClose={onClose} buttonLabel={buttonLabel} /> }} />
    </StageOverlay>
  );
}
