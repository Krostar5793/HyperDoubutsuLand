"use client";

import { useState } from "react";
import {
  compressImage,
  IMAGE_MAX_SIDE,
  maxSideOfPath,
} from "@/lib/image-compress";
import { clearMasterCache } from "@/lib/master-cache";
import { publicImageUrl } from "@/lib/game/storage";
import { createClient } from "@/lib/supabase/client";

export type UsedImage = { path: string; bytes: number | null; uses: number };
type Result = { after: number | null; newPath?: string; note: string };

/** この大きさ（バイト）以下の画像は、もう十分に軽いので対象にしない */
const SMALL_ENOUGH = 40 * 1024;

const kb = (n: number | null | undefined) =>
  n == null
    ? "—"
    : n >= 1024 * 1024
      ? `${(n / 1024 / 1024).toFixed(2)}MB`
      : `${Math.round(n / 1024)}KB`;

/** 1 枚を軽くして新しいパスにアップロードし、使っている場所をすべて差し替える（元の画像は消さない） */
async function optimizeOne(img: UsedImage): Promise<Result> {
  const url = publicImageUrl(img.path);
  if (!url) return { after: null, note: "URL がありません" };
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok)
    return { after: null, note: `読み込めませんでした（${res.status}）` };
  const original = await res.blob();
  const c = await compressImage(original, maxSideOfPath(img.path));
  if (!c.changed)
    return { after: original.size, note: "これ以上軽くなりません（そのまま）" };
  const folder = img.path.split("/")[0];
  const base = img.path.slice(folder.length + 1).replace(/\.[^.]+$/, "");
  const newPath = `${folder}/${base}-opt${Date.now().toString(36)}.${c.ext}`;
  const supabase = createClient();
  const up = await supabase.storage
    .from("Images")
    .upload(newPath, c.blob, {
      cacheControl: "3600",
      upsert: false,
      contentType: c.type,
    });
  if (up.error)
    return { after: null, note: `アップロード失敗: ${up.error.message}` };
  const { data: n, error } = await supabase.rpc("admin_replace_image_path", {
    p_old: img.path,
    p_new: newPath,
  });
  if (error) return { after: null, note: `差し替え失敗: ${error.message}` };
  return {
    after: c.blob.size,
    newPath,
    note: `${c.width}×${c.height} にして ${n} か所を差し替え`,
  };
}

export function ImageOptimizer({ images }: { images: UsedImage[] }) {
  const [list, setList] = useState(images);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const targets = list.filter(
    (i) =>
      i.bytes != null &&
      i.bytes > SMALL_ENOUGH &&
      !/\.(gif|svg)$/i.test(i.path) &&
      !results[i.path]?.newPath,
  );
  const total = list.reduce((s, i) => s + (i.bytes ?? 0), 0);
  const saved = Object.entries(results).reduce((s, [p, r]) => {
    const before = list.find((i) => i.path === p)?.bytes ?? 0;
    return r.newPath && r.after != null ? s + before - r.after : s;
  }, 0);

  const run = async () => {
    if (
      !confirm(
        `${targets.length} 枚の画像を軽くして差し替えます。元の画像は Storage に残ります。よろしいですか？`,
      )
    )
      return;
    setRunning(true);
    setProgress({ done: 0, total: targets.length });
    for (const [i, img] of targets.entries()) {
      let r: Result;
      try {
        r = await optimizeOne(img);
      } catch (e) {
        r = { after: null, note: e instanceof Error ? e.message : String(e) };
      }
      setResults((prev) => ({ ...prev, [img.path]: r }));
      setProgress({ done: i + 1, total: targets.length });
    }
    clearMasterCache();
    setRunning(false);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 text-sm">
      <section className="space-y-2 rounded border border-black/10 bg-white p-4 dark:border-white/15 dark:bg-neutral-950">
        <h2 className="text-base font-bold">画像の軽量化</h2>
        <p>
          使われている画像を、長い辺を用途ごとの大きさ（モンスター{" "}
          {IMAGE_MAX_SIDE.monsters}px・立ち絵 {IMAGE_MAX_SIDE.portraits}
          px・アイテム/装備/アイコン {IMAGE_MAX_SIDE.items}px・UI{" "}
          {IMAGE_MAX_SIDE.ui}
          px）まで縮め、WebP（透明はそのまま）にして差し替えます。これから新しくアップロードする画像は、自動でこの軽量化がかかります。
        </p>
        <p className="opacity-70">
          元の画像ファイルは消さずに Storage に残します（バックアップ）。
          {kb(SMALL_ENOUGH)} 以下の画像はもう十分軽いので対象外です。
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={running || targets.length === 0}
            onClick={run}
            className="rounded bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-40"
          >
            {running ? "軽量化中…" : `${targets.length} 枚を軽くする`}
          </button>
          {progress && (
            <span>
              {progress.done} / {progress.total} 枚
              {saved > 0 && `（${kb(saved)} 軽くなりました）`}
            </span>
          )}
          {!running && progress && progress.done === progress.total && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                setList((prev) =>
                  prev.map((i) => {
                    const r = results[i.path];
                    return r?.newPath
                      ? { ...i, path: r.newPath, bytes: r.after }
                      : i;
                  }),
                );
                setResults({});
                setProgress(null);
              }}
            >
              一覧を更新
            </button>
          )}
        </div>
        <p className="opacity-70">
          使われている画像 {list.length} 枚・合計 {kb(total)}
        </p>
      </section>
      <table className="w-full border-collapse bg-white dark:bg-neutral-950">
        <thead>
          <tr className="border-b border-black/10 text-left dark:border-white/15">
            <th className="p-2"></th>
            <th className="p-2">画像</th>
            <th className="p-2 text-right">大きさ</th>
            <th className="p-2 text-right">軽量化後</th>
            <th className="p-2">結果</th>
          </tr>
        </thead>
        <tbody>
          {list.map((img) => {
            const r = results[img.path];
            const url = publicImageUrl(r?.newPath ?? img.path);
            return (
              <tr
                key={img.path}
                className="border-b border-black/5 dark:border-white/10"
              >
                <td className="p-1">
                  {url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt=""
                      loading="lazy"
                      className="h-10 w-10 object-contain"
                    />
                  )}
                </td>
                <td className="p-2 break-all">
                  {img.path}
                  {img.uses > 1 && (
                    <span className="opacity-60">（{img.uses} か所）</span>
                  )}
                </td>
                <td className="p-2 text-right whitespace-nowrap">
                  {kb(img.bytes)}
                </td>
                <td className="p-2 text-right whitespace-nowrap">
                  {r ? kb(r.after) : ""}
                </td>
                <td className="p-2">{r?.note}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
