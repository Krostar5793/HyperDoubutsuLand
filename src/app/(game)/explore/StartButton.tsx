"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { expeditionPath, startExpeditionAction } from "./actions";

/** 探索に出発する（エリア一覧の「出発」と、リザルト画面の「もう一度挑戦」） */
export function StartButton({ areaId, label = "出発" }: { areaId: number; label?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="shrink-0 text-right">
      <button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await startExpeditionAction(areaId);
            if (res.error) setError(res.error);
            else router.push(expeditionPath(res.expeditionId!));
          })
        }
        className="rounded-md bg-emerald-600 px-4 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {label}
      </button>
      {error && <p className="mt-2 max-w-48 text-xs text-red-600">{error}</p>}
    </div>
  );
}
