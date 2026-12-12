"use client";

import { useState } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** ニックネームの最大文字数（DB の set_monster_nickname と同じ） */
const MAX = 12;

/** モンスター詳細の名前。「名前を変える」でニックネームを付けられる（空にすると種族名に戻る） */
export function NicknameEditor({ monsterId, nickname, speciesName }: { monsterId: string; nickname: string | null; speciesName: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(nickname ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const { error } = await createClient().rpc("set_monster_nickname", { p_monster_id: monsterId, p_nickname: value });
    setBusy(false);
    if (error) return setError(error.message);
    setEditing(false);
    notifyChanged();
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">{nickname ?? speciesName}</h1>
        <button
          onClick={() => {
            setValue(nickname ?? "");
            setError(null);
            setEditing(true);
          }}
          className="rounded border border-black/20 px-2 py-0.5 text-xs hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
        >
          名前を変える
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-1"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          autoFocus
          value={value}
          maxLength={MAX}
          placeholder={speciesName}
          onChange={(e) => setValue(e.target.value)}
          aria-label="ニックネーム"
          className="w-48 rounded border border-black/20 bg-white px-2 py-1 text-lg font-bold dark:border-white/20 dark:bg-neutral-900"
        />
        <button type="submit" disabled={busy} className="rounded bg-emerald-600 px-3 py-1 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
          {busy ? "保存中…" : "決定"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-sm underline opacity-70">
          やめる
        </button>
      </div>
      <p className="text-xs opacity-60">{MAX} 文字まで。空にすると「{speciesName}」に戻ります。</p>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}
