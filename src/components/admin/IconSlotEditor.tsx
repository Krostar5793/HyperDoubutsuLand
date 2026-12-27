"use client";

import { useState } from "react";
import { notifyChanged } from "@/lib/session";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";
import { clearStatusIconCache, type StatusIconMap } from "@/lib/ui/status-icons";

/** maxSide: 縮める長い辺（省略するとアイコンと同じ 256px）。hint: ラベルの下に出す小さな説明 */
export type IconSlot = { key: string; label: string; maxSide?: number; hint?: string };

/** 画像を Images バケットの icons/ フォルダにアップロードして、パスを返す */
async function uploadIcon(key: string, file: File, maxSide: number = IMAGE_MAX_SIDE.icons): Promise<string> {
  const img = await compressImage(file, maxSide);
  const ext = img.ext;
  const path = `icons/${key}-${Date.now()}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, img.blob, {
    cacheControl: "3600",
    upsert: false,
    contentType: img.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

/**
 * アイコン画像（Status_Icons）の登録。画像を選ぶかドラッグ＆ドロップすると設定され、「外す」で仮のアイコンに戻る。
 * renderPreview で、今のアイコン（画像がなければ仮のアイコン）を描く
 */
export function IconSlotEditor({
  title,
  note,
  slots,
  initial,
  columns = 4,
  renderPreview,
  onChange,
}: {
  title: string;
  note?: string;
  slots: IconSlot[];
  initial: StatusIconMap;
  columns?: number;
  renderPreview: (key: string, imagePath: string | null) => React.ReactNode;
  /** 画像を設定・外したあと（そのキーと新しいパス） */
  onChange?: (key: string, path: string | null) => void;
}) {
  const [icons, setIcons] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const save = async (key: string, path: string | null) => {
    const { error } = await createClient().rpc("set_status_icon", { p_key: key, p_path: path as string });
    if (error) throw new Error(error.message);
    setIcons((m) => ({ ...m, [key]: path }));
    onChange?.(key, path);
    clearStatusIconCache();
    notifyChanged();
  };

  const run = async (key: string, fn: () => Promise<void>, done: string) => {
    setBusy(key);
    setMessage(null);
    try {
      await fn();
      setMessage({ text: done });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const apply = (key: string, file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMessage({ text: "画像ファイルを選んでください", error: true });
    const maxSide = slots.find((s) => s.key === key)?.maxSide;
    run(key, async () => save(key, await uploadIcon(key, file, maxSide)), "画像を設定しました");
  };

  return (
    <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
      <h2 className="font-bold">
        {title} {note && <span className="text-xs font-normal opacity-60">（{note}）</span>}
      </h2>
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {slots.map(({ key, label, hint }) => (
          <div
            key={key}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(key);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              apply(key, e.dataTransfer.files[0]);
            }}
            className={`flex items-center gap-2 rounded-lg border-2 p-2 text-sm ${over === key ? "border-emerald-500" : "border-black/10 dark:border-white/15"}`}
          >
            {renderPreview(key, icons[key] ?? null)}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-semibold">{label}</div>
              {hint && <div className="text-xs opacity-60">{hint}</div>}
              <div className="flex gap-2 text-xs">
                <label className="cursor-pointer text-emerald-700 underline dark:text-emerald-400">
                  {busy === key ? "アップロード中…" : icons[key] ? "変える" : "画像を選ぶ"}
                  <input type="file" accept="image/*" className="hidden" disabled={busy !== null} onChange={(e) => apply(key, e.target.files?.[0])} />
                </label>
                {icons[key] && (
                  <button
                    onClick={() => run(key, () => save(key, null), "仮のアイコンに戻しました（Storage のファイルは残ります）")}
                    disabled={busy !== null}
                    className="underline opacity-70"
                  >
                    外す
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
