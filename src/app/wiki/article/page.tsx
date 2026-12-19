"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { WikiMarkdown } from "@/components/wiki/WikiMarkdown";
import {
  formatWikiDate,
  NO_CATEGORY,
  useWiki,
  type WikiPage,
} from "@/lib/wiki";

function Article() {
  const id = Number(useSearchParams().get("id"));
  const { supabase, isEditor, ready } = useWiki();
  const [page, setPage] = useState<WikiPage | null | undefined>(undefined);

  useEffect(() => {
    if (!ready || !id) return;
    supabase
      .from("Wiki_Pages")
      .select(
        "id, title, category, body, sort_order, published, updated_by_name, updated_at",
      )
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => setPage(data));
  }, [supabase, ready, id, isEditor]);

  useEffect(() => {
    if (page) document.title = `${page.title} - ハイパーどうぶつランド 攻略`;
  }, [page]);

  if (!id || page === null)
    return (
      <p>
        記事が見つかりません。
        <Link href="/wiki" className="underline">
          記事の一覧へ
        </Link>
      </p>
    );
  if (page === undefined) return <p className="opacity-60">読み込み中…</p>;

  return (
    <article className="space-y-4 rounded-xl bg-white p-5 shadow-sm dark:bg-neutral-950">
      <div className="text-sm">
        <Link
          href="/wiki"
          className="text-emerald-700 hover:underline dark:text-emerald-400"
        >
          攻略トップ
        </Link>
        <span className="opacity-60"> ＞ {page.category || NO_CATEGORY}</span>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <h1 className="flex-1 text-3xl font-bold">{page.title}</h1>
        {isEditor && (
          <Link
            href={`/wiki/edit?id=${page.id}`}
            className="rounded-md border border-emerald-600 px-3 py-1 text-sm text-emerald-700 dark:text-emerald-400"
          >
            編集する
          </Link>
        )}
      </div>
      {!page.published && (
        <p className="rounded bg-amber-100 p-2 text-sm text-amber-800 dark:bg-amber-900 dark:text-amber-100">
          下書きです（編集者にだけ見えています）
        </p>
      )}
      <WikiMarkdown body={page.body} />
      <p className="border-t border-black/10 pt-2 text-right text-xs opacity-60 dark:border-white/15">
        最終更新: {formatWikiDate(page.updated_at)}
        {page.updated_by_name && `（${page.updated_by_name}）`}
      </p>
    </article>
  );
}

export default function ArticlePage() {
  return (
    <Suspense fallback={<p className="opacity-60">読み込み中…</p>}>
      <Article />
    </Suspense>
  );
}
