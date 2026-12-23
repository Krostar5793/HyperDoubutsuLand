"use client";

import { NumberInput } from "@/components/NumberInput";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { expeditionPath, skipExpeditionAction } from "./actions";

/** 1 回にまとめて周回できる回数の上限 */
export const MAX_SKIP_RUNS = 50;

/**
 * 探索スキップ（クリアしたことのあるエリアだけ）。探索スキップチケットを 1 周 1 枚使い、
 * 指定した回数ぶん続けて周回して、終わったらまとめたリザルト画面へ。
 * 1 周ずつサーバーに頼むので、途中で失敗しても、それまでの周回の結果は受け取れる。
 * resume: スキップの途中で止まった探索の続き（チケットは使わない。1 周だけ）
 */
export function SkipButton({ areaId, areaName, tickets, resume = false }: { areaId: number; areaName: string; tickets: number; resume?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const max = Math.min(tickets, MAX_SKIP_RUNS);
  const [count, setCount] = useState(1);
  const runs = resume ? 1 : Math.max(1, Math.min(count, max));
  const disabled = !!progress || (!resume && tickets < 1);

  const start = async () => {
    if (!resume && !confirm(`探索スキップチケットを ${runs} 枚使って「${areaName}」を ${runs} 周スキップしますか？\n（戦闘はすべて勝ちになります。残り ${tickets} 枚）`)) return;
    setError(null);
    const ids: string[] = [];
    let failed: string | null = null;
    for (let i = 0; i < runs; i++) {
      setProgress({ done: i, total: runs });
      const res = await skipExpeditionAction(areaId);
      if (res.error) {
        failed = res.error;
        break;
      }
      ids.push(res.expeditionId!);
    }
    setProgress(null);
    if (failed && !ids.length) {
      setError(failed);
      return;
    }
    if (failed) alert(`${ids.length} 周したところで止まりました: ${failed}`);
    router.push(expeditionPath(ids));
  };

  return (
    <div className="shrink-0 text-right">
      <div className="flex items-center justify-end gap-1.5">
        {!resume && max > 1 && (
          <label className="flex items-center gap-1 text-xs">
            <NumberInput
              min={1}
              max={max}
              value={count}
              disabled={disabled}
              onChange={(e) => setCount(Math.max(1, Math.min(max, Math.floor(Number(e.target.value) || 1))))}
              aria-label={`${areaName}をスキップする回数`}
              className="w-14 rounded border border-black/20 bg-white px-1.5 py-1 text-right tabular-nums dark:border-white/20 dark:bg-black/30"
            />
            周
          </label>
        )}
        <button
          disabled={disabled}
          title={!resume && tickets < 1 ? "探索スキップチケットを持っていません" : undefined}
          onClick={start}
          className="rounded-md border-2 border-violet-500 bg-violet-50 px-3 py-1.5 text-sm font-medium text-violet-900 hover:bg-violet-100 disabled:opacity-40 dark:bg-violet-950 dark:text-violet-100"
        >
          {progress
            ? `スキップ中… ${progress.done}/${progress.total}`
            : resume
              ? "スキップを再開"
              : `スキップ（チケット ${tickets} 枚）`}
        </button>
      </div>
      {error && <p className="mt-2 max-w-60 text-xs text-red-600">{error}</p>}
    </div>
  );
}
