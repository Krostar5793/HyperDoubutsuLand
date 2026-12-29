"use client";

import Link from "next/link";
import { formatJst, formatPeriod, isEventAnnounced, timeLeft, type EventRow } from "@/lib/game/events";
import { publicImageUrl } from "@/lib/game/storage";

/**
 * 開催中・予告中のイベントのバナー（ホーム・攻略トップ）。画像がなければ名前を大きく出す。
 * hrefOf で、押したときに開く場所を決める（ホームはイベントページ、攻略は記事）
 */
export function EventBanners({ events, hrefOf }: { events: EventRow[]; hrefOf: (e: EventRow) => string | null }) {
  if (events.length === 0) return null;
  return (
    <section className="mx-auto max-w-2xl space-y-2" aria-label="開催中のイベント">
      {events.map((e) => {
        const href = hrefOf(e);
        const soon = isEventAnnounced(e);
        const url = publicImageUrl(e.banner_path);
        const body = (
          <>
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={e.name} className="block aspect-[4/1] w-full object-cover" />
            ) : (
              <div className="flex aspect-[4/1] w-full items-center justify-center bg-gradient-to-r from-rose-600 via-amber-500 to-rose-600 px-4 text-center text-2xl font-black tracking-wide text-white drop-shadow sm:text-3xl">
                {e.name}
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 bg-white/90 px-3 py-1.5 text-xs text-neutral-800 dark:bg-neutral-900/90 dark:text-neutral-100">
              <span className="font-semibold">
                {soon ? (
                  <span className="mr-1 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">開催予告</span>
                ) : (
                  <span className="mr-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">開催中</span>
                )}
                {e.summary || e.name}
              </span>
              <span className="opacity-70">
                {soon ? `${formatJst(e.starts_at)} 開始（${timeLeft(e.starts_at).replace("あと", "開始まであと")}）` : `${formatPeriod(e)}（${timeLeft(e.ends_at)}）`}
              </span>
            </div>
          </>
        );
        return (
          <div key={e.id} className={`overflow-hidden rounded-xl border-2 shadow-sm ${soon ? "border-sky-400" : "border-rose-400"}`}>
            {href ? (
              <Link href={href} className="block transition hover:brightness-105">
                {body}
              </Link>
            ) : (
              body
            )}
          </div>
        );
      })}
    </section>
  );
}
