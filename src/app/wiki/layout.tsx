"use client";

import Link from "next/link";
import { useWiki, WikiProvider } from "@/lib/wiki";

function WikiHeader() {
  const { userId, isEditor } = useWiki();
  return (
    <header className="sticky top-0 z-10 border-b border-black/10 bg-emerald-700 text-white dark:border-white/15">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <Link href="/wiki" className="text-lg font-bold">
          ハイパーどうぶつランド 攻略
        </Link>
        <nav className="ml-auto flex items-center gap-4 text-sm">
          {isEditor && (
            <Link
              href="/wiki/edit"
              className="rounded bg-white/15 px-2 py-1 font-semibold hover:bg-white/25"
            >
              ＋ 記事を書く
            </Link>
          )}
          <Link href={userId ? "/" : "/login"} className="underline">
            {userId ? "ゲームに戻る" : "ゲームをはじめる"}
          </Link>
        </nav>
      </div>
    </header>
  );
}

/** 攻略サイト: ログインしていなくても読める */
export default function WikiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WikiProvider>
      <div className="min-h-screen bg-neutral-50 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <WikiHeader />
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
      </div>
    </WikiProvider>
  );
}
