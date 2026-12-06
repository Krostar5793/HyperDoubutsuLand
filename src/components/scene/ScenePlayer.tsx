"use client";

import { useEffect, useMemo, useState } from "react";
import { StageOverlay } from "@/components/stage/StageOverlay";
import { fillText, type SceneData, type ScenePosition } from "@/lib/game/scenes";
import { publicImageUrl } from "@/lib/game/storage";

/** 1 文字ずつ出す速さ（ミリ秒） */
const CHAR_MS = 28;
const POSITIONS: ScenePosition[] = ["left", "center", "right"];
const X: Record<ScenePosition, string> = { left: "22%", center: "50%", right: "78%" };

type Slot = { imagePath: string; characterId: number | null };

/** i 行目までで、それぞれの位置に出ている立ち絵 */
function slotsAt(scene: SceneData, i: number): Partial<Record<ScenePosition, Slot>> {
  const slots: Partial<Record<ScenePosition, Slot>> = {};
  for (const l of scene.lines.slice(0, i + 1)) {
    if (!l.imagePath) continue;
    // 同じキャラクターが別の位置に移ったら、前の位置からは消す
    for (const p of POSITIONS) if (l.characterId !== null && slots[p]?.characterId === l.characterId) delete slots[p];
    slots[l.position] = { imagePath: l.imagePath, characterId: l.characterId };
  }
  return slots;
}

/**
 * シーンの中身（1280×720 の画面いっぱいに描く）。ゲーム画面と管理画面のプレビューで共通。
 *   クリック・Enter・スペースで次へ（文字を出している途中なら、全部出す）
 */
export function SceneView({
  scene,
  player,
  index,
  onNext,
  onSkip,
}: {
  scene: SceneData;
  player: string;
  index: number;
  onNext: () => void;
  onSkip?: () => void;
}) {
  const line = scene.lines[index];
  const text = line ? fillText(line.text, player) : "";
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    if (!text) return;
    const t = setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), CHAR_MS);
    return () => clearInterval(t);
  }, [text, index]);
  const done = shown >= text.length;
  const next = () => (done ? onNext() : setShown(text.length));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 入力欄で打っているときは進めない（管理画面のプレビューなど）
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(el.tagName))) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const slots = useMemo(() => slotsAt(scene, index), [scene, index]);
  // 話しているキャラクターの立ち絵を明るく、ほかは少し暗くする
  const speaking = POSITIONS.find((p) => line?.characterId != null && slots[p]?.characterId === line.characterId);

  return (
    <div className="absolute inset-0 cursor-pointer select-none overflow-hidden bg-black/35" onClick={next} role="dialog" aria-label={scene.name}>
      {POSITIONS.map((p) => {
        const s = slots[p];
        const url = s && publicImageUrl(s.imagePath);
        if (!url) return null;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${p}-${s.imagePath}`}
            src={url}
            alt=""
            draggable={false}
            className="scene-portrait pointer-events-none absolute bottom-[150px] max-h-[540px] max-w-[460px] -translate-x-1/2 object-contain drop-shadow-xl transition-[filter] duration-300"
            style={{ left: X[p], filter: speaking && speaking !== p ? "brightness(0.55)" : "none" }}
          />
        );
      })}
      <div className="absolute inset-x-8 bottom-6 h-[190px] rounded-2xl border-2 border-white/70 bg-neutral-900/85 px-8 pb-5 pt-7 text-white shadow-2xl">
        {line?.name && (
          <div className="absolute -top-5 left-6 rounded-lg bg-emerald-600 px-5 py-1.5 text-xl font-bold shadow">{fillText(line.name, player)}</div>
        )}
        <p className="whitespace-pre-wrap text-2xl leading-relaxed">{text.slice(0, shown)}</p>
        {done && <span className="absolute bottom-4 right-6 animate-bounce text-xl">▼</span>}
      </div>
      <div className="absolute right-8 top-6 flex items-center gap-3 text-sm">
        <span className="rounded bg-black/50 px-2 py-1 text-white/80">
          {index + 1} / {scene.lines.length}
        </span>
        {onSkip && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSkip();
            }}
            className="rounded bg-black/60 px-3 py-1 font-semibold text-white hover:bg-black/80"
          >
            スキップ ▶▶
          </button>
        )}
      </div>
    </div>
  );
}

/** シーンを画面全体に重ねて最後まで見せる。終わったら（スキップしても）onEnd */
export function ScenePlayer({ scene, player, onEnd }: { scene: SceneData; player: string; onEnd: () => void }) {
  const [index, setIndex] = useState(0);
  const empty = scene.lines.length === 0;
  useEffect(() => {
    if (empty) onEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty]);
  if (empty) return null;
  return (
    <StageOverlay zIndex={20}>
      <SceneView
        scene={scene}
        player={player}
        index={index}
        onNext={() => (index + 1 < scene.lines.length ? setIndex(index + 1) : onEnd())}
        onSkip={onEnd}
      />
    </StageOverlay>
  );
}
