"use client";

import Link from "next/link";
import { AdminNav } from "@/components/admin/AdminNav";
import { WikiEditors } from "./WikiEditors";

/** 攻略の編集者（管理者のみ）: 攻略記事を書けるプレイヤーを決める */
export default function WikiEditorsPage() {
  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="wikiEditors" />
        <p className="text-sm opacity-70">
          ここで選んだプレイヤーは、
          <Link href="/wiki" className="underline">
            攻略サイト
          </Link>
          の記事を書く・直す・消すことができます（管理者は最初から編集できます）。
        </p>
      </header>
      <WikiEditors />
    </div>
  );
}
