"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Hatched = { species_id: number; level: number; monster_id: string; in_storage: boolean };

/** モンスターのタマゴを孵化する（hatch_egg）。生まれたモンスターを表示する */
export function HatchButton({ itemId }: { itemId: number }) {
  const [result, setResult] = useState<{ text: string; note?: string; error?: boolean } | null>(null);
  const close = () => {
    setResult(null);
    notifyChanged();
  };
  const [pending, startTransition] = useTransition();
  return (
    <div className="shrink-0 text-right">
      <button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const supabase = createClient();
            const { data, error } = await supabase.rpc("hatch_egg", { p_item_id: itemId });
            if (error) return setResult({ text: error.message, error: true });
            const born = data as unknown as Hatched;
            const { data: sp } = await supabase.from("Monster_Species").select("name, rank").eq("id", born.species_id).maybeSingle();
            // 一覧の読み直し（notifyChanged）は、結果を閉じてから（最後の 1 個だとこの行ごと消えるため）
            setResult({
              text: `${sp?.name ?? "モンスター"}（ランク ${sp?.rank ?? "?"}）Lv${born.level} が生まれた！`,
              note: born.in_storage ? "ボックスがいっぱいなので預かり所に送りました" : undefined,
            });
          })
        }
        className="rounded-md border border-pink-500 bg-pink-50 px-3 py-1.5 text-sm font-medium text-pink-800 hover:bg-pink-100 disabled:opacity-50 dark:bg-pink-950 dark:text-pink-200"
      >
        {pending ? "孵化中…" : "孵化する"}
      </button>
      {result?.error && <p className="mt-1 max-w-64 text-xs text-red-600">{result.text}</p>}
      {result && !result.error && (
        <div role="dialog" aria-label="孵化の結果" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={close}>
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 text-center shadow-xl dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
            <p className="text-4xl" aria-hidden>
              🥚✨
            </p>
            <p className="text-lg font-bold text-pink-700 dark:text-pink-300">{result.text}</p>
            {result.note && <p className="text-sm opacity-70">{result.note}</p>}
            <div className="flex justify-center gap-2">
              <button onClick={close} className="rounded-md bg-pink-600 px-4 py-2 font-medium text-white">
                OK
              </button>
              <Link href="/monsters" onClick={() => notifyChanged()} className="rounded-md border border-black/20 px-4 py-2 dark:border-white/20">
                モンスターを見る
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
