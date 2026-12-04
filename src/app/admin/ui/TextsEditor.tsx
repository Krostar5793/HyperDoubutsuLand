"use client";

import { useMemo, useState } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import { clearTextCache, fillText, sampleVars, TEXTS, type TextDef, type TextKey, type TextMap } from "@/lib/ui/texts";

const KEYS = Object.keys(TEXTS) as TextKey[];
const GROUPS = [...new Set(KEYS.map((k) => (TEXTS[k] as TextDef).group))];

/** 文章の中の {名前} のうち、使えないもの */
function unknownVars(key: TextKey, value: string) {
  const vars = (TEXTS[key] as TextDef).vars ?? {};
  return [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((n) => !(n in vars));
}

/**
 * UI エディタの「テキスト」: 探索の記録・宝箱などの文章を変える。
 * 空にすると初期の文章に戻る。{名前} は、ゲームの画面で値に置き換わる
 */
export function TextsEditor({ initial, onBack }: { initial: TextMap; onBack: () => void }) {
  const [saved, setSaved] = useState<TextMap>(initial);
  const [draft, setDraft] = useState<TextMap>(initial);
  const [group, setGroup] = useState(GROUPS[0]);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const changed = useMemo(() => KEYS.filter((k) => (draft[k] ?? "") !== (saved[k] ?? "")), [draft, saved]);
  const shown = KEYS.filter((k) => {
    const d = TEXTS[k] as TextDef;
    if (filter) return `${d.label} ${d.default} ${draft[k] ?? ""}`.includes(filter);
    return d.group === group;
  });

  const save = async () => {
    const bad = changed.filter((k) => unknownVars(k, draft[k] ?? "").length > 0);
    if (bad.length && !confirm(`使えない {…} が入っている文章が ${bad.length} 件あります（そのまま文字として出ます）。保存しますか？`)) return;
    setBusy(true);
    setMessage(null);
    const payload = Object.fromEntries(changed.map((k) => [k, draft[k] ?? ""]));
    const { error } = await createClient().rpc("save_game_texts", { p_texts: payload });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    // 空にしたものは初期の文章に戻る（保存した値からも消す）
    const next: TextMap = { ...saved };
    for (const k of changed) {
      if (draft[k]) next[k] = draft[k];
      else delete next[k];
    }
    setSaved(next);
    setDraft(next);
    clearTextCache();
    notifyChanged();
    setMessage({ text: `${changed.length} 件の文章を保存しました` });
  };

  return (
    <div className="flex h-screen flex-col bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="ui" />
        <span className="mx-2 h-6 w-px bg-black/10 dark:bg-white/15" />
        <button onClick={onBack} className="rounded border px-2 py-1 text-sm">
          ← 画面の配置
        </button>
        <span className="font-bold">テキスト</span>
        <div className="ml-auto flex items-center gap-2">
          {message && (
            <span className={`text-sm ${message.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>{message.text}</span>
          )}
          <button
            onClick={save}
            disabled={busy || changed.length === 0}
            className="rounded bg-emerald-600 px-4 py-1 font-semibold text-white disabled:opacity-40"
          >
            {busy ? "保存中…" : `保存${changed.length ? `（${changed.length}）` : ""}`}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="w-56 shrink-0 space-y-1 overflow-y-auto border-r border-black/10 bg-white p-3 dark:border-white/15 dark:bg-neutral-950">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="文章でさがす"
            className="mb-2 w-full rounded border border-black/20 bg-transparent px-2 py-1 text-sm dark:border-white/20"
          />
          {GROUPS.map((g) => {
            const n = KEYS.filter((k) => (TEXTS[k] as TextDef).group === g && (draft[k] ?? "") !== (saved[k] ?? "")).length;
            return (
              <button
                key={g}
                onClick={() => {
                  setGroup(g);
                  setFilter("");
                }}
                className={`block w-full rounded px-2 py-1.5 text-left text-sm ${!filter && g === group ? "bg-emerald-600 text-white" : "hover:bg-black/5 dark:hover:bg-white/10"}`}
              >
                {g}
                {n > 0 && " ●"}
              </button>
            );
          })}
          <p className="pt-3 text-xs opacity-60">
            空にして保存すると、初期の文章に戻ります。{"{"}名前{"}"} は、ゲームの画面で値に置き換わります。
          </p>
        </aside>

        <main className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {shown.map((k) => {
            const d = TEXTS[k] as TextDef;
            const value = draft[k] ?? "";
            const isChanged = value !== (saved[k] ?? "");
            const bad = unknownVars(k, value);
            return (
              <div key={k} className={`space-y-1 rounded-lg bg-white p-3 dark:bg-neutral-950 ${isChanged ? "ring-2 ring-amber-400" : ""}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {filter && <span className="mr-1 text-xs font-normal opacity-60">{d.group} ›</span>}
                    {d.label}
                  </span>
                  {(saved[k] || value) && (
                    <button onClick={() => setDraft((m) => ({ ...m, [k]: "" }))} className="shrink-0 text-xs underline opacity-70">
                      初期の文章に戻す
                    </button>
                  )}
                </div>
                <textarea
                  value={value}
                  placeholder={d.default}
                  onChange={(e) => setDraft((m) => ({ ...m, [k]: e.target.value }))}
                  rows={Math.min(4, Math.max(1, Math.ceil(Math.max(value.length, d.default.length) / 60)))}
                  className="w-full rounded border border-black/20 bg-transparent px-2 py-1 text-sm dark:border-white/20"
                />
                {d.vars && (
                  <div className="flex flex-wrap gap-1 text-xs">
                    {Object.entries(d.vars).map(([name, v]) => (
                      <button
                        key={name}
                        title="押すと、文章のうしろに入れます"
                        onClick={() => setDraft((m) => ({ ...m, [k]: `${m[k] || d.default}{${name}}` }))}
                        className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200"
                      >
                        {`{${name}}`} = {v.desc}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-xs opacity-70">
                  見本: <span className="font-semibold">{fillText(value || d.default, sampleVars(k))}</span>
                </p>
                {bad.length > 0 && <p className="text-xs text-red-600">使えない名前: {bad.map((b) => `{${b}}`).join(" ")}（そのまま文字として出ます）</p>}
              </div>
            );
          })}
          {shown.length === 0 && <p className="text-sm opacity-60">見つかりませんでした</p>}
        </main>
      </div>
    </div>
  );
}
