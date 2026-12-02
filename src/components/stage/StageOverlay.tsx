"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * 1280×720 の画面全体に重ねて表示する（戦闘画面・ガイドのウィンドウなど）。
 * どの表示領域の中から使っても、画面全体を覆う
 */
export function StageOverlay({ children, zIndex = 0 }: { children: React.ReactNode; zIndex?: number }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => setRoot(document.getElementById("stage-overlay")), []);
  if (!root) return null;
  return createPortal(
    <div className="pointer-events-auto absolute inset-0" style={{ zIndex }}>
      {children}
    </div>,
    root,
  );
}
