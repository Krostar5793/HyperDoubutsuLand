"use client";

import { SortDirButton, type SortDir } from "@/components/SortDirButton";
import { useMemo, useState } from "react";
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
/** 出没エリア。rate は通常の戦闘でその種族が選ばれる割合（0〜1。ボスは null） */
export type DexHabitat = { area: string; kind: "story" | "event"; boss: boolean; minLevel: number; maxLevel: number; rate: number | null };
/** ドロップアイテム（その種族から手に入れたことのあるものだけ名前。まだなら null で「？？？」） */
export type DexDrops = { normal: (string | null)[]; rare: (string | null)[] };
export type DexEntry =
  | { id: number; status: "unknown" | "seen"; name: string; recipes: DexRecipe[]; habitats: DexHabitat[]; drops: DexDrops }
  | {
      id: number;
      status: "owned";
      name: string;
      recipes: DexRecipe[];
      habitats: DexHabitat[];
      drops: DexDrops;
      rank: string | null;
      element: string;
      size: number;
      description: string | null;
      imagePath: string | null;
      /** Lv50 のステータス（LP・合成のボーナスなし。ランクの成長倍率・サイズの倍率込み） */
      stats: Stats;
      skills: { id: number; name: string; description: string | null; statText: string | null; category: string; mpCost: number; slotCost: number; typeName: string | null; elementName: string | null; passives: PassiveRow[] }[];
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

/** 耐性の絞り込み: どの耐性（種類と名前）を、どの段階で絞るか */
type ResistGroup = keyof Extract<DexEntry, { status: "owned" }>["resist"];
type ResistCond = { key: string; group: ResistGroup; name: string; level: ResistCondLevel };
const RESIST_GROUPS: [ResistGroup, string][] = [
  ["elements", "属性"],
  ["statuses", "状態異常"],
  ["types", "特技のタイプ"],
];
/** 耐性の強さ（反射・吸収は無効の 1 つ上） */
const RESIST_STRENGTH: Record<ResistanceLevelCode, number> = { weak: 0, normal: 1, resist: 2, adapt: 3, immune: 4, absorb: 5, reflect: 5 };
const RESIST_COND_LEVELS = {
  weak: { label: "弱点", test: (l: ResistanceLevelCode) => l === "weak" },
  not_weak: { label: "弱点でない", test: (l: ResistanceLevelCode) => l !== "weak" },
  normal: { label: "普通", test: (l: ResistanceLevelCode) => l === "normal" },
  resist_up: { label: "耐性以上", test: (l: ResistanceLevelCode) => RESIST_STRENGTH[l] >= 2 },
  adapt_up: { label: "適応以上", test: (l: ResistanceLevelCode) => RESIST_STRENGTH[l] >= 3 },
  immune_up: { label: "無効以上", test: (l: ResistanceLevelCode) => RESIST_STRENGTH[l] >= 4 },
  absorb: { label: "吸収", test: (l: ResistanceLevelCode) => l === "absorb" },
  reflect: { label: "反射", test: (l: ResistanceLevelCode) => l === "reflect" },
} as const;
type ResistCondLevel = keyof typeof RESIST_COND_LEVELS;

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

/** ドロップアイテム（出会ったことのある種族だけ）。手に入れたことのあるものだけ名前、まだのものは「？？？」。ない場合は「なし」 */
function DropList({ drops }: { drops: DexDrops }) {
  const row = (label: string, list: (string | null)[], rare: boolean) => (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      <span className={`w-24 shrink-0 text-xs font-semibold ${rare ? "text-fuchsia-700 dark:text-fuchsia-300" : "opacity-70"}`}>{label}</span>
      {list.length === 0 ? (
        <span className="opacity-60">なし</span>
      ) : (
        list.map((name, i) => (
          <span
            key={i}
            className={`rounded-lg border px-2.5 py-0.5 ${
              name === null
                ? "border-dashed border-black/20 opacity-50 dark:border-white/20"
                : rare
                  ? "border-fuchsia-400 bg-fuchsia-50 text-fuchsia-900 dark:bg-fuchsia-950 dark:text-fuchsia-100"
                  : "border-black/10 dark:border-white/15"
            }`}
          >
            {name ?? "？？？"}
          </span>
        ))
      )}
    </div>
  );
  return (
    <section>
      <h3 className="mb-1 font-bold">
        ドロップアイテム <span className="text-xs font-normal opacity-60">（このモンスターから手に入れたことのあるものだけ名前がわかります）</span>
      </h3>
      <div className="space-y-1">
        {row("通常ドロップ", drops.normal, false)}
        {row("レアドロップ", drops.rare, true)}
      </div>
    </section>
  );
}

/** 出没エリア（出会ったことのある種族だけ） */
function HabitatList({ habitats }: { habitats: DexHabitat[] }) {
  return (
    <section>
      <h3 className="mb-1 font-bold">
        出没エリア <span className="text-xs font-normal opacity-60">（出やすさは、通常の戦闘で出てくる 1 体がこのモンスターになる割合）</span>
      </h3>
      {habitats.length === 0 ? (
        <p className="text-sm opacity-60">今の探索エリアには出てきません</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5 text-sm">
          {habitats.map((h, i) => (
            <li key={i} className="rounded-lg border border-black/10 px-2.5 py-1 dark:border-white/15">
              <span className={`mr-1.5 rounded px-1 text-xs ${h.kind === "event" ? "bg-amber-500 text-white" : "bg-emerald-600 text-white"}`}>
                {h.kind === "event" ? "イベント" : "ストーリー"}
              </span>
              <span className="font-semibold">{h.area}</span>
              <span className="ml-1.5 text-xs opacity-75">
                {h.boss ? `ボス Lv${h.minLevel}` : `Lv${h.minLevel}${h.maxLevel !== h.minLevel ? `〜${h.maxLevel}` : ""} ・ 出やすさ ${Number(((h.rate ?? 0) * 100).toPrecision(2))}%`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type SortKey = "id" | "hp" | "mp" | "atk" | "def" | "int" | "spd" | "total";
const SORTS: [SortKey, string][] = [
  ["id", "番号"],
  ...STAT_ORDER.map((k): [SortKey, string] => [k, STAT_LABELS[k]]),
  ["total", "ステータス合計"],
];
const statTotal = (s: Stats) => STAT_ORDER.reduce((n, k) => n + s[k], 0);

/** プレイヤー用の図鑑 */
export function DexBook({ entries, names, rankOrder = [] }: { entries: DexEntry[]; names: PassiveNames; rankOrder?: string[] }) {
  const firstOwned = entries.find((e) => e.status === "owned");
  const [selected, setSelected] = useState<number | null>(firstOwned?.id ?? null);
  const [filter, setFilter] = useState<"all" | "owned" | "seen">("all");
  const [query, setQuery] = useState("");
  const [rank, setRank] = useState("");
  const [element, setElement] = useState("");
  const [resistConds, setResistConds] = useState<ResistCond[]>([]);
  const [sort, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  // 番号は小さい順、ステータスは高い順からはじめる
  const setSort = (k: SortKey) => {
    setSortKey(k);
    setSortDir(k === "id" ? "asc" : "desc");
  };
  const owned = entries.filter((e) => e.status === "owned").length;
  const seen = entries.filter((e) => e.status !== "unknown").length;
  const current = entries.find((e) => e.id === selected);
  // 検索の対象: 名前・出没エリア（出会った種族）、特技の名前・説明・パッシブの効果（入手した種族）
  const searchText = useMemo(
    () =>
      new Map(
        entries.map((e) => [
          e.id,
          e.status === "unknown"
            ? ""
            : [
                e.name,
                ...e.habitats.map((h) => h.area),
                ...(e.status === "owned"
                  ? e.skills.flatMap((k) => [k.name, k.description ?? "", ...k.passives.map((p) => describePassive(p, names))])
                  : []),
              ]
                .join("\n")
                .toLowerCase(),
        ]),
      ),
    [entries, names],
  );
  // ランクの並び順（管理画面の並び順。ないものは後ろ）
  const rankPos = (r: string) => (rankOrder.includes(r) ? rankOrder.indexOf(r) : rankOrder.length);
  const rankOptions = [...new Set(entries.flatMap((e) => (e.status === "owned" && e.rank ? [e.rank] : [])))].sort(
    (a, b) => rankPos(a) - rankPos(b) || a.localeCompare(b),
  );
  const elementOptions = [...new Set(entries.flatMap((e) => (e.status === "owned" ? [e.element] : [])))];
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // 耐性の絞り込みの選択肢（耐性の並びはどの種族も同じなので、入手した最初の種族から取る）
  const resistTargets = firstOwned?.status === "owned" ? firstOwned.resist : null;
  const narrowed = Boolean(words.length || rank || element || resistConds.length);
  const statOf = (e: DexEntry) => (e.status !== "owned" || sort === "id" ? null : sort === "total" ? statTotal(e.stats) : e.stats[sort]);
  const shown = entries
    .filter((e) => filter === "all" || (filter === "owned" ? e.status === "owned" : e.status !== "unknown"))
    .filter((e) => words.every((w) => searchText.get(e.id)?.includes(w)))
    .filter((e) => !rank || (e.status === "owned" && e.rank === rank))
    .filter((e) => !element || (e.status === "owned" && e.element === element))
    // 耐性の条件はすべて満たすもの（入手した種族だけ）
    .filter(
      (e) =>
        !resistConds.length ||
        (e.status === "owned" &&
          resistConds.every((c) => {
            const r = e.resist[c.group].find((x) => x.name === c.name);
            return r ? RESIST_COND_LEVELS[c.level].test(r.level) : false;
          })),
    )
    // 番号順、またはステータス順（ステータスのわからない種族は、どちらの向きでもうしろに番号順）
    .sort((a, b) => {
      const sign = sortDir === "asc" ? 1 : -1;
      if (sort === "id") return (a.id - b.id) * sign;
      const x = statOf(a);
      const y = statOf(b);
      if (x === null || y === null) return x === y ? a.id - b.id : x === null ? 1 : -1;
      return (x - y) * sign || a.id - b.id;
    });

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
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="名前・特技・パッシブ・エリアで検索"
          className="rounded border border-black/15 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900"
        />
        <div className="flex gap-1 text-xs">
          <select value={rank} onChange={(e) => setRank(e.target.value)} className="min-w-0 flex-1 rounded border border-black/15 bg-white px-1 py-1 dark:border-white/20 dark:bg-neutral-900">
            <option value="">ランク</option>
            {rankOptions.map((r) => (
              <option key={r} value={r}>
                ランク {r}
              </option>
            ))}
          </select>
          <select value={element} onChange={(e) => setElement(e.target.value)} className="min-w-0 flex-1 rounded border border-black/15 bg-white px-1 py-1 dark:border-white/20 dark:bg-neutral-900">
            <option value="">属性</option>
            {elementOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="min-w-0 flex-1 rounded border border-black/15 bg-white px-1 py-1 dark:border-white/20 dark:bg-neutral-900">
            {SORTS.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <SortDirButton dir={sortDir} onChange={setSortDir} className="px-1 text-xs" />
        </div>
        {resistTargets && (
          <div className="space-y-1 text-xs">
            {resistConds.map((c, i) => (
              <div key={i} className="flex items-center gap-1">
                <select
                  value={c.key}
                  onChange={(e) => {
                    const [group, ...rest] = e.target.value.split(":");
                    setResistConds(resistConds.map((x, j) => (j === i ? { ...x, key: e.target.value, group: group as ResistGroup, name: rest.join(":") } : x)));
                  }}
                  aria-label="絞り込む耐性"
                  className="min-w-0 flex-1 rounded border border-black/15 bg-white px-1 py-1 dark:border-white/20 dark:bg-neutral-900"
                >
                  {RESIST_GROUPS.map(([g, label]) =>
                    resistTargets[g].length ? (
                      <optgroup key={g} label={label}>
                        {resistTargets[g].map((r) => (
                          <option key={r.name} value={`${g}:${r.name}`}>
                            {r.name}
                          </option>
                        ))}
                      </optgroup>
                    ) : null,
                  )}
                </select>
                <select
                  value={c.level}
                  onChange={(e) => setResistConds(resistConds.map((x, j) => (j === i ? { ...x, level: e.target.value as ResistCondLevel } : x)))}
                  aria-label="耐性の段階"
                  className="min-w-0 rounded border border-black/15 bg-white px-1 py-1 dark:border-white/20 dark:bg-neutral-900"
                >
                  {Object.entries(RESIST_COND_LEVELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setResistConds(resistConds.filter((_, j) => j !== i))}
                  aria-label="この条件を消す"
                  className="shrink-0 rounded px-1.5 py-1 hover:bg-black/10 dark:hover:bg-white/15"
                >
                  ×
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  const g = RESIST_GROUPS.find(([k]) => resistTargets[k].length)?.[0];
                  if (!g) return;
                  const name = resistTargets[g][0].name;
                  setResistConds([...resistConds, { key: `${g}:${name}`, group: g, name, level: "resist_up" }]);
                }}
                className="rounded bg-black/5 px-2 py-1 dark:bg-white/10"
              >
                ＋ 耐性で絞り込む
              </button>
              {resistConds.length > 0 && (
                <button onClick={() => setResistConds([])} className="rounded px-2 py-1 underline opacity-70">
                  条件をすべて消す
                </button>
              )}
            </div>
          </div>
        )}
        {narrowed && (
          <p className="text-xs opacity-70">
            {shown.length} 種が見つかりました{(rank || element || resistConds.length > 0) && "（ランク・属性・耐性・特技は入手した種族だけ）"}
          </p>
        )}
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
                {statOf(e) !== null && <span className="text-xs tabular-nums opacity-80">{statOf(e)}</span>}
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
            <div className="w-full max-w-xl space-y-4 text-left">
              {current.status === "seen" && <HabitatList habitats={current.habitats} />}
              {current.status === "seen" && <DropList drops={current.drops} />}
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

            <HabitatList habitats={current.habitats} />

            <DropList drops={current.drops} />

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
                        {k.elementName && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">{k.elementName}属性</span>}
                        {k.typeName && <span className="rounded bg-sky-100 px-1.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-200">{k.typeName}</span>}
                        {k.category !== "passive" && <span className="ml-auto text-xs opacity-70">MP {k.mpCost}</span>}
                        <span className={`${k.category === "passive" ? "ml-auto " : ""}shrink-0 rounded bg-black/5 px-1.5 text-xs dark:bg-white/10`}>{k.slotCost}枠</span>
                      </div>
                      {k.description && <p className="text-xs opacity-80">{k.description}</p>}
                      {k.statText && <p className="text-xs opacity-60">{k.statText}</p>}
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
