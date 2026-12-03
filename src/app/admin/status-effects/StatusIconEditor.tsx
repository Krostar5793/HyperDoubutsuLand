"use client";

import { useState } from "react";
import { StatusIcon } from "@/components/card/StatusIcons";
import { createClient } from "@/lib/supabase/client";
import { notifyChanged } from "@/lib/session";
import { clearStatusIconCache, ICON_STATS, iconKey, type StatusIconMap } from "@/lib/ui/status-icons";

const STAT_NAME: Record<string, string> = { atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };

/** 画像を Images バケットの icons/ フォルダにアップロードして、パスを返す */
async function uploadIcon(key: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `icons/${key}-${Date.now()}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

/**
 * ステータスの上下のアイコン（8 種類）。画像を選ぶかドラッグ＆ドロップすると設定される。
 * 画像がないものは、仮のアイコン（色付きの四角に「攻↓」など）が出る
 */
export function StatusIconEditor({ initial }: { initial: StatusIconMap }) {
  const [icons, setIcons] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const save = async (key: string, path: string | null) => {
    const { error } = await createClient().rpc("set_status_icon", { p_key: key, p_path: path as string });
    if (error) throw new Error(error.message);
    setIcons((m) => ({ ...m, [key]: path }));
    clearStatusIconCache();
    notifyChanged();
  };

  const apply = async (key: string, file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMessage({ text: "画像ファイルを選んでください", error: true });
    setBusy(key);
    setMessage(null);
    try {
      await save(key, await uploadIcon(key, file));
      setMessage({ text: "アイコンを設定しました" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const clear = async (key: string) => {
    setBusy(key);
    try {
      await save(key, null);
      setMessage({ text: "仮のアイコンに戻しました（Storage のファイルは残ります）" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
      <h2 className="font-bold">
        ステータスの上下のアイコン{" "}
        <span className="text-xs font-normal opacity-60">
          （戦闘のカードに出るアイコン。正方形の画像がおすすめ。段階はアイコンの右下に数字で出ます）
        </span>
      </h2>
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {(["down", "up"] as const).map((dir) => (
        <div key={dir} className="grid grid-cols-4 gap-2">
          {ICON_STATS.map((stat) => {
            const key = iconKey(stat, dir);
            return (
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
                <StatusIcon stat={stat} dir={dir} size={36} imagePath={icons[key]} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-semibold">
                    {STAT_NAME[stat]}
                    {dir === "down" ? "ダウン" : "アップ"}
                  </div>
                  <div className="flex gap-2 text-xs">
                    <label className="cursor-pointer text-emerald-700 underline dark:text-emerald-400">
                      {busy === key ? "アップロード中…" : icons[key] ? "変える" : "画像を選ぶ"}
                      <input type="file" accept="image/*" className="hidden" disabled={busy !== null} onChange={(e) => apply(key, e.target.files?.[0])} />
                    </label>
                    {icons[key] && (
                      <button onClick={() => clear(key)} disabled={busy !== null} className="underline opacity-70">
                        外す
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
