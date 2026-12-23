"use client";

import { NumberInput } from "@/components/NumberInput";
import { useState } from "react";
import { notifyChanged } from "@/lib/session";
import { publicImageUrl } from "@/lib/game/storage";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";

export type EditorPortrait = { id: number | null; label: string; image_path: string | null };
export type EditorCharacter = { id: number | null; name: string; sort_order: number; portraits: EditorPortrait[] };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** 立ち絵を Images バケットの portraits/ フォルダにアップロードして、パスを返す */
async function uploadPortrait(file: File): Promise<string> {
  const img = await compressImage(file, IMAGE_MAX_SIDE.portraits);
  const ext = img.ext;
  const path = `portraits/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, img.blob, {
    cacheControl: "3600",
    upsert: false,
    contentType: img.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

const NEW: EditorCharacter = { id: null, name: "", sort_order: 0, portraits: [{ id: null, label: "通常", image_path: null }] };

/** キャラクターと、表情ごとの立ち絵の編集 */
export function CharacterEditor({ characters }: { characters: EditorCharacter[] }) {
  const [list, setList] = useState(characters);
  const [draft, setDraft] = useState<EditorCharacter | null>(characters[0] ?? null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<number | null>(null);

  const setPortrait = (i: number, patch: Partial<EditorPortrait>) =>
    setDraft((d) => (d ? { ...d, portraits: d.portraits.map((p, j) => (j === i ? { ...p, ...patch } : p)) } : d));

  const upload = async (i: number, file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMessage({ text: "画像ファイルを選んでください", error: true });
    setBusy(true);
    setMessage(null);
    try {
      setPortrait(i, { image_path: await uploadPortrait(file) });
      setMessage({ text: "画像を読み込みました。「保存」で確定します" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setMessage(null);
    const supabase = createClient();
    const { data: id, error } = await supabase.rpc("save_character", {
      p_id: draft.id as number,
      p_character: { name: draft.name, sort_order: draft.sort_order } as never,
      p_portraits: draft.portraits as never,
    });
    if (error) {
      setBusy(false);
      return setMessage({ text: error.message, error: true });
    }
    // 立ち絵の id（新しく足したもの）を読み直す
    const { data: portraits } = await supabase
      .from("Character_Portraits")
      .select("id, label, image_path")
      .eq("character_id", id)
      .order("sort_order");
    const saved: EditorCharacter = { ...draft, id, portraits: portraits ?? [] };
    setDraft(saved);
    setList((l) => (l.some((c) => c.id === id) ? l.map((c) => (c.id === id ? saved : c)) : [...l, saved]));
    setBusy(false);
    setMessage({ text: `「${draft.name}」を保存しました` });
    notifyChanged();
  };

  const remove = async () => {
    if (!draft?.id || !confirm(`「${draft.name}」を削除します。シーンの中のこのキャラクターの台詞は、ナレーションになります。よろしいですか？`)) return;
    const { error } = await createClient().rpc("delete_character", { p_id: draft.id });
    if (error) return setMessage({ text: error.message, error: true });
    setList((l) => l.filter((c) => c.id !== draft.id));
    setMessage({ text: `「${draft.name}」を削除しました` });
    setDraft(null);
    notifyChanged();
  };

  return (
    <div className="flex gap-4 bg-white p-4 dark:bg-neutral-950">
      <aside className="w-64 shrink-0 space-y-2">
        <button onClick={() => (setDraft({ ...NEW, portraits: [...NEW.portraits] }), setMessage(null))} className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
          ＋ 新しいキャラクター
        </button>
        <ul className="space-y-1">
          {list.map((c) => {
            const face = publicImageUrl(c.portraits.find((p) => p.image_path)?.image_path);
            return (
              <li key={c.id}>
                <button
                  onClick={() => (setDraft(c), setMessage(null))}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${draft?.id === c.id ? "bg-emerald-600 text-white" : "bg-black/5 hover:bg-black/10 dark:bg-white/10"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {face ? <img src={face} alt="" className="h-8 w-8 rounded object-cover object-top" /> : <span className="h-8 w-8 rounded bg-black/10" />}
                  <span className="flex-1 truncate font-semibold">{c.name}</span>
                  <span className="text-xs opacity-70">{c.portraits.length} 枚</span>
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="text-sm opacity-60">まだキャラクターがいません</li>}
        </ul>
      </aside>
      <main className="flex-1 space-y-3">
        {message && (
          <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
            {message.text}
          </p>
        )}
        {!draft ? (
          <p className="text-sm opacity-70">左の一覧からキャラクターを選ぶか、「新しいキャラクター」を押してください。</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <label className="space-y-1">
                <span className="block font-semibold">名前（台詞の名前の欄に出る）</span>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${box} w-64`} />
              </label>
              <label className="space-y-1">
                <span className="block font-semibold">並び順</span>
                <NumberInput value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) || 0 })} className={`${box} w-20`} />
              </label>
            </div>
            <h3 className="text-sm font-semibold">
              立ち絵 <span className="font-normal opacity-60">（表情ごとに 1 枚。縦長の透過 PNG がおすすめ。画像を選ぶかドラッグ＆ドロップ）</span>
            </h3>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
              {draft.portraits.map((p, i) => {
                const url = publicImageUrl(p.image_path);
                return (
                  <li
                    key={p.id ?? `new-${i}`}
                    className={`space-y-2 rounded-lg border-2 p-2 text-sm ${over === i ? "border-emerald-500" : "border-black/10 dark:border-white/15"}`}
                    onDragOver={(e) => (e.preventDefault(), setOver(i))}
                    onDragLeave={() => setOver(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOver(null);
                      upload(i, e.dataTransfer.files[0]);
                    }}
                  >
                    <div className="flex h-56 items-end justify-center rounded bg-[repeating-conic-gradient(#0001_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {url ? <img src={url} alt="" className="max-h-full max-w-full object-contain" /> : <span className="mb-20 text-xs opacity-50">画像なし</span>}
                    </div>
                    <input value={p.label} onChange={(e) => setPortrait(i, { label: e.target.value })} placeholder="表情（例: 笑顔）" className={`${box} w-full`} />
                    <div className="flex items-center gap-2 text-xs">
                      <label className="cursor-pointer rounded border border-emerald-600 px-2 py-1 text-emerald-700 dark:text-emerald-400">
                        画像を選ぶ
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(i, e.target.files?.[0])} />
                      </label>
                      <button
                        onClick={() => setDraft({ ...draft, portraits: draft.portraits.filter((_, j) => j !== i) })}
                        className="ml-auto text-red-600 underline"
                      >
                        外す
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <button
              onClick={() => setDraft({ ...draft, portraits: [...draft.portraits, { id: null, label: "", image_path: null }] })}
              className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
            >
              ＋ 立ち絵を足す
            </button>
            <div className="flex gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button onClick={save} disabled={busy} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {busy ? "保存中…" : "保存"}
              </button>
              {draft.id && (
                <button onClick={remove} disabled={busy} className="ml-auto rounded-md border border-red-500 px-3 py-2 text-sm text-red-600">
                  削除
                </button>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
