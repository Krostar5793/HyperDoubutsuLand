"use client";

import { useEffect } from "react";
import { useText } from "@/components/GameTexts";
import type { AdvanceResult } from "@/lib/game/expedition";

export type RevealKind = "special_chest" | "monster_house" | "fishing" | "gathering" | "nothing";

/** 道を選んだ結果から、何に当たったか（当たったものが分からなければ null） */
export function revealKindOf(r: AdvanceResult): RevealKind | null {
  const e = r.event;
  if (e.type === "battle_start" && e.house) return "monster_house";
  if (e.type === "fishing") return "fishing";
  if (e.type === "route") return e.kind;
  if (e.type === "nothing") return "nothing";
  return null;
}

const STYLE: Record<RevealKind, { icon: string; box: string }> = {
  special_chest: { icon: "🎁", box: "border-fuchsia-400 bg-fuchsia-50 text-fuchsia-900 dark:bg-fuchsia-950/60 dark:text-fuchsia-100" },
  monster_house: { icon: "👹", box: "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-100" },
  fishing: { icon: "🎣", box: "border-sky-400 bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100" },
  gathering: { icon: "🌿", box: "border-emerald-400 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100" },
  nothing: { icon: "…", box: "border-black/20 bg-black/5 text-black/70 dark:border-white/20 dark:bg-white/5 dark:text-white/70" },
};

/** 何に当たったかを見せる時間（ミリ秒）。タップで先に進める */
export const REVEAL_MS = 1600;

/** 道を選んだ直後に「何に当たったか」を大きく見せる */
export function RouteReveal({ kind, route, onDone }: { kind: RevealKind; route: string; onDone: () => void }) {
  const t = useText();
  useEffect(() => {
    const timer = setTimeout(onDone, REVEAL_MS);
    return () => clearTimeout(timer);
  }, [onDone]);
  const s = STYLE[kind];
  return (
    <button onClick={onDone} className={`block w-full rounded-xl border-2 px-4 py-6 text-center ${s.box}`}>
      <span className="block text-xs opacity-70">{t("reveal.route", { route })}</span>
      <span className="fx-pop-in mt-1 text-4xl" aria-hidden>
        {s.icon}
      </span>
      <span className="mt-1 block text-xl font-black">{t(`reveal.${kind}`)}</span>
    </button>
  );
}
