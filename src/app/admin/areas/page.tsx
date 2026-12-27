"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { formatWeekdays, isWeekdayQuest } from "@/lib/game/weekdays";
import { Loaded, useLoad } from "@/lib/session";
import { loadStatusIcons } from "@/lib/ui/status-icons";
import { FishingImageEditor } from "./FishingImageEditor";
import { areaEditPath, createAreaAction, saveChaptersAction, type ChapterPayload } from "./actions";

type AreaRow = {
  id: number;
  name: string;
  kind: string;
  is_active: boolean;
  is_tutorial: boolean;
  clear_amount: number;
  chapter_id: number | null;
  weekdays: number[] | null;
  squares: { count: number }[] | null;
  bosses: { count: number }[] | null;
};

/** エリアの一覧（管理者のみ）。ストーリーは章ごと、イベントは曜日クエストとそれ以外に分けて並べる */
export default function AreasPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const state = useLoad(async (supabase) => {
    const [{ data, error }, { data: chapters, error: e2 }, icons] = await Promise.all([
      supabase
        .from("Areas")
        .select("id, name, kind, is_active, is_tutorial, clear_amount, chapter_id, weekdays, squares:Area_Squares(count), bosses:Area_Bosses(count)")
        .order("sort_order")
        .order("id"),
      supabase.from("Story_Chapters").select("id, title, description, sort_order").order("sort_order").order("id"),
      loadStatusIcons(supabase).catch(() => ({})),
    ]);
    if (error) throw new Error(error.message);
    if (e2) throw new Error(e2.message);
    return { areas: (data ?? []) as AreaRow[], chapters: chapters ?? [], icons };
  });

  const create = async () => {
    const res = await createAreaAction();
    if (res.error) setError(res.error);
    else router.push(areaEditPath(res.id!));
  };

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex items-center justify-between gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="areas" />
        <button onClick={create} className="rounded bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white">
          ＋ 新しいエリア
        </button>
      </header>
      {error && <p className="m-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <Loaded state={state}>
        {({ areas, chapters, icons }) => {
          const tutorial = areas.filter((a) => a.is_tutorial);
          const story = areas.filter((a) => !a.is_tutorial && a.kind !== "event");
          const event = areas.filter((a) => !a.is_tutorial && a.kind === "event");
          const chapterIds = new Set(chapters.map((c) => c.id));
          return (
            <div className="space-y-6 p-4">
              <ChapterManager
                key={chapters.map((c) => `${c.id}:${c.title}:${c.sort_order}`).join("|")}
                initial={chapters.map((c) => ({ id: c.id, title: c.title, description: c.description ?? "", sort_order: c.sort_order }))}
                areaCount={(id) => story.filter((a) => a.chapter_id === id).length}
              />
              {tutorial.length > 0 && <Section title="チュートリアル" areas={tutorial} />}
              {chapters.map((c) => (
                <Section key={c.id} title={`ストーリー: ${c.title}`} areas={story.filter((a) => a.chapter_id === c.id)} />
              ))}
              <Section
                title={chapters.length > 0 ? "ストーリー: 章なし" : "ストーリー"}
                areas={story.filter((a) => a.chapter_id == null || !chapterIds.has(a.chapter_id))}
              />
              <Section title="イベント: 曜日クエスト" areas={event.filter((a) => isWeekdayQuest(a.weekdays))} />
              <Section title="イベント: いつでも" areas={event.filter((a) => !isWeekdayQuest(a.weekdays))} />
              <FishingImageEditor initial={icons} />
            </div>
          );
        }}
      </Loaded>
    </div>
  );
}

function Section({ title, areas }: { title: string; areas: AreaRow[] }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-bold opacity-70">
        {title}（{areas.length}）
      </h2>
      {areas.length === 0 ? (
        <p className="text-sm opacity-50">エリアはありません</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
          {areas.map((a) => (
            <li key={a.id}>
              <Link href={areaEditPath(a.id)} className="block rounded-xl bg-white p-4 shadow-sm hover:ring-2 hover:ring-emerald-500 dark:bg-neutral-950">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold">{a.name}</span>
                  {!a.is_tutorial && (
                    <span className={`rounded-full px-2 text-xs ${a.kind === "event" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>
                      {a.kind === "event" ? "イベント" : "ストーリー"}
                    </span>
                  )}
                  {a.kind === "event" && isWeekdayQuest(a.weekdays) && (
                    <span className="rounded-full bg-violet-100 px-2 text-xs text-violet-800">{formatWeekdays(a.weekdays!)}曜日</span>
                  )}
                  {a.is_tutorial && <span className="rounded-full bg-sky-100 px-2 text-xs text-sky-800">チュートリアル</span>}
                  {!a.is_active && !a.is_tutorial && <span className="rounded-full bg-neutral-200 px-2 text-xs text-neutral-700">非公開</span>}
                </div>
                <div className="mt-1 text-sm opacity-70">
                  {a.squares?.[0]?.count ?? 0} マス / ボス {a.bosses?.[0]?.count ?? 0} 体 / クリア報酬 {a.clear_amount.toLocaleString()} P
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** ストーリーの章の追加・名前の変更・並べ替え・削除 */
function ChapterManager({ initial, areaCount }: { initial: ChapterPayload[]; areaCount: (id: number) => number }) {
  const [chapters, setChapters] = useState<ChapterPayload[]>(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(chapters) !== JSON.stringify(initial);
  const input = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

  const set = (i: number, patch: Partial<ChapterPayload>) => setChapters((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const move = (i: number, d: -1 | 1) =>
    setChapters((cs) => {
      const next = [...cs];
      const j = i + d;
      if (j < 0 || j >= next.length) return cs;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const remove = (i: number) => {
    const c = chapters[i];
    const n = c.id != null ? areaCount(c.id) : 0;
    if (n > 0 && !confirm(`「${c.title}」には ${n} 個のエリアがあります。章を消すと、それらのエリアは「章なし」になります。消しますか？`)) return;
    setChapters((cs) => cs.filter((_, j) => j !== i));
  };
  const save = async () => {
    setSaving(true);
    setMsg(null);
    // 並び順は画面の上からの順番で付け直す
    const res = await saveChaptersAction(chapters.map((c, i) => ({ ...c, sort_order: (i + 1) * 10 })));
    setSaving(false);
    setMsg(res.error ?? "保存しました");
  };

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-neutral-950">
      <h2 className="font-bold">ストーリーの章</h2>
      <p className="mb-3 text-xs opacity-70">
        探索の画面で、ストーリーのエリアを章ごとにまとめて表示します。エリアの章は、エリアの編集画面で選びます。
      </p>
      <ul className="space-y-2">
        {chapters.map((c, i) => (
          <li key={c.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2">
            <span className="w-6 text-right text-sm opacity-60">{i + 1}</span>
            <input value={c.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="章の名前（例: 第1章 はじまりの森）" className={`${input} w-64`} />
            <input value={c.description} onChange={(e) => set(i, { description: e.target.value })} placeholder="説明（なくてもよい）" className={`${input} min-w-0 flex-1`} />
            <button onClick={() => move(i, -1)} disabled={i === 0} className="rounded border px-2 text-sm disabled:opacity-30" aria-label="上へ">
              ↑
            </button>
            <button onClick={() => move(i, 1)} disabled={i === chapters.length - 1} className="rounded border px-2 text-sm disabled:opacity-30" aria-label="下へ">
              ↓
            </button>
            <button onClick={() => remove(i)} className="rounded border border-red-300 px-2 text-sm text-red-700">
              削除
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={() => setChapters((cs) => [...cs, { id: null, title: `第${cs.length + 1}章`, description: "", sort_order: 0 }])}
          className="rounded border px-3 py-1 text-sm"
        >
          ＋ 章を追加
        </button>
        <button onClick={save} disabled={!dirty || saving} className="rounded bg-emerald-600 px-4 py-1 text-sm font-semibold text-white disabled:opacity-40">
          章を保存
        </button>
        {msg && <span className="text-sm">{msg}</span>}
      </div>
    </section>
  );
}
