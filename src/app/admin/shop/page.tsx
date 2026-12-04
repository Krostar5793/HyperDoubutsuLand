"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { ShopEditor } from "./ShopEditor";

/** ショップエディタ（管理者のみ）: 売る品と値段、アイテム・装備の売値 */
export default function ShopAdminPage() {
  const state = useLoad(async (supabase) => {
    const [{ data: listing }, { data: items }, { data: equipments }] = await Promise.all([
      supabase.from("Shop_Items").select("item_id, equipment_id, price").order("sort_order"),
      supabase.from("Items").select("id, name, sell_price").order("id"),
      supabase.from("Equipments").select("id, name, slot, sell_price").order("id"),
    ]);
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="shop" />
          <p className="text-sm opacity-70">ショップで売る品と値段（ペリーカ）、プレイヤーが売るときの値段を設定します。</p>
        </header>
        <ShopEditor listing={listing ?? []} items={items ?? []} equipments={equipments ?? []} />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
