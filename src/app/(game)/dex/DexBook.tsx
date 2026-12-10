"use client";

import { useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import type { Stats } from "@/lib/game/growth";
import type { PassiveNames } from "@/lib/game/equipment";
import { STAT_LABELS } from "@/lib/game/names";
import { describePassive, type PassiveRow } from "@/lib/game/passives";
import type { ResistanceLevelCode } from "@/lib/game/resistance";

type Resist = { name: string; level: ResistanceLevelCode };
/** 特別な組み合わせの親。name が null なら、まだ合成したことがない（「？？？」と属性・ランクだけ出す） */
export type DexRecipeParent = { name: string | null; rank: string | null; element: string };
export type DexRecipe =
  | { kind: "pair"; parents: [DexRecipeParent, DexRecipeParent] }
  | { kind: "quad"; parents: [[DexRecipeParent, DexRecipeParent], [DexRecipeParent, DexRecipeParent]] };
export type DexEntry =
  | { id: number; status: "unknown" | "seen"; name: string; recipes: DexRecipe[] }
  | {
      id: number;
      status: "owned";
      name: string;
      recipes: DexRecipe[];
      rank: string | null;
      element: string;
      size: number;
      description: string | null;
      imagePath: string | null;
      /** Lv50 のステータス（LP・合成のボーナスなし。ランクの成長倍率・サイズの倍率込み） */
      stats: Stats;
      skills: { id: number; name: string; description: string | null; category: string; mpCost: number; elementName: string | null; passives: PassiveRow[] }[];
      resist: { elements: Resist[]; statuses: Resist[]; types: Resist[] };
    };

/** 耐性の段階ごとの色（モンスター詳細と同じ） */
const RESIST_COLORS: Record<ResistanceLevelCode, string> = {
  weak: "border-red-400 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  normal: "border-black/10 opacity-60 dark:border-white/15",
  resist: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  adapt: "border-sky-500 bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  immune: "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  absorb: "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  reflect: "border-fuchsia-500 bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-200",
};
const STAT_ORDER = ["hp", "mp", "atk", "def", "int", "spd"] as const;

const parentName = (p: DexRecipeParent) =>
  p.name !== null ? (
    <span className="rounded bg-black/5 px-1.5 py-0.5 font-semibold dark:bg-white/10">{p.name}</span>
  ) : (
    <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
      <span className="font-semibold opacity-50">？？？</span>
      <span className="ml-1 text-xs opacity-70">
        {p.element} / {p.rank ? `ランク ${p.rank}` : "ランクなし"}
      </span>
    </span>
  );

/** 特別な組み合わせ（合成したことのある組み合わせは名前、まだなら「？？？」） */
function RecipeList({ recipes }: { recipes: DexRecipe[] }) {
  if (recipes.length === 0) return null;
  return (
    <section>
      <h3 className="mb-1 font-bold">
        特別な組み合わせ <span className="text-xs font-normal opacity-60">（合成したことのある組み合わせだけ名前がわかります。まだの組み合わせは属性とランクだけ）</span>
      </h3>
      <ul className="space-y-1 text-sm">
        {recipes.map((r, i) => (
          <li key={i} className="flex flex-wrap items-center gap-1.5 rounded-lg border border-black/10 px-3 py-2 dark:border-white/15">
            {r.kind === "pair" ? (
              <>
                {parentName(r.parents[0])} <span className="opacity-60">×</span> {parentName(r.parents[1])}
              </>
            ) : (
              <>
                <span className="text-xs opacity-60">4体合成</span>
                {r.parents.map((pair, j) => (
                  <span key={j} className="flex items-center gap-1">
                    {j > 0 && <span className="opacity-60">×</span>}
                    <span className="opacity-60">（</span>
                    {parentName(pair[0])} <span className="opacity-60">×</span> {parentName(pair[1])}
                    <span className="opacity-60">の子）</span>
                  </span>
                ))}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
const no = (id: number) => `No.${String(id).padStart(3, "0")}`;

/** プレイヤー用の図鑑 */
export function DexBook({ entries, names }: { entries: DexEntry[]; names: PassiveNames }) {
  const firstOwned = entries.find((e) => e.status === "owned");
  const [selected, setSelected] = useState<number | null>(firstOwned?.id ?? null);
  const [filter, setFilter] = useState<"all" | "owned" | "seen">("all");
  const owned = entries.filter((e) => e.status === "owned").length;
  const seen = entries.filter((e) => e.status !== "unknown").length;
  const current = entries.find((e) => e.id === selected);
  const shown = entries.filter((e) => filter === "all" || (filter === "owned" ? e.status === "owned" : e.status !== "unknown"));

  return (
    <div className="flex h-full min-h-0 gap-4">
      {/* 一覧 */}
      <aside className="flex w-80 shrink-0 flex-col gap-2">
        <h1 className="text-2xl font-bold">図鑑</h1>
        <p className="text-sm">
          入手 <span className="font-bold">{owned}</span> ・ 出会った <span className="font-bold">{seen}</span> / {entries.length} 種
        </p>
        <div className="flex gap-1 text-xs">
          {(
            [
              ["all", "すべて"],
              ["seen", "出会った"],
              ["owned", "入手した"],
            ] as const
          ).map(([k, v]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded px-2 py-1 ${filter === k ? "bg-emerald-600 text-white" : "bg-black/5 dark:bg-white/10"}`}>
              {v}
            </button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {shown.map((e) => (
            <li key={e.id}>
              <button
                onClick={() => setSelected(e.id)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm ${
                  selected === e.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-900 dark:hover:bg-white/10"
                }`}
              >
                <span className="w-14 shrink-0 font-mono text-xs opacity-70">{no(e.id)}</span>
                {e.status === "owned" ? (
                  <MonsterImage imagePath={e.imagePath} name={e.name} size={28} />
                ) : (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-black/10 text-xs dark:bg-white/10">?</span>
                )}
                <span className={`flex-1 truncate ${e.status === "unknown" ? "opacity-50" : ""}`}>{e.status === "unknown" ? "？？？" : e.name}</span>
                {e.status === "owned" && <span className="text-xs opacity-70">★</span>}
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs opacity-60">★ は入手したモンスター。出会っただけのモンスターは名前だけわかります。</p>
      </aside>

      {/* くわしく */}
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded-xl bg-white p-4 dark:bg-neutral-950">
        {!current ? (
          <p className="text-sm opacity-60">左の一覧からモンスターを選んでください。</p>
        ) : current.status !== "owned" ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <span className="flex h-32 w-32 items-center justify-center rounded-xl bg-black/10 text-6xl font-bold opacity-50 dark:bg-white/10">?</span>
            <p className="font-mono text-sm opacity-70">{no(current.id)}</p>
            <p className="text-2xl font-bold">{current.status === "seen" ? current.name : "？？？"}</p>
            <p className="text-sm opacity-70">
              {current.status === "seen" ? "出会ったことがあります。仲間にすると、くわしいことがわかります。" : "まだ出会ったことがありません。"}
            </p>
            <div className="w-full max-w-xl text-left">
              <RecipeList recipes={current.recipes} />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <section className="flex items-center gap-4">
              <MonsterImage imagePath={current.imagePath} name={current.name} size={112} />
              <div>
                <p className="font-mono text-sm opacity-70">{no(current.id)}</p>
                <h2 className="text-2xl font-bold">{current.name}</h2>
                <p className="text-sm opacity-80">
                  {current.rank ? `ランク ${current.rank}` : "ランクなし"} / {current.element} / サイズ {current.size}
                </p>
              </div>
            </section>
            {current.description && <p className="text-sm">{current.description}</p>}

            <RecipeList recipes={current.recipes} />

            <section>
              <h3 className="mb-1 font-bold">
                ステータス <span className="text-xs font-normal opacity-60">（Lv50。LP・合成のボーナス・パッシブ特技・装備なし）</span>
              </h3>
              <table className="w-full max-w-xl table-fixed text-center text-sm tabular-nums">
                <thead>
                  <tr className="text-xs opacity-70">
                    {STAT_ORDER.map((k) => (
                      <th key={k}>{STAT_LABELS[k]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="text-lg font-bold">
                    {STAT_ORDER.map((k) => (
                      <td key={k}>{current.stats[k]}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </section>

            <section>
              <h3 className="mb-1 font-bold">元々の特技</h3>
              {current.skills.length === 0 ? (
                <p className="text-sm opacity-60">覚えている特技はありません</p>
              ) : (
                <ul className="space-y-1">
                  {current.skills.map((k) => (
                    <li key={k.id} className="rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
                      <div className="flex items-center gap-2">
                        {k.category === "passive" && <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800 dark:bg-violet-950 dark:text-violet-200">パッシブ</span>}
                        <span className="font-semibold">{k.name}</span>
                        {k.elementName && <span className="text-xs opacity-60">{k.elementName}属性</span>}
                        {k.category !== "passive" && <span className="ml-auto text-xs opacity-70">MP {k.mpCost}</span>}
                      </div>
                      {k.description && <p className="text-xs opacity-80">{k.description}</p>}
                      {k.passives.length > 0 && (
                        <p className="text-xs text-violet-700 dark:text-violet-300">{k.passives.map((p) => describePassive(p, names)).join(" / ")}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="mb-1 font-bold">耐性</h3>
              {[
                { title: "属性", list: current.resist.elements },
                { title: "状態異常", list: current.resist.statuses },
                ...(current.resist.types.length ? [{ title: "特技のタイプ", list: current.resist.types }] : []),
              ].map(({ title, list }) => (
                <div key={title} className="mb-2">
                  <h4 className="mb-1 text-xs font-semibold opacity-70">{title}</h4>
                  <ul className="flex flex-wrap gap-1.5">
                    {list.map((r) => (
                      <li key={r.name} className={`rounded border px-2 py-0.5 text-xs ${RESIST_COLORS[r.level]}`}>
                        {r.name} <span className="font-semibold">{names.levels?.[r.level] ?? r.level}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
