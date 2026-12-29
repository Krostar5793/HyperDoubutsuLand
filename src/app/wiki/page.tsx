"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EventBanners } from "@/components/EventBanners";
import { eventPath, loadOpenEvents, type EventRow } from "@/lib/game/events";
import {
  formatWikiDate,
  NO_CATEGORY,
  useWiki,
  type WikiPage,
} from "@/lib/wiki";

/** 攻略サイトのトップ: カテゴリごとの記事の一覧と検索 */
export default function WikiIndex() {
  const { supabase, isEditor, ready } = useWiki();
  const [pages, setPages] = useState<WikiPage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [events, setEvents] = useState<EventRow[]>([]);

  // 開催中のイベントのバナー（読めなくても記事の一覧は出す）
  useEffect(() => {
    loadOpenEvents(supabase).then(setEvents, () => setEvents([]));
  }, [supabase]);

  useEffect(() => {
    if (!ready) return;
    supabase
      .from("Wiki_Pages")
      .select(
        "id, title, category, body, sort_order, published, updated_by_name, updated_at",
      )
      .order("sort_order")
      .order("id")
      .then(({ data, error }) =>
        error ? setError(error.message) : setPages(data ?? []),
      );
  }, [supabase, ready, isEditor]);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!pages) return <p className="opacity-60">読み込み中…</p>;

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (p: WikiPage) =>
    words.every((w) =>
      `${p.title}\n${p.category}\n${p.body}`.toLowerCase().includes(w),
    );
  const shown = pages.filter(hit);
  const categories = [...new Set(shown.map((p) => p.category || NO_CATEGORY))];
  const recent = [...pages]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <EventBanners events={events} hrefOf={(e) => (e.wiki_page_id ? `/wiki/article?id=${e.wiki_page_id}` : eventPath(e.id))} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="記事を検索（タイトル・本文）"
        className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 dark:border-white/20 dark:bg-neutral-950"
      />
      {pages.length === 0 && (
        <p className="opacity-60">
          まだ記事がありません。
          {isEditor && "「＋ 記事を書く」から書き始めましょう。"}
        </p>
      )}
      {words.length > 0 && (
        <p className="text-sm opacity-70">
          「{q.trim()}」の検索結果: {shown.length} 件
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {categories.map((c) => (
          <section
            key={c}
            className="rounded-xl bg-white p-4 shadow-sm dark:bg-neutral-950"
          >
            <h2 className="mb-2 border-b border-black/10 pb-1 font-bold dark:border-white/15">
              {c}
            </h2>
            <ul className="space-y-1">
              {shown
                .filter((p) => (p.category || NO_CATEGORY) === c)
                .map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/wiki/article?id=${p.id}`}
                      className="text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {p.title}
                    </Link>
                    {!p.published && (
                      <span className="ml-2 rounded bg-amber-100 px-1 text-xs text-amber-800 dark:bg-amber-900 dark:text-amber-100">
                        下書き
                      </span>
                    )}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
      {words.length === 0 && recent.length > 0 && (
        <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-neutral-950">
          <h2 className="mb-2 font-bold">最近更新された記事</h2>
          <ul className="space-y-1 text-sm">
            {recent.map((p) => (
              <li key={p.id} className="flex flex-wrap gap-x-2">
                <span className="opacity-60">
                  {formatWikiDate(p.updated_at)}
                </span>
                <Link
                  href={`/wiki/article?id=${p.id}`}
                  className="text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
