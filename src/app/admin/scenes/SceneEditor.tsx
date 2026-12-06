"use client";

import { useMemo, useState } from "react";
import { SceneView } from "@/components/scene/ScenePlayer";
import { notifyChanged } from "@/lib/session";
import type { SceneData, ScenePosition } from "@/lib/game/scenes";
import { createClient } from "@/lib/supabase/client";
import type { EditorCharacter } from "./CharacterEditor";

export type EditorLine = {
  character_id: number | null;
  portrait_id: number | null;
  position: ScenePosition;
  speaker: string;
  text: string;
};
export type EditorScene = { id: number | null; name: string; note: string; lines: EditorLine[]; usedBy: string[] };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const POSITION_LABEL: Record<ScenePosition, string> = { left: "左", center: "中央", right: "右" };
const EMPTY_LINE: EditorLine = { character_id: null, portrait_id: null, position: "center", speaker: "", text: "" };

/** 編集中のシーンを、画面に出す形にする（プレビュー用） */
function toSceneData(s: EditorScene, characters: EditorCharacter[]): SceneData {
  return {
    id: s.id ?? -1,
    name: s.name,
    lines: s.lines.map((l) => {
      const c = characters.find((x) => x.id === l.character_id);
      return {
        name: l.speaker.trim() || c?.name || null,
        imagePath: c?.portraits.find((p) => p.id === l.portrait_id)?.image_path ?? null,
        position: l.position,
        characterId: l.character_id,
        text: l.text,
      };
    }),
  };
}

/** シーン（台詞の並び）の編集。右に実際の見た目のプレビューを出す */
export function SceneEditor({ scenes, characters }: { scenes: EditorScene[]; characters: EditorCharacter[] }) {
  const [list, setList] = useState(scenes);
  const [draft, setDraft] = useState<EditorScene | null>(scenes[0] ?? null);
  const [cursor, setCursor] = useState(0);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => (draft ? toSceneData(draft, characters) : null), [draft, characters]);
  const open = (s: EditorScene) => {
    setDraft(s);
    setCursor(0);
    setMessage(null);
  };
  const setLine = (i: number, patch: Partial<EditorLine>) =>
    setDraft((d) => (d ? { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) } : d));
  const insertLine = (at: number) => {
    if (!draft) return;
    // 前の台詞と同じキャラクター・位置で始める（続けて書きやすいように）
    const prev = draft.lines[at - 1];
    const line = prev ? { ...prev, text: "", speaker: prev.speaker } : { ...EMPTY_LINE };
    setDraft({ ...draft, lines: [...draft.lines.slice(0, at), line, ...draft.lines.slice(at)] });
    setCursor(at);
  };
  const move = (i: number, d: number) => {
    if (!draft || i + d < 0 || i + d >= draft.lines.length) return;
    const lines = [...draft.lines];
    [lines[i], lines[i + d]] = [lines[i + d], lines[i]];
    setDraft({ ...draft, lines });
    setCursor(i + d);
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setMessage(null);
    const { data: id, error } = await createClient().rpc("save_scene", {
      p_id: draft.id as number,
      p_scene: { name: draft.name, note: draft.note } as never,
      p_lines: draft.lines.map((l) => ({ ...l, speaker: l.speaker.trim() || null })) as never,
    });
    setBusy(false);
    if (error) return setMessage({ text: error.code === "23505" ? "同じ名前のシーンがすでにあります" : error.message, error: true });
    const saved = { ...draft, id };
    setDraft(saved);
    setList((l) => (l.some((s) => s.id === id) ? l.map((s) => (s.id === id ? saved : s)) : [...l, saved].sort((a, b) => a.name.localeCompare(b.name))));
    setMessage({ text: `「${draft.name}」を保存しました` });
    notifyChanged();
  };

  const remove = async () => {
    if (!draft?.id) return;
    const used = draft.usedBy.length ? `\n${draft.usedBy.join("・")} からも外れます。` : "";
    if (!confirm(`「${draft.name}」を削除します。${used}\nよろしいですか？`)) return;
    const { error } = await createClient().rpc("delete_scene", { p_id: draft.id });
    if (error) return setMessage({ text: error.message, error: true });
    setList((l) => l.filter((s) => s.id !== draft.id));
    setMessage({ text: `「${draft.name}」を削除しました` });
    setDraft(null);
    notifyChanged();
  };

  const shown = list.filter((s) => !filter || s.name.includes(filter));

  return (
    <div className="flex gap-4 bg-white p-4 dark:bg-neutral-950">
      <aside className="w-64 shrink-0 space-y-2">
        <button
          onClick={() => open({ id: null, name: "", note: "", lines: [{ ...EMPTY_LINE }], usedBy: [] })}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          ＋ 新しいシーン
        </button>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="名前でしぼりこむ" className={`${box} w-full text-sm`} />
        <ul className="space-y-1">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => open(s)}
                className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${draft?.id === s.id ? "bg-emerald-600 text-white" : "bg-black/5 hover:bg-black/10 dark:bg-white/10"}`}
              >
                <span className="block truncate font-semibold">{s.name}</span>
                <span className="block truncate text-xs opacity-70">
                  {s.lines.length} 行{s.usedBy.length ? `・${s.usedBy.length} か所で使用` : "・未使用"}
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="text-sm opacity-60">まだシーンがありません</li>}
        </ul>
      </aside>

      <main className="min-w-0 flex-1 space-y-3">
        {message && (
          <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
            {message.text}
          </p>
        )}
        {!draft ? (
          <p className="text-sm opacity-70">左の一覧からシーンを選ぶか、「新しいシーン」を押してください。</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <label className="space-y-1">
                <span className="block font-semibold">シーンの名前（他と重ならないように）</span>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${box} w-72`} />
              </label>
              <label className="flex-1 space-y-1">
                <span className="block font-semibold">メモ</span>
                <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className={`${box} w-full`} />
              </label>
            </div>
            {draft.id && <p className="text-xs opacity-70">使っている場所: {draft.usedBy.length ? draft.usedBy.join("・") : "なし（「表示する場所」やエリアエディタで設定）"}</p>}

            <div className="flex gap-4">
              {/* 台詞の一覧 */}
              <ol className="min-w-0 flex-1 space-y-2 text-sm">
                {draft.lines.map((l, i) => {
                  const c = characters.find((x) => x.id === l.character_id);
                  return (
                    <li
                      key={i}
                      onFocus={() => setCursor(i)}
                      onClick={() => setCursor(i)}
                      className={`space-y-1 rounded-lg border-2 p-2 ${cursor === i ? "border-emerald-500" : "border-black/10 dark:border-white/15"}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-6 text-right text-xs opacity-60">{i + 1}</span>
                        <select
                          value={l.character_id ?? ""}
                          onChange={(e) => {
                            const id = e.target.value === "" ? null : Number(e.target.value);
                            const ch = characters.find((x) => x.id === id);
                            setLine(i, { character_id: id, portrait_id: ch?.portraits[0]?.id ?? null });
                          }}
                          className={box}
                        >
                          <option value="">（ナレーション）</option>
                          {characters.map((x) => (
                            <option key={x.id} value={x.id ?? ""}>{x.name}</option>
                          ))}
                        </select>
                        {c && (
                          <select value={l.portrait_id ?? ""} onChange={(e) => setLine(i, { portrait_id: e.target.value === "" ? null : Number(e.target.value) })} className={box}>
                            <option value="">立ち絵を変えない</option>
                            {c.portraits.map((p) => (
                              <option key={p.id} value={p.id ?? ""}>{p.label}</option>
                            ))}
                          </select>
                        )}
                        {c && l.portrait_id && (
                          <select value={l.position} onChange={(e) => setLine(i, { position: e.target.value as ScenePosition })} className={box}>
                            {Object.entries(POSITION_LABEL).map(([k, v]) => (
                              <option key={k} value={k}>{v}</option>
                            ))}
                          </select>
                        )}
                        <input
                          value={l.speaker}
                          onChange={(e) => setLine(i, { speaker: e.target.value })}
                          placeholder={c ? `名前（空なら ${c.name}）` : "名前（空なら名前なし）"}
                          className={`${box} w-40`}
                        />
                        <span className="ml-auto flex gap-1 text-xs">
                          <button onClick={() => move(i, -1)} className="rounded border px-1.5" aria-label="上へ">↑</button>
                          <button onClick={() => move(i, 1)} className="rounded border px-1.5" aria-label="下へ">↓</button>
                          <button onClick={() => insertLine(i + 1)} className="rounded border border-emerald-600 px-1.5 text-emerald-700 dark:text-emerald-400">下に足す</button>
                          <button
                            onClick={() => {
                              setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) });
                              setCursor(Math.max(0, Math.min(cursor, draft.lines.length - 2)));
                            }}
                            className="text-red-600 underline"
                          >
                            削除
                          </button>
                        </span>
                      </div>
                      <textarea value={l.text} onChange={(e) => setLine(i, { text: e.target.value })} rows={2} placeholder="台詞（{player} はプレイヤーの名前になる）" className={`${box} w-full`} />
                    </li>
                  );
                })}
                <button onClick={() => insertLine(draft.lines.length)} className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400">
                  ＋ 台詞を足す
                </button>
              </ol>

              {/* プレビュー（1280×720 を半分に縮めて出す） */}
              <div className="sticky top-4 shrink-0 self-start">
                <p className="mb-1 text-xs opacity-70">プレビュー（{cursor + 1} 行目。クリックで次へ）</p>
                <div className="relative h-[270px] w-[480px] overflow-hidden rounded-lg bg-gradient-to-b from-sky-200 to-emerald-200 dark:from-sky-900 dark:to-emerald-900">
                  <div className="absolute left-0 top-0 h-[720px] w-[1280px] origin-top-left scale-[0.375]">
                    {preview && preview.lines.length > 0 && (
                      <SceneView
                        key={cursor}
                        scene={preview}
                        player="プレイヤー"
                        index={Math.min(cursor, preview.lines.length - 1)}
                        onNext={() => setCursor((c) => (c + 1 < preview.lines.length ? c + 1 : 0))}
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button onClick={save} disabled={busy} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {busy ? "保存中…" : "保存"}
              </button>
              {draft.id && (
                <button
                  onClick={() => open({ ...draft, id: null, name: `${draft.name}のコピー`, usedBy: [] })}
                  className="ml-auto rounded-md border border-emerald-600 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400"
                >
                  複製
                </button>
              )}
              {draft.id && (
                <button onClick={remove} disabled={busy} className="rounded-md border border-red-500 px-3 py-2 text-sm text-red-600">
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
