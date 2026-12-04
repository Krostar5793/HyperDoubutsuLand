"use client";

import { useState, useTransition } from "react";
import { STAT_LABELS } from "@/lib/game/names";
import { deleteStatusEffectAction, saveStatusEffectAction, type StatusEffectPayload } from "./actions";

export type EditorStatusEffect = StatusEffectPayload & {
  id: number | null;
  /** species_id → 耐性の段階（設定なし＝普通） */
  resistances: Record<number, string>;
  /** この状態異常を付ける特技（「名前（付与率%）」） */
  usedBy: string[];
};

type Species = { id: number; name: string; rank: string | null };
type Level = { code: string; name: string };

/** ステータスダウンで下げられるステータス（HP・MP は下げない） */
const DOWN_STATS = ["atk", "def", "int", "spd"] as const;

const NEW_EFFECT: EditorStatusEffect = {
  id: null,
  name: "",
  description: "",
  effect_type: "stat_down",
  stat: "atk",
  stages: 1,
  resistances: {},
  usedBy: [],
};

/** 耐性の段階ごとの色（一覧で目立たせる） */
const LEVEL_COLORS: Record<string, string> = {
  weak: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  resist: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  adapt: "bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  immune: "bg-neutral-300 text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100",
  reflect: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const input = `w-full ${box}`;

export function StatusEffectEditor({
  effects,
  species,
  levels,
}: {
  effects: EditorStatusEffect[];
  species: Species[];
  levels: Level[];
}) {
  const [draft, setDraft] = useState<EditorStatusEffect | null>(effects[0] ?? null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof EditorStatusEffect>(key: K, value: EditorStatusEffect[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  const levelName = (code: string) => levels.find((l) => l.code === code)?.name ?? code;

  const open = (e: EditorStatusEffect) => {
    setDraft(e);
    setMessage(null);
  };

  const save = () => {
    if (!draft) return;
    const payload: StatusEffectPayload = {
      name: draft.name,
      description: draft.description,
      effect_type: draft.effect_type,
      stat: draft.stat,
      stages: draft.stages,
    };
    const resistances = Object.entries(draft.resistances)
      .filter(([, level]) => level !== "normal")
      .map(([id, level]) => ({ species_id: Number(id), level }));
    startTransition(async () => {
      const res = await saveStatusEffectAction(draft.id, payload, resistances);
      if (res.error) return setMessage({ text: res.error, error: true });
      setDraft({ ...draft, id: res.id ?? draft.id });
      setMessage({ text: `「${draft.name}」を保存しました` });
    });
  };

  /** 今の内容（保存していない変更・種族ごとの耐性も含む）をコピーして、新しい状態異常として開く。保存するまで追加されない */
  const duplicate = () => {
    if (!draft) return;
    setDraft({ ...draft, id: null, name: `${draft.name}のコピー`, resistances: { ...draft.resistances }, usedBy: [] });
    setMessage({ text: `「${draft.name}」を複製しました。名前などを変えて「保存」すると、新しい状態異常として追加されます` });
  };

  const remove = () => {
    if (!draft?.id) return;
    const used = draft.usedBy.length ? `\n${draft.usedBy.join("・")} の追加効果からも外れます。` : "";
    if (!confirm(`「${draft.name}」を削除します。${used}\nよろしいですか？`)) return;
    startTransition(async () => {
      const res = await deleteStatusEffectAction(draft.id!);
      if (res.error) return setMessage({ text: res.error, error: true });
      setMessage({ text: `「${draft.name}」を削除しました` });
      setDraft(null);
    });
  };

  const specialCount = (e: EditorStatusEffect) => Object.values(e.resistances).filter((l) => l !== "normal").length;

  return (
    <div className="flex gap-4 p-4">
      {/* 一覧 */}
      <aside className="w-72 shrink-0 space-y-2">
        <button
          onClick={() => open({ ...NEW_EFFECT, resistances: {} })}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          ＋ 新しい状態異常
        </button>
        <ul className="space-y-1">
          {effects.map((e) => (
            <li key={e.id}>
              <button
                onClick={() => open(e)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  draft?.id === e.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-950 dark:hover:bg-white/10"
                }`}
              >
                <span className="flex-1 truncate font-semibold">{e.name}</span>
                <span className="text-xs opacity-70">
                  {STAT_LABELS[e.stat]}−{e.stages}
                </span>
              </button>
            </li>
          ))}
          {effects.length === 0 && <li className="text-sm opacity-60">まだ状態異常がありません</li>}
        </ul>
      </aside>

      {/* 編集 */}
      <main className="flex-1">
        {message && (
          <p
            className={`mb-3 rounded-lg p-3 text-sm ${
              message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            }`}
          >
            {message.text}
          </p>
        )}
        {!draft ? (
          <p className="text-sm opacity-70">左の一覧から状態異常を選ぶか、「新しい状態異常」を押してください。</p>
        ) : (
          <div className="max-w-3xl space-y-4 rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="text-lg font-bold">{draft.id ? `状態異常 #${draft.id}` : "新しい状態異常"}</h2>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="col-span-2 space-y-1">
                <span className="font-semibold">名前（他と重ならないように）</span>
                <input value={draft.name} onChange={(e) => set("name", e.target.value)} className={input} />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-semibold">説明</span>
                <textarea value={draft.description} onChange={(e) => set("description", e.target.value)} rows={2} className={input} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">種類</span>
                <select value={draft.effect_type} disabled className={`${input} opacity-70`}>
                  <option value="stat_down">ステータスダウン</option>
                </select>
              </label>
              <div />
              <label className="space-y-1">
                <span className="font-semibold">下げるステータス</span>
                <select value={draft.stat} onChange={(e) => set("stat", e.target.value as StatusEffectPayload["stat"])} className={input}>
                  {DOWN_STATS.map((k) => (
                    <option key={k} value={k}>{STAT_LABELS[k]}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">下げる段階（1 段階 = 20%、最大 4 段階まで重なる）</span>
                <select value={draft.stages} onChange={(e) => set("stages", Number(e.target.value))} className={input}>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n} 段階（−{n * 20}%）</option>
                  ))}
                </select>
              </label>
            </div>

            {/* 種族ごとの耐性 */}
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">
                モンスターごとの耐性{" "}
                <span className="text-xs font-normal opacity-60">（設定していないモンスターは「普通」。反射は、付けてきた相手に跳ね返す）</span>
              </h3>
              {species.length === 0 ? (
                <p className="text-xs opacity-60">図鑑にモンスターがいません</p>
              ) : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
                  {species.map((s) => {
                    const level = draft.resistances[s.id] ?? "normal";
                    return (
                      <li key={s.id} className="flex items-center gap-2 rounded bg-black/5 px-2 py-1 dark:bg-white/10">
                        <span className="min-w-0 flex-1 truncate">
                          {s.name}
                          {s.rank && <span className="ml-1 text-xs opacity-60">{s.rank}</span>}
                        </span>
                        <select
                          value={level}
                          onChange={(e) => set("resistances", { ...draft.resistances, [s.id]: e.target.value })}
                          className={`${box} shrink-0 text-xs ${LEVEL_COLORS[level] ?? ""}`}
                        >
                          {levels.map((l) => (
                            <option key={l.code} value={l.code}>{l.name}</option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-xs opacity-60">
                普通以外: {specialCount(draft) ? Object.entries(draft.resistances).filter(([, l]) => l !== "normal").map(([id, l]) => `${species.find((s) => s.id === Number(id))?.name ?? id}=${levelName(l)}`).join("、") : "なし"}
              </p>
            </section>

            {draft.id && (
              <p className="text-xs opacity-70">この状態異常を付ける特技: {draft.usedBy.length ? draft.usedBy.join("・") : "なし"}</p>
            )}

            <div className="flex items-center gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button
                onClick={save}
                disabled={pending}
                className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {pending ? "保存中…" : "保存"}
              </button>
              {draft.id && (
                <button
                  onClick={duplicate}
                  disabled={pending}
                  className="ml-auto rounded-md border border-emerald-600 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400"
                >
                  複製
                </button>
              )}
              {draft.id && (
                <button onClick={remove} disabled={pending} className="rounded-md border border-red-500 px-3 py-2 text-sm text-red-600">
                  削除
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
