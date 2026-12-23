"use client";

import { NumberInput } from "@/components/NumberInput";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { WikiMarkdown } from "@/components/wiki/WikiMarkdown";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { publicImageUrl } from "@/lib/game/storage";
import { useWiki } from "@/lib/wiki";

type Draft = {
  title: string;
  category: string;
  body: string;
  sort_order: number;
  published: boolean;
};
const EMPTY: Draft = {
  title: "",
  category: "",
  body: "",
  sort_order: 0,
  published: true,
};
const box =
  "w-full rounded-md border border-black/15 bg-white px-3 py-2 dark:border-white/20 dark:bg-neutral-950";

const HELP = `# 大見出し　## 中見出し　### 小見出し
**太字**　*斜体*　~~取り消し線~~
- 箇条書き　1. 番号付き
[リンクの文字](https://example.com)　記事へのリンク: [文字](/wiki/article?id=記事の番号)
| 表 | の | 見出し |
|---|---|---|
| 1 | 2 | 3 |
> 引用　--- 区切り線　画像は「画像を入れる」か、本文に貼り付け（Ctrl+V）`;

function Editor() {
  const id = Number(useSearchParams().get("id")) || null;
  const router = useRouter();
  const { supabase, isEditor, ready } = useWiki();
  const [draft, setDraft] = useState<Draft | null>(id ? null : EMPTY);
  const [categories, setCategories] = useState<string[]>([]);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!ready || !isEditor) return;
    supabase
      .from("Wiki_Pages")
      .select("category")
      .then(({ data }) =>
        setCategories([
          ...new Set((data ?? []).map((r) => r.category).filter(Boolean)),
        ]),
      );
    if (id)
      supabase
        .from("Wiki_Pages")
        .select("title, category, body, sort_order, published")
        .eq("id", id)
        .maybeSingle()
        .then(({ data }) => setDraft(data ?? EMPTY));
  }, [supabase, ready, isEditor, id]);

  if (!ready) return <p className="opacity-60">読み込み中…</p>;
  if (!isEditor)
    return (
      <p>
        攻略記事を編集できるのは、管理者が「攻略の編集者」にしたプレイヤーだけです。
        <Link href="/wiki" className="underline">
          記事の一覧へ
        </Link>
      </p>
    );
  if (!draft) return <p className="opacity-60">読み込み中…</p>;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  /** カーソルの位置に文字を入れる */
  const insert = (text: string) => {
    const el = area.current;
    setDraft((d) => {
      if (!d) return d;
      const at = el ? el.selectionStart : d.body.length;
      return { ...d, body: d.body.slice(0, at) + text + d.body.slice(at) };
    });
  };

  const uploadImages = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setBusy(true);
    setMessage(null);
    try {
      for (const file of images) {
        const img = await compressImage(file, IMAGE_MAX_SIDE.wiki);
        const path = `wiki/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${img.ext}`;
        const { error } = await supabase.storage
          .from("Images")
          .upload(path, img.blob, {
            cacheControl: "3600",
            upsert: false,
            contentType: img.type || undefined,
          });
        if (error) throw new Error(error.message);
        insert(`\n![](${publicImageUrl(path)})\n`);
      }
    } catch (e) {
      setMessage({
        text: `画像を上げられませんでした: ${e instanceof Error ? e.message : String(e)}`,
        error: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft.title.trim())
      return setMessage({ text: "タイトルを入れてください", error: true });
    setBusy(true);
    setMessage(null);
    const row = {
      title: draft.title.trim(),
      category: draft.category.trim(),
      body: draft.body,
      sort_order: draft.sort_order,
      published: draft.published,
    };
    const res = id
      ? await supabase
          .from("Wiki_Pages")
          .update(row)
          .eq("id", id)
          .select("id")
          .single()
      : await supabase.from("Wiki_Pages").insert(row).select("id").single();
    setBusy(false);
    if (res.error) return setMessage({ text: res.error.message, error: true });
    router.push(`/wiki/article?id=${res.data.id}`);
  };

  const remove = async () => {
    if (!id || !confirm(`「${draft.title}」を消しますか？（元に戻せません）`))
      return;
    setBusy(true);
    const { error } = await supabase.from("Wiki_Pages").delete().eq("id", id);
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    router.push("/wiki");
  };

  return (
    <div className="space-y-3 rounded-xl bg-white p-5 shadow-sm dark:bg-neutral-950">
      <h1 className="text-xl font-bold">{id ? "記事を編集" : "新しい記事"}</h1>
      {message && (
        <p
          className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800"}`}
        >
          {message.text}
        </p>
      )}
      <label className="block space-y-1">
        <span className="text-sm font-semibold">タイトル</span>
        <input
          value={draft.title}
          onChange={(e) => set("title", e.target.value)}
          maxLength={100}
          className={box}
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="flex-1 space-y-1">
          <span className="text-sm font-semibold">
            カテゴリ（同じカテゴリの記事がトップでまとまる）
          </span>
          <input
            value={draft.category}
            onChange={(e) => set("category", e.target.value)}
            list="wiki-categories"
            maxLength={50}
            placeholder="例: 序盤の進め方"
            className={box}
          />
          <datalist id="wiki-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="w-32 space-y-1">
          <span className="text-sm font-semibold">並び順（小さい順）</span>
          <NumberInput
            value={draft.sort_order}
            onChange={(e) =>
              set("sort_order", Math.trunc(Number(e.target.value) || 0))
            }
            className={box}
          />
        </label>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("edit")}
          className={`rounded-md px-3 py-1 text-sm ${tab === "edit" ? "bg-emerald-600 text-white" : "border border-black/15 dark:border-white/20"}`}
        >
          本文
        </button>
        <button
          type="button"
          onClick={() => setTab("preview")}
          className={`rounded-md px-3 py-1 text-sm ${tab === "preview" ? "bg-emerald-600 text-white" : "border border-black/15 dark:border-white/20"}`}
        >
          プレビュー
        </button>
        <label
          className={`ml-auto cursor-pointer rounded-md border border-emerald-600 px-3 py-1 text-sm text-emerald-700 dark:text-emerald-400 ${busy ? "opacity-50" : ""}`}
        >
          {busy ? "処理中…" : "画像を入れる"}
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              uploadImages([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {tab === "edit" ? (
        <textarea
          ref={area}
          value={draft.body}
          onChange={(e) => set("body", e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files];
            if (files.some((f) => f.type.startsWith("image/"))) {
              e.preventDefault();
              uploadImages(files);
            }
          }}
          rows={22}
          placeholder="本文（Markdown で書けます）"
          className={`${box} font-mono text-sm leading-relaxed`}
        />
      ) : (
        <div className="min-h-64 rounded-md border border-black/15 p-3 dark:border-white/20">
          {draft.body.trim() ? (
            <WikiMarkdown body={draft.body} />
          ) : (
            <p className="opacity-50">本文がありません</p>
          )}
        </div>
      )}
      <details className="text-xs opacity-80">
        <summary className="cursor-pointer">書き方（Markdown）</summary>
        <pre className="mt-1 whitespace-pre-wrap rounded bg-black/5 p-2 dark:bg-white/10">
          {HELP}
        </pre>
      </details>
      <div className="flex flex-wrap items-center gap-3 border-t border-black/10 pt-3 dark:border-white/15">
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={draft.published}
            onChange={(e) => set("published", e.target.checked)}
          />
          公開する（外すと下書き。編集者にだけ見える）
        </label>
        <button
          onClick={save}
          disabled={busy}
          className="ml-auto rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
        >
          保存する
        </button>
        <Link
          href={id ? `/wiki/article?id=${id}` : "/wiki"}
          className="text-sm underline"
        >
          やめる
        </Link>
        {id && (
          <button
            onClick={remove}
            disabled={busy}
            className="rounded-md border border-red-500 px-3 py-2 text-sm text-red-600"
          >
            記事を消す
          </button>
        )}
      </div>
    </div>
  );
}

export default function WikiEditPage() {
  return (
    <Suspense fallback={<p className="opacity-60">読み込み中…</p>}>
      <Editor />
    </Suspense>
  );
}
