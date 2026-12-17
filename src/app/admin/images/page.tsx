"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { ImageOptimizer } from "./ImageOptimizer";

/** 画像の軽量化（管理者のみ）: 使われている画像を縮小・WebP にして差し替える */
export default function ImagesPage() {
  const state = useLoad(async (supabase) => {
    const { data, error } = await supabase.rpc("admin_image_usage");
    if (error) throw new Error(error.message);
    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="images" />
        </header>
        <ImageOptimizer
          images={(data ?? []).map((r) => ({
            path: r.path,
            bytes: r.bytes ?? null,
            uses: r.uses,
          }))}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
