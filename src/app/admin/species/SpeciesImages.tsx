"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { createClient } from "@/lib/supabase/client";
import { setSpeciesImageAction } from "./actions";

type Species = { id: number; name: string; rank: string | null; image_path: string | null };

/** 画像を Images バケットの monsters/ フォルダにアップロードして、パスを返す */
async function uploadMonsterImage(speciesId: number, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `monsters/${speciesId}-${Date.now()}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

export function SpeciesImages({ species }: { species: Species[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const apply = async (s: Species, file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage({ text: "画像ファイルを選んでください", error: true });
      return;
    }
    setBusy(s.id);
    setMessage(null);
    try {
      const path = await uploadMonsterImage(s.id, file);
      const res = await setSpeciesImageAction(s.id, path);
      if (res.error) throw new Error(res.error);
      setMessage({ text: `${s.name} の画像を設定しました` });
      router.refresh();
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const clear = async (s: Species) => {
    if (!confirm(`${s.name} の画像を外しますか？（Storage のファイルは残ります）`)) return;
    setBusy(s.id);
    const res = await setSpeciesImageAction(s.id, null);
    setBusy(null);
    setMessage(res.error ? { text: res.error, error: true } : { text: `${s.name} の画像を外しました` });
    router.refresh();
  };

  return (
    <div className="space-y-3 p-4">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {species.length === 0 && <p className="text-sm opacity-70">図鑑（Monster_Species）にモンスターがいません。</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {species.map((s) => (
          <li
            key={s.id}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(s.id);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              apply(s, e.dataTransfer.files[0]);
            }}
            className={`flex flex-col items-center gap-2 rounded-xl border-2 bg-white p-3 dark:bg-neutral-950 ${
              over === s.id ? "border-emerald-500" : "border-transparent"
            }`}
          >
            <MonsterImage imagePath={s.image_path} name={s.name} size={120} />
            <div className="text-center">
              <div className="font-semibold">{s.name}</div>
              <div className="text-xs opacity-60">
                ID {s.id}
                {s.rank && ` / ランク ${s.rank}`}
              </div>
            </div>
            <label className="cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">
              {busy === s.id ? "アップロード中…" : s.image_path ? "画像を変える" : "画像を選ぶ"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busy !== null}
                onChange={(e) => apply(s, e.target.files?.[0])}
              />
            </label>
            {s.image_path && (
              <button onClick={() => clear(s)} disabled={busy !== null} className="text-xs underline opacity-70">
                画像を外す
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
