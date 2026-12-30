"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * UI エディタの「スクロール領域」。中身がはみ出しているときは、右端にスクロールバーを常に出す
 * （スマホではブラウザのスクロールバーが勝手に消えるので、自前で描く）。
 */
export function ScrollArea({ style, contentHeight, children }: { style: React.CSSProperties; contentHeight: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ top: number; height: number } | null>(null);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const { clientHeight: h, scrollHeight: total, scrollTop } = el;
    if (total <= h + 1) return setBar(null);
    const height = Math.max(24, (h * h) / total);
    setBar({ height, top: ((h - height) * scrollTop) / (total - h) });
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update, contentHeight]);

  return (
    <div style={style}>
      <div
        ref={ref}
        onScroll={update}
        className="h-full w-full overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="relative" style={{ height: contentHeight }}>
          {children}
        </div>
      </div>
      {bar && (
        <div className="pointer-events-none absolute top-1 right-0.5 bottom-1 w-1.5 rounded-full bg-black/10" aria-hidden>
          <div className="absolute right-0 left-0 rounded-full bg-black/45" style={{ top: bar.top, height: Math.min(bar.height, 9999) }} />
        </div>
      )}
    </div>
  );
}
