"use client";

import { useEffect, useState } from "react";
import { useText } from "@/components/GameTexts";
import { TreasureChests } from "@/components/TreasureChests";
import { createClient } from "@/lib/supabase/client";

/** クリアした探索で見つけた宝箱（未開封のもの）。開けずに閉じても、アイテム画面からあとで開けられる */
export function ClearedChests({ expeditionId }: { expeditionId: string }) {
  const [ids, setIds] = useState<number[] | null>(null);
  const t = useText();

  useEffect(() => {
    createClient()
      .from("Treasure_Chests")
      .select("id")
      .eq("expedition_id", expeditionId)
      .eq("status", "unopened")
      .order("id")
      .then(({ data }) => setIds((data ?? []).map((c) => c.id)));
  }, [expeditionId]);

  if (!ids || ids.length === 0) return null;
  return (
    <div className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50/60 p-3 dark:bg-amber-950/30">
      <p className="font-bold text-amber-900 dark:text-amber-200">{t("chest.title", { count: ids.length })}</p>
      <TreasureChests chestIds={ids} />
      <p className="text-xs opacity-60">{t("chest.later")}</p>
    </div>
  );
}
