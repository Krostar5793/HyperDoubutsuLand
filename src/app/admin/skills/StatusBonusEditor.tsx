"use client";

import { NumberInput } from "@/components/NumberInput";

type Bonus = { status_effect_id: number; percent: number };
type Named = { id: number; name: string };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/**
 * 特定の状態異常にかかっている相手へのダメージ倍率。
 * 当てはまるものが複数あれば掛け算。ステータスダウン（段階）は選べない
 */
export function StatusBonusEditor({ bonus, statuses, onChange }: { bonus: Bonus[]; statuses: Named[]; onChange: (b: Bonus[]) => void }) {
  const used = new Set(bonus.map((b) => b.status_effect_id));
  const free = statuses.filter((s) => !used.has(s.id));
  const update = (i: number, patch: Partial<Bonus>) => onChange(bonus.map((b, j) => (i === j ? { ...b, ...patch } : b)));

  return (
    <div className="col-span-2 space-y-1">
      <span className="font-semibold">状態異常の相手へのダメージ倍率</span>
      <p className="text-xs opacity-70">
        相手がその状態異常にかかっていれば、最終的なダメージに倍率をかけます（150% なら 1.5 倍。いくつも当てはまれば掛け算。1 ヒット 999 までは変わりません）。
      </p>
      {bonus.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1 text-sm">
          <select value={b.status_effect_id} onChange={(e) => update(i, { status_effect_id: Number(e.target.value) })} className={box}>
            {statuses
              .filter((s) => s.id === b.status_effect_id || !used.has(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
          </select>
          <span>の相手に</span>
          <NumberInput
            min={0}
            value={b.percent}
            onChange={(e) => update(i, { percent: Math.max(0, Number(e.target.value) || 0) })}
            className={`w-24 ${box}`}
          />
          <span>%</span>
          <button type="button" onClick={() => onChange(bonus.filter((_, j) => j !== i))} className="rounded px-2 py-1 text-xs hover:bg-black/10 dark:hover:bg-white/10">
            削除
          </button>
        </div>
      ))}
      {free.length > 0 && (
        <button
          type="button"
          onClick={() => onChange([...bonus, { status_effect_id: free[0].id, percent: 150 }])}
          className="rounded border border-black/20 px-2 py-1 text-xs hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
        >
          倍率を追加
        </button>
      )}
    </div>
  );
}
