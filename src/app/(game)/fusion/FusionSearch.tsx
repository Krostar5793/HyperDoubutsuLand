"use client";

import { useEffect, useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { FUSION } from "@/lib/game/fusion";
import type { FusionSearch as SearchData, SearchRecipeParent } from "@/lib/game/fusion-server";
import { RANKS } from "@/lib/game/ranks";
import { searchFusionAction } from "./actions";
import type { LabMonster } from "./FusionLab";

const box = "rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900";
const KIND_LABEL = { normal: "", rankup: "ランクアップ", recipe: "特別な組み合わせ", quad: "4体合成" } as const;

type Species = SearchData["species"][number];

/**
 * 検索合成: 子の種族を（親が仲間にいるか・ランク・属性・サイズで）絞り込んで選び、
 * 今の仲間でできる親の組み合わせから選ぶ。選んだら通常の合成の画面へ（親と子を選んだ状態で）
 */
export function FusionSearch({
  monsters,
  elementNames,
  onPick,
}: {
  monsters: LabMonster[];
  elementNames: Record<string, string>;
  onPick: (parents: [string, string], childSpeciesId: number) => void;
}) {
  const [data, setData] = useState<SearchData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [owned, setOwned] = useState<"" | "yes">("");
  const [rank, setRank] = useState("");
  const [element, setElement] = useState("");
  const [size, setSize] = useState("");
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    searchFusionAction().then((res) => (res.error ? setError(res.error) : setData(res.search ?? null)));
  }, []);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="text-sm opacity-70">合成できる組み合わせを調べています…</p>;

  const elementLabel = (id: number | null) => (id === null ? "属性なし" : `${elementNames[id] ?? "？"}属性`);
  const shown = data.species.filter(
    (s) =>
      (!owned || s.pairTotal > 0) &&
      (!rank || (s.rank ?? "-") === rank) &&
      (!element || String(s.elementId ?? "-") === element) &&
      (!size || String(s.size) === size),
  );
  const elementOptions = [...new Set(data.species.map((s) => String(s.elementId ?? "-")))];
  const sizeOptions = [...new Set(data.species.map((s) => s.size))].sort((a, b) => a - b);
  const current = data.species.find((s) => s.id === selected) ?? null;
  const monster = (id: string) => monsters.find((m) => m.id === id);

  return (
    <div className="grid grid-cols-[1fr_440px] gap-4">
      {/* 子を選ぶ */}
      <section>
        <h2 className="mb-2 font-bold">生み出したいモンスターを選ぶ</h2>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <select value={owned} onChange={(e) => setOwned(e.target.value as "" | "yes")} className={box} aria-label="親が仲間にいる">
            <option value="">親: 指定なし</option>
            <option value="yes">親が仲間にいる</option>
          </select>
          <select value={rank} onChange={(e) => setRank(e.target.value)} className={box} aria-label="子のランク">
            <option value="">ランク: 指定なし</option>
            {RANKS.map((r) => (
              <option key={r} value={r}>
                ランク {r}
              </option>
            ))}
          </select>
          <select value={element} onChange={(e) => setElement(e.target.value)} className={box} aria-label="子の属性">
            <option value="">属性: 指定なし</option>
            {elementOptions.map((el) => (
              <option key={el} value={el}>
                {el === "-" ? "属性なし" : `${elementNames[el] ?? "？"}属性`}
              </option>
            ))}
          </select>
          <select value={size} onChange={(e) => setSize(e.target.value)} className={box} aria-label="子のサイズ">
            <option value="">サイズ: 指定なし</option>
            {sizeOptions.map((n) => (
              <option key={n} value={n}>
                サイズ {n}
              </option>
            ))}
          </select>
          <span className="text-xs opacity-60">{shown.length} 種</span>
        </div>
        <p className="mb-2 text-xs opacity-60">
          出てくるのは、図鑑で出会ったことのあるモンスターと、今の仲間（Lv{FUSION.minParentLevel} 以上）で生み出せるモンスターです。
        </p>
        {shown.length === 0 && <p className="text-sm opacity-70">条件に合うモンスターがいません。</p>}
        <ul className="grid max-h-[520px] grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2 overflow-y-auto pr-1">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => setSelected(s.id)}
                className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm ${
                  selected === s.id ? "border-emerald-500 ring-2 ring-emerald-500" : "border-black/10 bg-white dark:border-white/15 dark:bg-neutral-900"
                }`}
              >
                <MonsterImage imagePath={s.imagePath} name={s.name} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.name}</span>
                  <span className="block text-xs opacity-70">
                    {s.rank ?? "-"} / {elementLabel(s.elementId)} / サイズ {s.size}
                  </span>
                </span>
                {s.pairTotal > 0 ? (
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                    {s.pairTotal} 組
                  </span>
                ) : (
                  <span className="shrink-0 text-xs opacity-50">今は無理</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* 親の組み合わせ */}
      <section className="space-y-3">
        {!current ? (
          <p className="text-sm opacity-70">左から生み出したいモンスターを選んでください。</p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <MonsterImage imagePath={current.imagePath} name={current.name} size={64} />
              <div>
                <h2 className="text-lg font-bold">{current.name}</h2>
                <p className="text-sm opacity-70">
                  ランク {current.rank ?? "-"} / {elementLabel(current.elementId)} / サイズ {current.size}
                </p>
              </div>
            </div>
            {current.pairs.length > 0 ? (
              <div>
                <h3 className="mb-1 font-bold">
                  合成できる親の組み合わせ{" "}
                  <span className="text-xs font-normal opacity-60">
                    （{current.pairTotal} 組{current.pairTotal > current.pairs.length ? `。レベルの合計が低い順に ${current.pairs.length} 組まで` : "。レベルの合計が低い順"}）
                  </span>
                </h3>
                <ul className="max-h-[440px] space-y-1 overflow-y-auto pr-1">
                  {current.pairs.map((p) => (
                    <li key={`${p.a}-${p.b}`}>
                      <button
                        onClick={() => onPick([p.a, p.b], current.id)}
                        className="flex w-full items-center gap-2 rounded-lg border border-black/10 bg-white px-2 py-1.5 text-left text-sm hover:border-emerald-500 dark:border-white/15 dark:bg-neutral-900"
                      >
                        <span className="min-w-0 flex-1">
                          {[p.a, p.b].map((id, i) => {
                            const m = monster(id);
                            return (
                              <span key={id}>
                                {i > 0 && <span className="mx-1 opacity-60">×</span>}
                                <span className="font-semibold">{m?.name ?? "？"}</span>
                                <span className="ml-1 text-xs opacity-70">
                                  Lv{m?.level} / {m?.place}
                                </span>
                              </span>
                            );
                          })}
                        </span>
                        {KIND_LABEL[p.kind] && (
                          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                            {KIND_LABEL[p.kind]}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs opacity-60">組み合わせを選ぶと、その 2 体を親にした合成の画面へ進みます（特技を選んでから合成します）。</p>
              </div>
            ) : (
              <Hints species={current} rankupSums={data.rankupSums} elementLabel={elementLabel} />
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** 今の仲間では作れないときの、作り方の目安 */
function Hints({
  species: s,
  rankupSums,
  elementLabel,
}: {
  species: Species;
  rankupSums: Record<string, number | null>;
  elementLabel: (id: number | null) => string;
}) {
  const parent = (p: SearchRecipeParent) => (
    <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
      {p.name ?? <span className="opacity-50">？？？</span>}
      {p.name === null && (
        <span className="ml-1 text-xs opacity-70">
          {elementLabel(p.elementId)} / {p.rank ? `ランク ${p.rank}` : "ランクなし"}
        </span>
      )}
    </span>
  );
  // ランクアップ: 1 つ下のランクどうしで、レベル合計が基準以上
  const lower = s.rank ? RANKS[RANKS.indexOf(s.rank as (typeof RANKS)[number]) + 1] : undefined;
  const sum = lower ? rankupSums[lower] : null;
  const lines: React.ReactNode[] = [];
  if (s.hints.normal && s.rank) {
    lines.push(`「${elementLabel(s.elementId)}」のモンスターを含む 2 体で、低い方のランクが ${s.rank}`);
    if (lower && sum) lines.push(`「${elementLabel(s.elementId)}」のモンスターを含む、ランク ${lower} どうしの 2 体で、レベルの合計が ${sum} 以上（ランクアップ）`);
  }
  for (const r of s.hints.recipes) {
    lines.push(
      <span className="flex flex-wrap items-center gap-1">
        {parent(r[0])} <span className="opacity-60">×</span> {parent(r[1])}
        <span className="text-xs opacity-60">（特別な組み合わせ）</span>
      </span>,
    );
  }
  for (const q of s.hints.quads) {
    lines.push(
      <span className="flex flex-wrap items-center gap-1">
        <span className="opacity-60">（</span>
        {parent(q[0][0])} × {parent(q[0][1])}
        <span className="opacity-60">の子）×（</span>
        {parent(q[1][0])} × {parent(q[1][1])}
        <span className="opacity-60">の子）</span>
        <span className="text-xs opacity-60">（4体合成）</span>
      </span>,
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="rounded-lg bg-black/5 p-3 dark:bg-white/10">今の仲間（Lv{FUSION.minParentLevel} 以上）では生み出せません。</p>
      <h3 className="font-bold">生み出し方の目安</h3>
      {lines.length === 0 ? (
        <p className="opacity-70">合成では生まれないモンスターです。</p>
      ) : (
        <ul className="space-y-1">
          {lines.map((l, i) => (
            <li key={i} className="rounded border border-black/10 px-2 py-1.5 dark:border-white/15">
              {l}
            </li>
          ))}
        </ul>
      )}
      {s.hints.normal && <p className="text-xs opacity-60">親と同じ種族は、どの組み合わせでもいつでも生み出せます。</p>}
    </div>
  );
}
