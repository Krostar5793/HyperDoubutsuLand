"use client";

import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * 攻略記事の本文（Markdown）を表示する。
 * HTML のタグはそのまま文字として出し（書き込みによる不正なスクリプトを防ぐ）、javascript: などのリンクも無効になる（react-markdown の標準）
 */
export function WikiMarkdown({ body }: { body: string }) {
  return (
    <div className="space-y-3 leading-relaxed break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => (
            <h2
              className="mt-6 border-b-2 border-emerald-600 pb-1 text-2xl font-bold"
              {...p}
            />
          ),
          h2: (p) => (
            <h3
              className="mt-5 border-l-4 border-emerald-600 pl-2 text-xl font-bold"
              {...p}
            />
          ),
          h3: (p) => <h4 className="mt-4 text-lg font-bold" {...p} />,
          h4: (p) => <h5 className="mt-3 font-bold" {...p} />,
          p: (p) => <p {...p} />,
          ul: (p) => <ul className="list-disc space-y-1 pl-6" {...p} />,
          ol: (p) => <ol className="list-decimal space-y-1 pl-6" {...p} />,
          blockquote: (p) => (
            <blockquote
              className="border-l-4 border-black/20 pl-3 opacity-80 dark:border-white/30"
              {...p}
            />
          ),
          hr: () => (
            <hr className="my-4 border-black/15 dark:border-white/20" />
          ),
          a: ({ href = "", children }) =>
            href.startsWith("/") ? (
              <Link
                href={href}
                className="text-emerald-700 underline dark:text-emerald-400"
              >
                {children}
              </Link>
            ) : (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-emerald-700 underline dark:text-emerald-400"
              >
                {children}
              </a>
            ),
          img: ({ src, alt }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={typeof src === "string" ? src : ""}
              alt={alt ?? ""}
              loading="lazy"
              className="my-2 max-h-[480px] max-w-full rounded-lg"
            />
          ),
          table: (p) => (
            <div className="overflow-x-auto">
              <table className="border-collapse text-sm" {...p} />
            </div>
          ),
          th: (p) => (
            <th
              className="border border-black/15 bg-black/5 px-2 py-1 text-left dark:border-white/20 dark:bg-white/10"
              {...p}
            />
          ),
          td: (p) => (
            <td
              className="border border-black/15 px-2 py-1 dark:border-white/20"
              {...p}
            />
          ),
          code: (p) => (
            <code
              className="rounded bg-black/5 px-1 font-mono text-sm dark:bg-white/10"
              {...p}
            />
          ),
          pre: (p) => (
            <pre
              className="overflow-x-auto rounded-lg bg-black/5 p-3 dark:bg-white/10"
              {...p}
            />
          ),
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}
