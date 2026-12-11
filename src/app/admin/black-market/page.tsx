"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { BlackMarketEditor, type Listing } from "./BlackMarketEditor";

/** これから 7 日分の日付（闇市の「今日」から） */
function nextDays(today: string, n: number) {
  const base = new Date(`${today}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(base.getTime() + i * 86_400_000).toISOString().slice(0, 10));
}

/** 闇市エディタ（管理者のみ）: 日替わりの品の候補・1 日に並ぶ数と、これから 7 日の並び */
export default function BlackMarketAdminPage() {
  const state = useLoad(async (supabase) => {
    const [listing, settings, items, equipments, species, today] = await Promise.all([
      supabase.from("Black_Market_Items").select("id, item_id, equipment_id, species_id, monster_level, price, weekdays, fixed, weight, daily_limit").order("sort_order"),
      supabase.from("Black_Market_Settings").select("slots").maybeSingle(),
      supabase.from("Items").select("id, name").order("id"),
      supabase.from("Equipments").select("id, name").order("id"),
      supabase.from("Monster_Species").select("id, name, rank").order("id"),
      supabase.rpc("black_market_today"),
    ]);
    for (const r of [listing, settings, items, equipments, species, today]) if (r.error) throw new Error(r.error.message);
    const day = (today.data as { day: string }).day;
    // これから 7 日の並び（保存してある内容で）
    const preview = await Promise.all(
      nextDays(day, 7).map(async (d) => {
        const { data, error } = await supabase.rpc("black_market_lineup", { p_day: d });
        if (error) throw new Error(error.message);
        return { day: d, ids: (data ?? []).map((r) => r.listing_id) };
      }),
    );
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="blackMarket" />
          <p className="text-sm opacity-70">闇市に並ぶ品の候補を設定します。毎朝 6 時（日本時間）に、曜日と抽選で選ばれた品に入れ替わります（全員同じ）。</p>
        </header>
        <BlackMarketEditor
          listing={(listing.data ?? []) as Listing[]}
          slots={settings.data?.slots ?? 4}
          items={items.data ?? []}
          equipments={equipments.data ?? []}
          species={(species.data ?? []).map((s) => ({ id: s.id, name: s.rank ? `${s.name}（${s.rank}）` : s.name }))}
          preview={preview}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
