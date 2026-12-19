"use client";

import { useState, useTransition } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

type Element = { id: number; name: string };
type Level = { code: string; name: string; multiplier: number; effect: string };
type Species = {
  id: number;
  name: string;
  rank: string | null;
  element_id: number | null;
};

const box =
  "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const btn =
  "rounded-md bg-emerald-600 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50";

/** 段階ごとの色（弱点は赤、耐性系は青、吸収・反射は紫） */
const LEVEL_COLOR: Record<string, string> = {
  weak: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  resist: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  adapt: "bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  immune:
    "bg-neutral-300 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100",
  absorb:
    "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  reflect:
    "bg-violet-200 text-violet-900 dark:bg-violet-900 dark:text-violet-100",
};

const key = (a: number, d: number) => `${a}-${d}`;

export function ElementEditor({
  elements: initialElements,
  matchups,
  overrides,
  species,
  levels,
}: {
  elements: Element[];
  matchups: {
    attack_element_id: number;
    defense_element_id: number;
    level: string;
  }[];
  overrides: { species_id: number; element_id: number; level: string }[];
  species: Species[];
  levels: Level[];
}) {
  const [elements, setElements] = useState(initialElements);
  const [names, setNames] =
    useState<{ id: number | null; name: string }[]>(initialElements);
  // すくみ: "攻撃-受ける側" → 段階（ないものは普通）
  const [grid, setGrid] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      matchups.map((m) => [
        key(m.attack_element_id, m.defense_element_id),
        m.level,
      ]),
    ),
  );
  // 種族ごとの上書き: 攻撃の属性 → 種族 → 段階（ないものはすくみどおり）
  const [over, setOver] = useState<Record<number, Record<number, string>>>(
    () => {
      const g: Record<number, Record<number, string>> = {};
      for (const o of overrides)
        (g[o.element_id] ??= {})[o.species_id] = o.level;
      return g;
    },
  );
  const [current, setCurrent] = useState<number | null>(
    initialElements[0]?.id ?? null,
  );
  const [filter, setFilter] = useState("");
  const [onlyOverrides, setOnlyOverrides] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const levelOf = (code: string) => levels.find((l) => l.code === code);
  const label = (code: string) => {
    const l = levelOf(code);
    if (!l) return code;
    return l.effect === "damage" ? `${l.name} ×${l.multiplier}` : l.name;
  };
  const elementName = (id: number | null) =>
    id === null
      ? "属性なし"
      : (elements.find((e) => e.id === id)?.name ?? `#${id}`);
  const speciesCount = (id: number) =>
    species.filter((s) => s.element_id === id).length;
  const run = (
    ok: string,
    f: () => Promise<{ error: { message: string } | null }>,
  ) => {
    setMessage(null);
    startTransition(async () => {
      const { error } = await f();
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: ok });
    });
  };

  const saveNames = () => {
    if (names.some((n) => !n.name.trim()))
      return setMessage({ text: "属性の名前を入れてください", error: true });
    run("属性の名前を保存しました", async () => {
      const supabase = createClient();
      const res = await supabase.rpc("save_elements", {
        p_elements: names as unknown as Json,
      });
      if (res.error) return res;
      // 新しく足した属性の番号を読み直す
      const { data } = await supabase
        .from("Elements")
        .select("id, name")
        .order("id");
      setElements(data ?? []);
      setNames(data ?? []);
      return { error: null };
    });
  };

  const saveMatchups = () =>
    run("属性のすくみを保存しました", async () =>
      createClient().rpc("save_element_matchups", {
        p_matchups: Object.entries(grid).map(([k, level]) => {
          const [attack, defense] = k.split("-").map(Number);
          return { attack, defense, level };
        }) as unknown as Json,
      }),
    );

  const saveOverrides = () => {
    if (current === null) return;
    run(
      `${elementName(current)}の攻撃への、種族ごとの耐性を保存しました`,
      async () =>
        createClient().rpc("save_element_resistances", {
          p_element_id: current,
          p_levels: (over[current] ?? {}) as unknown as Json,
        }),
    );
  };

  const shownSpecies = species.filter(
    (s) =>
      (!filter.trim() || s.name.includes(filter.trim())) &&
      (!onlyOverrides || (current !== null && over[current]?.[s.id])),
  );

  return (
    <div className="max-w-6xl space-y-6 p-4">
      {message && (
        <p
          className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}
        >
          {message.text}
        </p>
      )}

      <section className="space-y-3 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">属性のすくみ</h2>
        <p className="text-xs opacity-70">
          行の属性の特技で、列の属性のモンスターを攻撃したときの耐性です。登録のない組み合わせは普通（等倍）。無属性の特技は、すくみに関係なく普通です（種族ごとの上書きもかかりません）。
        </p>
        <div className="overflow-x-auto">
          <table className="border-collapse text-sm">
            <thead>
              <tr>
                <th className="p-1 text-left text-xs font-normal opacity-60">
                  攻撃 ＼ 受ける側
                </th>
                {elements.map((d) => (
                  <th key={d.id} className="p-1 text-center">
                    {d.name}
                    <span className="block text-xs font-normal opacity-60">
                      {speciesCount(d.id)} 種
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {elements.map((a) => (
                <tr key={a.id}>
                  <th className="p-1 pr-3 text-right">{a.name}</th>
                  {elements.map((d) => {
                    const v = grid[key(a.id, d.id)] ?? "normal";
                    return (
                      <td key={d.id} className="p-0.5">
                        <select
                          aria-label={`${a.name}→${d.name}`}
                          value={v}
                          onChange={(e) =>
                            setGrid((g) => ({
                              ...g,
                              [key(a.id, d.id)]: e.target.value,
                            }))
                          }
                          className={`w-full min-w-[6.5rem] rounded border border-black/10 px-1 py-1 text-xs dark:border-white/15 ${LEVEL_COLOR[v] ?? "bg-white dark:bg-neutral-900"}`}
                        >
                          {levels.map((l) => (
                            <option key={l.code} value={l.code}>
                              {label(l.code)}
                            </option>
                          ))}
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button onClick={saveMatchups} disabled={pending} className={btn}>
          すくみを保存
        </button>
      </section>

      <section className="space-y-3 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold">種族ごとの例外</h2>
          <select
            value={current ?? ""}
            onChange={(e) => setCurrent(Number(e.target.value))}
            className={box}
          >
            {elements.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}の攻撃
              </option>
            ))}
          </select>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="名前でしぼりこむ"
            className={`${box} w-40`}
          />
          <label className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={onlyOverrides}
              onChange={(e) => setOnlyOverrides(e.target.checked)}
            />
            例外のある種族だけ
          </label>
        </div>
        <p className="text-xs opacity-70">
          「すくみどおり」以外を選ぶと、その種族だけ、すくみより優先されます（例:
          水の種族だけど、この種族は雷が弱点）。
        </p>
        {current !== null && (
          <>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-1 text-sm">
              {shownSpecies.map((s) => {
                const base =
                  s.element_id === null
                    ? "normal"
                    : (grid[key(current, s.element_id)] ?? "normal");
                const v = over[current]?.[s.id] ?? "";
                return (
                  <li key={s.id} className="flex items-center gap-2">
                    <span
                      className={`flex-1 truncate ${v ? "font-semibold" : "opacity-70"}`}
                    >
                      {s.name}
                      <span className="ml-1 text-xs opacity-60">
                        {elementName(s.element_id)}
                        {s.rank && ` / ${s.rank}`}
                      </span>
                    </span>
                    <select
                      value={v}
                      onChange={(e) =>
                        setOver((g) => {
                          const m = { ...(g[current] ?? {}) };
                          if (e.target.value) m[s.id] = e.target.value;
                          else delete m[s.id];
                          return { ...g, [current]: m };
                        })
                      }
                      className={`${box} text-xs ${v ? (LEVEL_COLOR[v] ?? "") : ""}`}
                    >
                      <option value="">すくみどおり（{label(base)}）</option>
                      {levels.map((l) => (
                        <option key={l.code} value={l.code}>
                          {label(l.code)}
                        </option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
            {shownSpecies.length === 0 && (
              <p className="text-sm opacity-60">該当する種族はいません</p>
            )}
            <button onClick={saveOverrides} disabled={pending} className={btn}>
              {elementName(current)}の例外を保存
            </button>
          </>
        )}
      </section>

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-bold">属性の名前</h2>
        <p className="text-xs opacity-70">
          名前の変更と追加ができます（パッシブ・装備などの設定が一緒に消えてしまうので、属性を消すことはできません）。
        </p>
        <ul className="space-y-1 text-sm">
          {names.map((n, i) => (
            <li key={n.id ?? `new-${i}`} className="flex items-center gap-2">
              <input
                value={n.name}
                onChange={(e) =>
                  setNames((l) =>
                    l.map((x, j) =>
                      j === i ? { ...x, name: e.target.value } : x,
                    ),
                  )
                }
                className={`${box} w-40`}
              />
              <span className="text-xs opacity-60">
                {n.id === null
                  ? "（保存すると追加）"
                  : `モンスター ${speciesCount(n.id)} 種`}
              </span>
              {n.id === null && (
                <button
                  onClick={() => setNames((l) => l.filter((_, j) => j !== i))}
                  className="text-xs text-red-600 underline"
                >
                  やめる
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <button
            onClick={() => setNames((l) => [...l, { id: null, name: "" }])}
            className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
          >
            ＋ 属性を足す
          </button>
          <button onClick={saveNames} disabled={pending} className={btn}>
            名前を保存
          </button>
        </div>
      </section>
    </div>
  );
}
