"use client";

import { useEffect, useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import {
  deletePartyPresetAction,
  listPartyPresets,
  loadPartyPresetAction,
  PARTY_PRESET_LIMIT,
  renamePartyPresetAction,
  savePartyPresetAction,
  type PartyPreset,
} from "./actions";
import type { BoardMonster } from "./MonsterBoard";

/**
 * 編成のプリセット。上の列のボタンで呼び出し、「保存・編集」を開くと保存・上書き・名前の変更・削除ができる
 */
export function PartyPresets({ monsters, onChanged }: { monsters: BoardMonster[]; onChanged?: () => void }) {
  const [presets, setPresets] = useState<PartyPreset[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [newName, setNewName] = useState("");
  const byId = new Map(monsters.map((m) => [m.id, m]));
  const hasBattleMember = monsters.some((m) => m.slot !== null && m.slot <= 4);
  // 今の編成と同じプリセット（呼び出し中の印）
  const current = monsters
    .filter((m) => m.slot !== null)
    .map((m) => `${m.id}:${m.slot}`)
    .sort()
    .join(",");
  const same = (p: PartyPreset) =>
    p.slots
      .map((s) => `${s.monster_id}:${s.slot}`)
      .sort()
      .join(",") === current;

  const reload = async () => {
    try {
      setPresets(await listPartyPresets());
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    }
  };
  useEffect(() => {
    void reload();
  }, []);

  const act = async (fn: () => Promise<{ error?: string; skipped?: number }>, done: string | ((r: { skipped?: number }) => string)) => {
    setBusy(true);
    setMessage(null);
    const res = await fn();
    setBusy(false);
    if (res.error) return setMessage({ text: res.error, error: true });
    setMessage({ text: typeof done === "string" ? done : done(res) });
    await reload();
  };

  const load = (p: PartyPreset) =>
    act(
      async () => {
        const res = await loadPartyPresetAction(p.id);
        if (!res.error) onChanged?.();
        return res;
      },
      (r) => `「${p.name}」を呼び出しました${r.skipped ? `（お別れ・保管庫・預り所のため ${r.skipped} 体は入れられませんでした）` : ""}`,
    );
  const saveNew = () =>
    act(async () => {
      const res = await savePartyPresetAction(null, newName);
      if (!res.error) setNewName("");
      return res;
    }, `「${newName.trim()}」として保存しました`);
  const overwrite = (p: PartyPreset) => {
    if (!confirm(`「${p.name}」を今の編成で上書きしますか？`)) return;
    void act(() => savePartyPresetAction(p.id, ""), `「${p.name}」を今の編成で上書きしました`);
  };
  const rename = (p: PartyPreset) => {
    const name = prompt("新しい名前", p.name);
    if (name === null || !name.trim() || name.trim() === p.name) return;
    void act(() => renamePartyPresetAction(p.id, name), "名前を変えました");
  };
  const remove = (p: PartyPreset) => {
    if (!confirm(`プリセット「${p.name}」を削除しますか？（モンスターはそのままです）`)) return;
    void act(() => deletePartyPresetAction(p.id), "削除しました");
  };

  const btn = "rounded border border-black/20 px-2 py-1 text-xs disabled:opacity-50 dark:border-white/20";

  return (
    <section className="space-y-2 rounded-xl border border-black/10 p-3 dark:border-white/15">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">編成のプリセット</span>
        {presets === null ? (
          <span className="text-xs opacity-60">読み込み中…</span>
        ) : presets.length === 0 ? (
          <span className="text-xs opacity-60">まだありません。下の「保存・編集」から、今の編成を保存できます。</span>
        ) : (
          presets.map((p) => (
            <button
              key={p.id}
              onClick={() => load(p)}
              disabled={busy}
              title="この編成を呼び出す"
              className={`rounded-full border px-3 py-1 text-sm font-semibold disabled:opacity-50 ${
                same(p) ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
              }`}
            >
              {p.name}
            </button>
          ))
        )}
      </div>
      {message && <p className={`text-sm ${message.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-300"}`}>{message.text}</p>}
      <details>
        <summary className="cursor-pointer text-xs opacity-70">保存・編集</summary>
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={30}
              placeholder="プリセットの名前（例: ボス用）"
              className="w-56 rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900"
            />
            <button
              onClick={saveNew}
              disabled={busy || !hasBattleMember || !newName.trim() || (presets?.length ?? 0) >= PARTY_PRESET_LIMIT}
              className="rounded bg-emerald-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50"
            >
              今の編成を新しく保存
            </button>
            <span className="text-xs opacity-60">
              {presets?.length ?? 0} / {PARTY_PRESET_LIMIT} 件
            </span>
          </div>
          {(presets ?? []).length > 0 && (
            <ul className="space-y-1">
              {presets!.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-black/10 p-2 dark:border-white/15">
                  <span className="w-32 truncate text-sm font-semibold">{p.name}</span>
                  <span className="flex flex-1 flex-wrap items-center gap-1">
                    {[...p.slots]
                      .sort((a, b) => a.slot - b.slot)
                      .map((s) => {
                        const m = byId.get(s.monster_id);
                        return (
                          <span key={s.slot} className={`flex items-center gap-1 text-xs ${s.slot <= 4 ? "" : "opacity-60"}`} title={s.slot <= 4 ? "バトル" : "スタンバイ"}>
                            {m ? <MonsterImage imagePath={m.imagePath} name={m.speciesName} size={24} /> : null}
                            {m ? m.name : <span className="line-through opacity-60">いなくなったモンスター</span>}
                          </span>
                        );
                      })}
                  </span>
                  <span className="flex gap-1">
                    <button onClick={() => overwrite(p)} disabled={busy || !hasBattleMember} className={btn}>
                      上書き保存
                    </button>
                    <button onClick={() => rename(p)} disabled={busy} className={btn}>
                      名前を変える
                    </button>
                    <button onClick={() => remove(p)} disabled={busy} className="px-1 text-xs text-red-600 underline disabled:opacity-50">
                      削除
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs opacity-60">
            バトルメンバーとスタンバイの並びを保存します。呼び出すと、今の編成のモンスターは控えに戻り、保存した並びになります。
          </p>
        </div>
      </details>
    </section>
  );
}
