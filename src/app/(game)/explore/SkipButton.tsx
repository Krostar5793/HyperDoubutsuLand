"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { expeditionPath, skipExpeditionAction } from "./actions";

/**
 * 探索スキップ（クリアしたことのあるエリアだけ）。探索スキップチケットを 1 枚使い、終わったらリザルト画面へ。
 * resume: スキップの途中で止まった探索の続き（チケットは使わない）
 */
export function SkipButton({ areaId, areaName, tickets, resume = false }: { areaId: number; areaName: string; tickets: number; resume?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const disabled = pending || (!resume && tickets < 1);
  return (
    <div className="shrink-0 text-right">
      <button
        disabled={disabled}
        title={!resume && tickets < 1 ? "探索スキップチケットを持っていません" : undefined}
        onClick={() => {
          if (!resume && !confirm(`探索スキップチケットを 1 枚使って「${areaName}」をスキップしますか？\n（戦闘はすべて勝ちになります。残り ${tickets} 枚）`)) return;
          setError(null);
          startTransition(async () => {
            const res = await skipExpeditionAction(areaId);
            if (res.error) setError(res.error);
            else router.push(expeditionPath(res.expeditionId!));
          });
        }}
        className="rounded-md border-2 border-violet-500 bg-violet-50 px-3 py-1.5 text-sm font-medium text-violet-900 hover:bg-violet-100 disabled:opacity-40 dark:bg-violet-950 dark:text-violet-100"
      >
        {pending ? "スキップ中…" : resume ? "スキップを再開" : `スキップ（${tickets}枚）`}
      </button>
      {error && <p className="mt-2 max-w-48 text-xs text-red-600">{error}</p>}
    </div>
  );
}
