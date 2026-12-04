"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { loadSizeRules, PARTY_SIZE_LIMIT } from "@/lib/game/size";
import { Loaded, useLoad } from "@/lib/session";
import { SizeRulesEditor } from "./SizeRulesEditor";

/** サイズエディタ（管理者のみ）: サイズごとの特技の枠の数とステータスの倍率 */
export default function SizesPage() {
  const state = useLoad(async (supabase) => {
    const [rules, { data: species }] = await Promise.all([
      loadSizeRules(supabase),
      supabase.from("Monster_Species").select("id, name, size").order("id"),
    ]);
    const speciesBySize: Record<number, string[]> = {};
    for (const s of species ?? []) (speciesBySize[Math.max(1, s.size ?? 1)] ??= []).push(s.name);
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="sizes" />
          <p className="text-sm opacity-70">
            サイズのぶん編成の枠を使います（バトル・スタンバイそれぞれ合計 {PARTY_SIZE_LIMIT} まで）。種族のサイズは「図鑑」で設定します。
          </p>
        </header>
        <SizeRulesEditor rules={[...rules.values()].sort((a, b) => a.size - b.size)} speciesBySize={speciesBySize} />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
