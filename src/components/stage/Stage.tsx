"use client";

import { useEffect, useRef, useState } from "react";
import { STAGE } from "@/lib/ui/types";

/**
 * 1280×720 の画面を、ウィンドウに収まるように拡大・縮小して中央に表示する（余白は黒帯）。
 * ホーム画面から全画面で開いたときは、ノッチ・角の丸みなどにかからない範囲（safe-area）に収める。
 * スマホを縦向きで持っているときは、横向きにするよう案内する。
 */
export function Stage({ children }: { children: React.ReactNode }) {
  const [scale, setScale] = useState(0);
  const [portraitTouch, setPortraitTouch] = useState(false);
  /** safe-area を除いた、ステージを置ける範囲 */
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      const box = area.current?.getBoundingClientRect();
      const w = box?.width || window.innerWidth;
      const h = box?.height || window.innerHeight;
      setScale(Math.min(w / STAGE.width, h / STAGE.height));
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      setPortraitTouch(coarse && window.innerHeight > window.innerWidth);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    const ro =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (area.current) ro?.observe(area.current);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      ro?.disconnect();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-black"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingRight: "env(safe-area-inset-right)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
      }}
    >
      <div
        ref={area}
        className="flex h-full w-full items-center justify-center"
      >
        <div
          style={{
            width: STAGE.width * scale,
            height: STAGE.height * scale,
            visibility: scale ? "visible" : "hidden",
          }}
        >
          <div
            className="relative origin-top-left overflow-hidden bg-[var(--stage-bg)] text-[var(--stage-fg)]"
            style={{
              width: STAGE.width,
              height: STAGE.height,
              transform: `scale(${scale})`,
            }}
          >
            {children}
            {/* 戦闘やガイドのウィンドウなど、画面全体に重ねる表示の置き場所（StageOverlay） */}
            <div
              id="stage-overlay"
              className="pointer-events-none absolute inset-0 z-40"
            />
          </div>
        </div>
      </div>
      {portraitTouch && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center text-white">
          <div className="text-4xl" aria-hidden>
            ⟳
          </div>
          <p className="text-lg font-bold">端末を横向きにしてください</p>
          <p className="text-sm opacity-80">
            このゲームは横向きで遊ぶように作られています
          </p>
        </div>
      )}
    </div>
  );
}
