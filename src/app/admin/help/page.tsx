"use client";

import { useState } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { HelpBody } from "@/components/HelpBody";
import { Loaded, notifyChanged, useLoad } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Page = { key: string | null; title: string; body: string; show_in_help: boolean };

/** チュートリアルでも使うガイド（消せない。文章はチュートリアルのシーンがないときの代わりにも出る） */
const TUTORIAL_KEYS = ["intro", "explore", "starter", "loot", "battle", "recruit", "party", "finish"];

const input = "w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

function HelpEditor({ initial }: { initial: Page[] }) {
  const [pages, setPages] = useState(initial);
  const [open, setOpen] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const set = (i: number, v: Partial<Page>) => setPages((list) => list.map((p, j) => (j === i ? { ...p, ...v } : p)));
  const move = (i: number, dir: -1 | 1) =>
    setPages((list) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      if (open === i) setOpen(j);
      else if (open === j) setOpen(i);
      return next;
    });

  const save = async () => {
    const empty = pages.findIndex((p) => !p.title.trim());
    if (empty >= 0) return setMessage({ text: `${empty + 1} 番目の項目の見出しを入れてください`, error: true });
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc("save_help_pages", { p_pages: pages as never });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: "ヘルプを保存しました" });
    notifyChanged();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={busy} className="rounded bg-emerald-600 px-4 py-1.5 font-semibold text-white disabled:opacity-50">
          ヘルプを保存
        </button>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />
          プレイヤーの見え方で表示
        </label>
        {message && <span className={`text-sm ${message.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-300"}`}>{message.text}</span>}
      </div>

      {preview ? (
        <div className="space-y-4 rounded-xl bg-white p-4 dark:bg-neutral-950">
          <h1 className="text-2xl font-bold">ヘルプ</h1>
          {pages
            .filter((p) => p.show_in_help)
            .map((p, i) => (
              <details key={i} open className="rounded-xl border border-black/10 p-4 dark:border-white/15">
                <summary className="cursor-pointer text-lg font-bold">{p.title}</summary>
                <div className="mt-2">
                  <HelpBody body={p.body} />
                </div>
              </details>
            ))}
        </div>
      ) : (
        <ul className="space-y-2">
          {pages.map((p, i) => {
            const tutorial = !!p.key && TUTORIAL_KEYS.includes(p.key);
            return (
              <li key={p.key ?? `new-${i}`} className="rounded-xl bg-white p-3 dark:bg-neutral-950">
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => setOpen(open === i ? null : i)} className="min-w-0 flex-1 text-left font-semibold">
                    {open === i ? "▼" : "▶"} {p.title || "（見出しなし）"}
                    {!p.show_in_help && <span className="ml-2 rounded bg-neutral-400 px-1.5 py-0.5 text-xs text-white">ヘルプに出さない</span>}
                    {tutorial && <span className="ml-2 rounded bg-sky-600 px-1.5 py-0.5 text-xs text-white">チュートリアルでも使う</span>}
                  </button>
                  <span className="flex gap-1">
                    <button onClick={() => move(i, -1)} className="px-1">↑</button>
                    <button onClick={() => move(i, 1)} className="px-1">↓</button>
                    {!tutorial && (
                      <button
                        onClick={() => {
                          if (!confirm(`「${p.title || "（見出しなし）"}」を消しますか？（「ヘルプを保存」で反映されます）`)) return;
                          setPages((list) => list.filter((_, j) => j !== i));
                          setOpen(null);
                        }}
                        className="px-1 text-red-600"
                      >
                        ✕
                      </button>
                    )}
                  </span>
                </div>
                {open === i && (
                  <div className="mt-2 grid gap-3 md:grid-cols-2">
                    <div className="space-y-2">
                      <label className="block space-y-1 text-sm">
                        <span className="font-semibold">見出し</span>
                        <input value={p.title} onChange={(e) => set(i, { title: e.target.value })} className={input} />
                      </label>
                      <label className="block space-y-1 text-sm">
                        <span className="font-semibold">本文（Markdown。改行はそのまま改行になります）</span>
                        <textarea value={p.body} onChange={(e) => set(i, { body: e.target.value })} rows={12} className={`${input} font-mono text-sm`} />
                      </label>
                      <label className="flex items-center gap-1 text-sm">
                        <input type="checkbox" checked={p.show_in_help} onChange={(e) => set(i, { show_in_help: e.target.checked })} />
                        ヘルプに出す
                      </label>
                      {tutorial && (
                        <p className="text-xs opacity-60">
                          このガイドはチュートリアルでも使います（消せません）。チュートリアル中に出る文章は「シーン」の「チュートリアル: {p.title}」で変えられます（シーンがないときだけ、この本文がそのまま出ます）。
                        </p>
                      )}
                    </div>
                    <div className="space-y-1 text-sm">
                      <span className="font-semibold">プレビュー</span>
                      <div className="rounded border border-black/10 p-3 dark:border-white/15">
                        <HelpBody body={p.body} />
                      </div>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!preview && (
        <button
          onClick={() => {
            setPages((list) => [...list, { key: null, title: "", body: "", show_in_help: true }]);
            setOpen(pages.length);
          }}
          className="rounded border border-black/20 px-3 py-1 text-sm dark:border-white/20"
        >
          ＋ 項目を足す
        </button>
      )}
      <p className="text-xs opacity-60">
        本文は攻略記事と同じ Markdown（「## 見出し」「**太字**」「- 箇条書き」「[文字](/explore)」など）が使えます。並び順はこの一覧の順です。保存するまでプレイヤーには反映されません。
      </p>
    </div>
  );
}

/** ヘルプのエディタ（管理者のみ） */
export default function HelpAdminPage() {
  const state = useLoad(async (supabase) => {
    const { data, error } = await supabase.from("Guide_Pages").select("key, title, body, show_in_help").order("sort_order");
    if (error) throw new Error(error.message);
    return (data ?? []) as Page[];
  });
  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="space-y-1 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="help" />
        <p className="text-sm opacity-70">ゲームの「ヘルプ」に出す項目を追加・編集・並べ替えできます。</p>
      </header>
      <Loaded state={state}>{(pages) => <HelpEditor initial={pages} />}</Loaded>
    </div>
  );
}
