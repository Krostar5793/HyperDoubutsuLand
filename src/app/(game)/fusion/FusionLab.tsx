"use client";

import { SortDirButton, type SortDir } from "@/components/SortDirButton";
import { useEffect, useState, useTransition } from "react";
import { useCardLayouts } from "@/components/card/CardLayouts";
import { MonsterCardView } from "@/components/card/MonsterCardView";
import { FUSION } from "@/lib/game/fusion";
import { RANKS } from "@/lib/game/ranks";
import { STATS } from "@/lib/game/growth";
import { applyPassiveStats, describePassive } from "@/lib/game/passives";
import type { PassiveNames } from "@/lib/game/equipment";
import type { FusionPreview } from "@/lib/game/fusion-server";
import { STAT_LABELS } from "@/lib/game/names";
import { fuseAction, previewFusionAction } from "./actions";

export type LabMonster = {
  id: string;
  name: string;
  speciesName: string;
  /** 図鑑番号（並べ替え用） */
  speciesId: number;
  rank: string | null;
  element: string | null;
  imagePath: string | null;
  level: number;
  place: string;
  /** ロックしている（合成の親に選べない） */
  locked?: boolean;
};

/** バトル・スタンバイにいるモンスターを親にするときは、ひとこと確かめる（やめたら false） */
export function confirmPartyParents(monsters: LabMonster[], ids: string[]): boolean {
  const inParty = ids.map((id) => monsters.find((m) => m.id === id)).filter((m): m is LabMonster => !!m && (m.place === "バトル" || m.place === "スタンバイ"));
  if (!inParty.length) return true;
  return confirm(
    `${inParty.map((m) => `${m.name}（${m.place}）`).join("、")} は編成に入っています。合成の素材にすると、合成したときにいなくなります。選びますか？`,
  );
}

/** 親の並べ替え（レベルの降順が読み込んだときの並び）。昇順・降順は別に選ぶ */
const SORTS = {
  level: "レベル",
  rank: "ランク",
  dex: "図鑑番号",
} as const;
type SortKey = keyof typeof SORTS;
/** 並べ替えを選んだときのはじめの向き */
const SORT_DEFAULT_DIR: Record<SortKey, SortDir> = { level: "desc", rank: "desc", dex: "asc" };
/** ランクの高さ（SS が一番高い。ランクなしは一番低い） */
const rankValue = (r: string | null) => {
  const i = RANKS.indexOf(r as (typeof RANKS)[number]);
  return i < 0 ? -1 : RANKS.length - i;
};

function sortLab(list: LabMonster[], key: SortKey, dir: SortDir) {
  const value = (m: LabMonster) => (key === "level" ? m.level : key === "rank" ? rankValue(m.rank) : m.speciesId);
  const sign = dir === "asc" ? 1 : -1;
  return list
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (value(a.m) - value(b.m)) * sign || a.i - b.i)
    .map((x) => x.m);
}

const box = "rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900";

const KIND_LABEL = { normal: "", rankup: "ランクアップ", recipe: "特別な組み合わせ", quad: "4体合成" } as const;

export function FusionLab({
  monsters,
  elementNames,
  passiveNames,
  initial,
}: {
  monsters: LabMonster[];
  elementNames: Record<string, string>;
  /** パッシブ特技の効果の説明に使う名前 */
  passiveNames?: PassiveNames;
  /** 検索合成で選んだ親と子（最初から選んだ状態で開く） */
  initial?: { parents: [string, string]; child: number } | null;
}) {
  const [parents, setParents] = useState<string[]>(initial?.parents ?? []);
  const [preview, setPreview] = useState<FusionPreview | null>(null);
  const [child, setChild] = useState<number | null>(null);
  const [skills, setSkills] = useState<number[]>([]);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const { monster: cardLayout } = useCardLayouts();

  const eligible = monsters.filter((m) => m.level >= FUSION.minParentLevel);
  // 並べ替え・絞り込み（選んだ親は絞り込みで消えても選んだまま）
  const [sort, setSortKey] = useState<SortKey>("level");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const setSort = (k: SortKey) => {
    setSortKey(k);
    setSortDir(SORT_DEFAULT_DIR[k]);
  };
  const [rankFilter, setRankFilter] = useState("");
  const [elementFilter, setElementFilter] = useState("");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = sortLab(
    eligible.filter(
      (m) =>
        (!rankFilter || (m.rank ?? "-") === rankFilter) &&
        (!elementFilter || (m.element ?? "-") === elementFilter) &&
        (!q || m.name.toLowerCase().includes(q) || m.speciesName.toLowerCase().includes(q)),
    ),
    sort,
    sortDir,
  );
  const rankOptions = RANKS.filter((r) => eligible.some((m) => m.rank === r));
  const elementOptions = [...new Set(eligible.map((m) => m.element ?? "-"))].sort((a, b) =>
    a === "-" ? 1 : b === "-" ? -1 : a.localeCompare(b, "ja"),
  );
  const chosen = preview?.candidates.find((c) => c.speciesId === child) ?? null;
  // 生まれる子のステータス（選んだ特技、選ばなければ図鑑の特技のパッシブ効果込み）
  const childSkillIds = chosen ? (skills.length ? skills : chosen.defaultSkillIds) : [];
  const childPassives = childSkillIds.flatMap((id) => preview?.skillPassives[id] ?? []);
  const childStats = chosen
    ? { lv1: applyPassiveStats(chosen.stats.lv1, childPassives), lv50: applyPassiveStats(chosen.stats.lv50, childPassives) }
    : null;
  const used = skills.reduce((sum, id) => sum + (preview?.skills.find((s) => s.id === id)?.slotCost ?? 1), 0);
  // 覚えられる特技: 選んだ子の初期の特技（先に並べる）と、両親の特技
  const learnable = chosen && preview
    ? [
        ...chosen.defaultSkillIds.map((id) => preview.skills.find((s) => s.id === id)).filter((s): s is FusionPreview["skills"][number] => !!s),
        ...preview.skills.filter((s) => s.fromParents !== false && !chosen.defaultSkillIds.includes(s.id)),
      ]
    : [];

  const toggleParent = (id: string) => {
    setMessage(null);
    // 編成に入っているモンスターを選ぶときは、ひとこと確かめる（外すときは確かめない）
    if (!parents.includes(id) && !confirmPartyParents(monsters, [id])) return;
    const next = parents.includes(id) ? parents.filter((p) => p !== id) : [...parents, id].slice(-2);
    setParents(next);
    setPreview(null);
    setChild(null);
    setSkills([]);
    if (next.length === 2) {
      startTransition(async () => {
        const res = await previewFusionAction(next[0], next[1]);
        if (res.error) setMessage({ text: res.error, error: true });
        else setPreview(res.preview ?? null);
      });
    }
  };

  // 検索合成から来たとき: 親 2 体の候補を調べて、子を選んだ状態にする
  useEffect(() => {
    if (!initial) return;
    startTransition(async () => {
      const res = await previewFusionAction(initial.parents[0], initial.parents[1]);
      if (res.error) return setMessage({ text: res.error, error: true });
      setPreview(res.preview ?? null);
      if (res.preview?.candidates.some((c) => c.speciesId === initial.child)) setChild(initial.child);
    });
    // 開いたときに 1 回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSkill = (id: number) =>
    setSkills((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const fuse = () => {
    if (!chosen || parents.length !== 2) return;
    const names = parents.map((id) => monsters.find((m) => m.id === id)?.name).join(" と ");
    if (!confirm(`${names} を合成して ${chosen.name} を生み出します。親の 2 体はいなくなります。よろしいですか？`)) return;
    startTransition(async () => {
      const res = await fuseAction(parents[0], parents[1], chosen.speciesId, skills);
      if (res.error) {
        setMessage({ text: res.error, error: true });
        return;
      }
      setMessage({ text: `${chosen.name} が生まれた！${res.inStorage ? "（控えがいっぱいなので保管庫へ）" : ""}` });
      setParents([]);
      setPreview(null);
      setChild(null);
      setSkills([]);
    });
  };

  return (
    <div className="grid grid-cols-[1fr_420px] gap-4">
      {/* 親を選ぶ */}
      <section>
        <h2 className="mb-2 font-bold">親を 2 体選ぶ（{parents.length} / 2）</h2>
        {eligible.length < 2 ? (
          <p className="text-sm opacity-70">Lv{FUSION.minParentLevel} 以上のモンスターが 2 体以上必要です。</p>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="名前で検索" className={`${box} w-40`} />
              <select value={rankFilter} onChange={(e) => setRankFilter(e.target.value)} className={box} aria-label="ランクで絞り込み">
                <option value="">ランク: すべて</option>
                {rankOptions.map((r) => (
                  <option key={r} value={r}>
                    ランク {r}
                  </option>
                ))}
              </select>
              <select value={elementFilter} onChange={(e) => setElementFilter(e.target.value)} className={box} aria-label="属性で絞り込み">
                <option value="">属性: すべて</option>
                {elementOptions.map((el) => (
                  <option key={el} value={el}>
                    {el === "-" ? "属性なし" : `${el}属性`}
                  </option>
                ))}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={box} aria-label="並べ替え">
                {Object.entries(SORTS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <SortDirButton dir={sortDir} onChange={setSortDir} />
              <span className="text-xs opacity-60">
                {shown.length} / {eligible.length} 体
              </span>
            </div>
            {shown.length === 0 && <p className="text-sm opacity-70">条件に合うモンスターがいません。</p>}
          <ul className="flex max-h-[480px] flex-wrap gap-2 overflow-y-auto">
            {shown.map((m) => {
              const on = parents.includes(m.id);
              const blocked = m.place === "預り所" || m.locked;
              return (
                <li key={m.id}>
                  <button
                    disabled={pending || blocked}
                    onClick={() => toggleParent(m.id)}
                    className={`relative block rounded-xl text-left ${on ? "ring-2 ring-emerald-500" : ""} ${blocked ? "cursor-not-allowed opacity-40 grayscale" : ""}`}
                    title={
                      m.locked
                        ? "ロックしているので合成できません（モンスターの詳細でロックを外せます）"
                        : m.place === "預り所"
                          ? "マイハウスの預り所に預けているので合成できません"
                          : `${m.element ? `${m.element}属性` : "属性なし"} / ${m.place}`
                    }
                  >
                    {m.locked && (
                      <span className="pointer-events-none absolute -top-1 -right-1 z-10 rounded-full bg-neutral-800 px-1.5 text-xs text-white shadow">🔒</span>
                    )}
                    <MonsterCardView
                      layout={cardLayout}
                      data={{ name: m.name, speciesName: m.speciesName, imagePath: m.imagePath, level: m.level, rank: m.rank }}
                    />
                    <span className="block px-1 text-xs opacity-70">
                      {m.element ? `${m.element}属性` : "属性なし"} / {m.place}
                      {m.locked && " / ロック中"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          </>
        )}
      </section>

      {/* 子を選ぶ */}
      <section className="space-y-3">
        {message && (
          <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
            {message.text}
          </p>
        )}
        {pending && !preview && <p className="text-sm opacity-70">調べています…</p>}
        {preview && !preview.error && (
          <>
            <div>
              <h2 className="mb-2 font-bold">生まれるモンスター</h2>
              <ul className="space-y-1">
                {preview.candidates.map((c) => (
                  <li key={c.speciesId}>
                    <button
                      onClick={() => {
                        setChild(c.speciesId);
                        setSkills([]);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${
                        c.speciesId === child ? "border-emerald-500 ring-2 ring-emerald-500" : "border-black/10 dark:border-white/15"
                      }`}
                    >
                      <span>
                        <span className="font-semibold">{c.name}</span>{" "}
                        <span className="opacity-70">
                          {c.rank} / {c.elementId ? `${elementNames[c.elementId] ?? ""}属性` : "属性なし"} / 特技枠 {c.skillSlots}
                        </span>
                      </span>
                      {KIND_LABEL[c.kind] && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                          {KIND_LABEL[c.kind]}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg bg-black/5 p-3 text-sm dark:bg-white/10">
              <div className="font-semibold">子に付くボーナス</div>
              <div>
                成長ボーナス: {STAT_LABELS[preview.bonus.bestStat as keyof typeof STAT_LABELS]} の伸びが{" "}
                {Math.round(preview.bonus.growthRate * 100)}% アップ
              </div>
              <div>
                LP ボーナス:{" "}
                {Object.keys(preview.bonus.statBonus).length
                  ? Object.entries(preview.bonus.statBonus)
                      .map(([k, v]) => `${STAT_LABELS[k as keyof typeof STAT_LABELS]} +${v}`)
                      .join("、")
                  : "なし（親が LP を振っていない）"}
              </div>
            </div>

            {chosen && (
              <div>
                <h2 className="mb-1 font-bold">
                  覚える特技{" "}
                  <span className={`text-sm font-normal ${used > chosen.skillSlots ? "text-red-600" : "opacity-70"}`}>
                    使用枠 {used} / {chosen.skillSlots}
                  </span>
                </h2>
                <p className="mb-2 text-xs opacity-70">
                  両親の特技と、{chosen.name} の初期の特技から選べます。1 つも選ばなければ、初期の特技になります。
                </p>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {learnable.map((s) => (
                    <li key={s.id}>
                      <label
                        className={`flex h-full items-start gap-2 rounded border px-2 py-1 text-sm ${
                          skills.includes(s.id) ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40" : "border-black/10 dark:border-white/15"
                        }`}
                      >
                        <input type="checkbox" className="mt-1" checked={skills.includes(s.id)} onChange={() => toggleSkill(s.id)} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1">
                            {s.passive && <span className="rounded bg-violet-100 px-1 text-[10px] text-violet-800 dark:bg-violet-950 dark:text-violet-200">パッシブ</span>}
                            <span className="font-semibold">{s.name}</span>
                            {s.elementName && <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-200">{s.elementName}属性</span>}
                            {s.typeName && <span className="rounded bg-sky-100 px-1 text-[10px] text-sky-800 dark:bg-sky-950 dark:text-sky-200">{s.typeName}</span>}
                            {chosen.defaultSkillIds.includes(s.id) && (
                              <span className="rounded bg-sky-100 px-1 text-[10px] text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">初期</span>
                            )}
                            <span className="ml-auto text-xs opacity-60">
                              {!s.passive && s.mpCost !== undefined && `MP ${s.mpCost} / `}
                              {s.slotCost}枠
                            </span>
                          </span>
                          {s.description && <span className="block text-xs opacity-70">{s.description}</span>}
                          {s.statText && <span className="block text-xs opacity-60">{s.statText}</span>}
                          {s.passive && passiveNames && (preview.skillPassives[s.id]?.length ?? 0) > 0 && (
                            <span className="block text-xs text-violet-700 dark:text-violet-300">
                              {preview.skillPassives[s.id].map((p) => describePassive(p, passiveNames)).join(" / ")}
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                {childStats && (
                  <div className="mt-3">
                    <p className="mb-1 text-sm font-semibold">
                      生まれる {chosen.name} のステータス
                      <span className="ml-1 text-xs font-normal opacity-70">
                        （合成のボーナスと{skills.length ? "選んだ" : "初期の"}特技のパッシブ効果込み。ポイントの振り分け・装備なし）
                      </span>
                    </p>
                    <table className="w-full text-center text-sm tabular-nums">
                      <thead>
                        <tr className="text-xs opacity-70">
                          <th className="text-left font-normal"></th>
                          {STATS.map((k) => (
                            <th key={k} className="font-normal">{STAT_LABELS[k]}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(["lv1", "lv50"] as const).map((lv) => (
                          <tr key={lv} className="border-t border-black/10 dark:border-white/10">
                            <td className="text-left text-xs opacity-70">{lv === "lv1" ? "Lv1" : "Lv50"}</td>
                            {STATS.map((k) => {
                              const v = childStats[lv][k];
                              const base = chosen.stats[lv][k];
                              return (
                                <td key={k} className={v > base ? "text-emerald-600 dark:text-emerald-400" : v < base ? "text-red-600 dark:text-red-400" : ""}>
                                  {v}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-1 text-xs opacity-60">緑・赤はパッシブ特技で上がった・下がった値です。</p>
                  </div>
                )}
                {chosen.cost && (
                  <p className={`mt-2 text-sm ${chosen.cost.owned < chosen.cost.quantity ? "text-red-600" : ""}`}>
                    必要なアイテム: {chosen.cost.itemName} ×{chosen.cost.quantity}（所持 {chosen.cost.owned}）
                  </p>
                )}
                <button
                  disabled={pending || used > chosen.skillSlots || (!!chosen.cost && chosen.cost.owned < chosen.cost.quantity)}
                  onClick={fuse}
                  className="mt-3 w-full rounded-md bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  {chosen.name} を生み出す
                </button>
              </div>
            )}
          </>
        )}
        {preview?.error && <p className="text-sm text-red-600">{preview.error}</p>}
        {!preview && parents.length < 2 && <p className="text-sm opacity-70">左から親を 2 体選んでください。</p>}
      </section>
    </div>
  );
}
