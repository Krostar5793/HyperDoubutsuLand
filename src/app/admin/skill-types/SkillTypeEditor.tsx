"use client";

import { useState, useTransition } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

type Type = { id: number | null; name: string };
type Species = { id: number; name: string; rank: string | null };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

export function SkillTypeEditor({
  types,
  species,
  resist,
  levels,
  usedBy,
}: {
  types: { id: number; name: string }[];
  species: Species[];
  resist: { species_id: number; skill_type_id: number; level: string }[];
  levels: { code: string; name: string }[];
  usedBy: { name: string; typeId: number }[];
}) {
  const [list, setList] = useState<Type[]>(types);
  // 保存済みのタイプ（消したかどうかの比較に使う。保存するたびに読み直す）
  const [savedTypes, setSavedTypes] = useState(types);
  const [current, setCurrent] = useState<number | null>(types[0]?.id ?? null);
  // タイプ id → 種族 id → 段階
  const [grid, setGrid] = useState<Record<number, Record<number, string>>>(() => {
    const g: Record<number, Record<number, string>> = {};
    for (const r of resist) (g[r.skill_type_id] ??= {})[r.species_id] = r.level;
    return g;
  });
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const saveTypes = () => {
    setMessage(null);
    if (list.some((t) => !t.name.trim())) return setMessage({ text: "タイプの名前を入れてください", error: true });
    const removed = savedTypes.filter((t) => !list.some((x) => x.id === t.id));
    if (removed.length && !confirm(`${removed.map((t) => t.name).join("・")} を消します。そのタイプの特技はタイプなしになり、耐性の設定も消えます。よろしいですか？`)) return;
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.rpc("save_skill_types", { p_types: list as unknown as Json });
      if (error) return setMessage({ text: error.message, error: true });
      // 新しく足したタイプに付いた番号を読み直す（次に保存するとき、同じタイプを作り直さないように）
      const { data } = await supabase.from("Skill_Types").select("id, name").order("sort_order");
      const fresh = data ?? [];
      setList(fresh);
      setSavedTypes(fresh);
      if (current === null || !fresh.some((t) => t.id === current)) setCurrent(fresh[0]?.id ?? null);
      notifyChanged();
      setMessage({ text: "タイプを保存しました" });
    });
  };

  const saveResist = () => {
    if (current === null) return;
    setMessage(null);
    startTransition(async () => {
      const { error } = await createClient().rpc("save_type_resistances", { p_skill_type_id: current, p_levels: (grid[current] ?? {}) as unknown as Json });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: `${list.find((t) => t.id === current)?.name} の耐性を保存しました` });
    });
  };

  const saved = list.filter((t): t is { id: number; name: string } => t.id !== null);

  return (
    <div className="max-w-5xl space-y-6 p-4">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">タイプの一覧</h2>
        {list.length === 0 && <p className="text-sm opacity-60">まだありません</p>}
        <ul className="space-y-1 text-sm">
          {list.map((t, i) => (
            <li key={t.id ?? `new-${i}`} className="flex items-center gap-2">
              <input value={t.name} onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={`${box} w-48`} />
              <span className="text-xs opacity-60">
                {t.id === null ? "（保存すると追加）" : usedBy.filter((u) => u.typeId === t.id).map((u) => u.name).join("・") || "このタイプの特技はまだありません"}
              </span>
              <button onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="ml-auto text-xs text-red-600 underline">
                消す
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <button onClick={() => setList((l) => [...l, { id: null, name: "" }])} className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400">
            ＋ タイプを足す
          </button>
          <button onClick={saveTypes} disabled={pending} className="rounded-md bg-emerald-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50">
            タイプを保存
          </button>
        </div>
      </section>

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <div className="flex items-center gap-2">
          <h2 className="font-bold">種族ごとの耐性</h2>
          <select value={current ?? ""} onChange={(e) => setCurrent(Number(e.target.value))} className={box}>
            {saved.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <span className="text-xs opacity-60">
            （登録のないものは普通。吸収・反射は、属性・状態異常の耐性より優先して等倍で吸収・反射する。状態異常は反射なら反射、吸収なら無効）
          </span>
        </div>
        {current === null ? (
          <p className="text-sm opacity-60">先にタイプを作って保存してください。</p>
        ) : (
          <>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-1 text-sm">
              {species.map((s) => {
                const level = grid[current]?.[s.id] ?? "normal";
                return (
                  <li key={s.id} className="flex items-center gap-2">
                    <span className={`flex-1 truncate ${level === "normal" ? "opacity-60" : "font-semibold"}`}>
                      {s.name}
                      {s.rank && <span className="ml-1 text-xs opacity-60">{s.rank}</span>}
                    </span>
                    <select
                      value={level}
                      onChange={(e) => setGrid((g) => ({ ...g, [current]: { ...(g[current] ?? {}), [s.id]: e.target.value } }))}
                      className={box}
                    >
                      {levels.map((l) => (
                        <option key={l.code} value={l.code}>{l.name}</option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
            <button onClick={saveResist} disabled={pending} className="rounded-md bg-emerald-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50">
              耐性を保存
            </button>
          </>
        )}
      </section>
    </div>
  );
}
