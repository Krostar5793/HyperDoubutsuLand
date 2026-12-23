"use client";

export type SortDir = "asc" | "desc";

/** 並べ替えの昇順・降順を切り替えるボタン（押すたびに入れ替わる） */
export function SortDirButton({ dir, onChange, className = "" }: { dir: SortDir; onChange: (dir: SortDir) => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(dir === "asc" ? "desc" : "asc")}
      title="昇順・降順を切り替える"
      aria-label={dir === "asc" ? "昇順（押すと降順）" : "降順（押すと昇順）"}
      className={`shrink-0 rounded border border-black/20 bg-white px-2 py-1 text-sm tabular-nums dark:border-white/20 dark:bg-neutral-900 ${className}`}
    >
      {dir === "asc" ? "▲ 昇順" : "▼ 降順"}
    </button>
  );
}
