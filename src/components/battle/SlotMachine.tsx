"use client";

import { useEffect, useRef, useState } from "react";
import { publicImageUrl } from "@/lib/game/storage";
import { matchedSymbol, reelOffset, reelPosition, reelStrip, slotSpeed, symbolCounts, type GambleMods, type GambleSpec } from "@/lib/game/gamble";

const CELL = 56;

/**
 * スロットの目押し。リールは戦闘の種で決まった並びで回り、「ストップ」かリールのタップで左から 1 本ずつ止める。
 * 止めた時刻（回し始めてからのミリ秒）をサーバーに送り、サーバーが同じ計算で絵柄を決める
 */
export function SlotMachine({
  spec,
  skillId,
  seed,
  turn,
  actor,
  mods,
  onDone,
  onCancel,
}: {
  spec: Extract<GambleSpec, { kind: "slot" }>;
  skillId: number;
  seed: number;
  turn: number;
  actor: string;
  mods?: GambleMods;
  onDone: (stops: number[]) => void;
  onCancel: () => void;
}) {
  const counts = symbolCounts(skillId, spec.symbols, mods);
  const speed = slotSpeed(skillId, spec.speed, mods);
  const strips = Array.from({ length: spec.reels }, (_, r) => reelStrip(seed, skillId, r, counts));
  const offsets = strips.map((st, r) => reelOffset(seed, turn, actor, r, st.length));
  const [now, setNow] = useState(0);
  const [stops, setStops] = useState<number[]>([]);
  const start = useRef<number | null>(null);
  const done = stops.length >= spec.reels;
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (done) return;
    let raf = 0;
    const tick = (ts: number) => {
      start.current ??= ts;
      setNow(ts - start.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  // 全部止めたら、少し見せてから決定
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => onDoneRef.current(stops), 900);
    return () => clearTimeout(t);
  }, [done, stops]);

  const stop = () => {
    if (done || start.current === null) return;
    const t = Math.max(stops[stops.length - 1] ?? 0, Math.round(performance.now() - start.current));
    setStops([...stops, t]);
  };

  const symbolOf = (id: number) => spec.symbols.find((s) => s.id === id);
  const result = strips.map((st, r) => (st.length && stops[r] !== undefined ? st[Math.floor(reelPosition(offsets[r], speed, stops[r], st.length))] : null));
  const matched = done ? matchedSymbol(result as number[]) : null;

  if (strips.every((st) => st.length === 0)) {
    return (
      <div className="space-y-2">
        <p className="rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          このスロットのリールには絵柄がありません（特技エディタで絵柄を足してください）。使うといつも外れになります。
        </p>
        <div className="flex items-center gap-2">
          <button onClick={() => onDoneRef.current([])} className="flex-1 rounded-md bg-fuchsia-600 px-3 py-2 font-bold text-white">
            そのまま使う
          </button>
          <button onClick={onCancel} className="text-sm underline">
            戻る
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-center gap-1.5 rounded-lg bg-neutral-900 p-2" onPointerDown={stop}>
        {strips.map((st, r) => {
          const stopped = stops[r] !== undefined;
          const p = st.length ? reelPosition(offsets[r], speed, stopped ? stops[r] : now, st.length) : 0;
          const i = Math.floor(p);
          // 止まったリールは真ん中にそろえる。回っている間は、絵柄が真ん中を通り過ぎるように少しずらす
          const frac = stopped ? 0 : p - i - 0.5;
          return (
            <div
              key={r}
              className={`relative overflow-hidden rounded bg-white dark:bg-neutral-100 ${stopped ? "" : "cursor-pointer"} ${done && matched !== null ? "ring-2 ring-amber-400" : ""}`}
              style={{ width: CELL, height: CELL * 3 }}
            >
              {st.length > 0 &&
                [-2, -1, 0, 1, 2].map((d) => {
                  const sym = symbolOf(st[(((i - d) % st.length) + st.length) % st.length]);
                  return (
                    <div
                      key={d}
                      className="absolute left-0 flex w-full items-center justify-center text-2xl font-black"
                      style={{ height: CELL, top: CELL * (1 + d) + frac * CELL, color: sym?.color ?? "#111" }}
                    >
                      {sym?.imagePath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={publicImageUrl(sym.imagePath)!} alt={sym.label} draggable={false} className="pointer-events-none object-contain" style={{ width: CELL - 8, height: CELL - 8 }} />
                      ) : (
                        (sym?.label ?? "？")
                      )}
                    </div>
                  );
                })}
              <div className="pointer-events-none absolute inset-x-0 border-y-2 border-red-500/70" style={{ top: CELL - 1, height: CELL + 2 }} />
            </div>
          );
        })}
      </div>
      {done ? (
        <p className={`text-center font-bold ${matched !== null ? "text-amber-600" : "opacity-70"}`}>
          {matched !== null ? `${symbolOf(matched)?.name ?? ""}が揃った！` : "揃わなかった…"}
        </p>
      ) : (
        <div className="flex items-center gap-2">
          <button onClick={stop} className="flex-1 rounded-md bg-fuchsia-600 px-3 py-3 text-lg font-bold text-white active:scale-95">
            ストップ（{stops.length + 1}/{spec.reels}）
          </button>
          {stops.length === 0 && (
            <button onClick={onCancel} className="text-sm underline">
              戻る
            </button>
          )}
        </div>
      )}
      <p className="text-xs opacity-60">
        揃う絵柄: {spec.symbols.map((s) => `${s.label === s.name ? s.label : `${s.label} ${s.name}`}${s.skillId ? "" : "（何も起きない）"}`).join("・")}
      </p>
    </div>
  );
}
