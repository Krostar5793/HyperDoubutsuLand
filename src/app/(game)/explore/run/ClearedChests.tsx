"use client";

import { useEffect, useState } from "react";
import { useText } from "@/components/GameTexts";
import { TreasureChests } from "@/components/TreasureChests";
import { createClient } from "@/lib/supabase/client";

/** クリアした探索（探索スキップのまとめ周回では複数）で見つけた宝箱（未開封のもの）。開けずに閉じても、アイテム画面からあとで開けられる */
export function ClearedChests({ expeditionId }: { expeditionId: string | string[] }) {
  const key = (Array.isArray(expeditionId) ? expeditionId : [expeditionId]).join(",");
  const [ids, setIds] = useState<number[] | null>(null);
  const [special, setSpecial] = useState<number[]>([]);
  const t = useText();

  useEffect(() => {
    createClient()
      .from("Treasure_Chests")
      .select("id, special")
      .in("expedition_id", key.split(","))
      .eq("status", "unopened")
      .order("id")
      .then(({ data }) => {
        setIds((data ?? []).map((c) => c.id));
        setSpecial((data ?? []).filter((c) => c.special).map((c) => c.id));
      });
  }, [key]);

  if (!ids || ids.length === 0) return null;
  return (
    <div className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50/60 p-3 dark:bg-amber-950/30">
      <p className="font-bold text-amber-900 dark:text-amber-200">{t("chest.title", { count: ids.length })}</p>
      <TreasureChests chestIds={ids} special={special} />
      <p className="text-xs opacity-60">{t("chest.later")}</p>
    </div>
  );
}
