"use client";

import { NumberInput } from "@/components/NumberInput";
import { useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";
import {
  createSpeciesAction,
  deleteSpeciesAction,
  setSpeciesExpMultiplierAction,
  setSpeciesImageAction,
  setSpeciesSizeAction,
  setSpeciesStatsAction,
  updateSpeciesProfileAction,
} from "./actions";
import { applySizeRates, PARTY_SIZE_LIMIT, type SizeRule } from "@/lib/game/size";
import { STATS, statsAt, type Stats } from "@/lib/game/growth";
import type { RankTable } from "@/lib/game/ranks";

const STAT_HEAD = [
  ["hp", "HP"],
  ["mp", "MP"],
  ["atk", "攻"],
  ["def", "防"],
  ["int", "賢"],
  ["spd", "速"],
] as const;
import { SpeciesSkills, type SkillOption } from "./SpeciesSkills";
import { SpeciesDrops } from "./SpeciesDrops";
import type { DropRow } from "./actions";

type Species = {
  id: number;
  name: string;
  rank: string | null;
  element_id: number | null;
  description: string | null;
  image_path: string | null;
  size: number | null;
  skillSlots: number;
  /** 図鑑の値（Lv50 の目標値） */
  baseStats: Stats;
  /** Lv50 のステータス（LP・合成のボーナスなし。ランクの成長倍率・サイズの倍率込み） */
  lv50Stats: Stats;
  /** 倒したときの経験値の倍率 */
  expMultiplier: number;
  /** Lv10 の敵として倒したときの経験値（倍率 1 のとき） */
  expAt10: number | null;
  skillIds: number[];
  drops: DropRow[];
};

/** 画像を Images バケットの monsters/ フォルダにアップロードして、パスを返す */
async function uploadMonsterImage(speciesId: number, file: File): Promise<string> {
  const img = await compressImage(file, IMAGE_MAX_SIDE.monsters);
  const ext = img.ext;
  const path = `monsters/${speciesId}-${Date.now()}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, img.blob, {
    cacheControl: "3600",
    upsert: false,
    contentType: img.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };

export function SpeciesImages({
  species,
  rankCodes,
  elements,
  skills,
  items,
  rankTable,
  sizeRules,
}: {
  species: Species[];
  /** ランクのコード（並び順） */
  rankCodes: string[];
  elements: { id: number; name: string }[];
  skills: SkillOption[];
  items: { id: number; name: string }[];
  rankTable: RankTable;
  sizeRules: SizeRule[];
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [editing, setEditing] = useState<Species | null>(null);
  const [editingDrops, setEditingDrops] = useState<Species | null>(null);
  const itemName = new Map(items.map((it) => [it.id, it.name]));
  /** 左の一覧: 名前でしぼりこむ・選んだカードを目立たせる */
  const [filter, setFilter] = useState("");
  const [focus, setFocus] = useState<number | null>(null);
  /** 内訳表で選んだマス（ランク・属性。"" はなし） */
  const [cell, setCell] = useState<{ rank: string; element: string } | null>(null);
  const keyOf = (s: Species) => ({ rank: s.rank ?? "", element: s.element_id ? String(s.element_id) : "" });
  const shown = species.filter(
    (s) =>
      (!filter.trim() || s.name.includes(filter.trim())) &&
      (!cell || (keyOf(s).rank === cell.rank && keyOf(s).element === cell.element)),
  );
  const jump = (id: number) => {
    setFocus(id);
    document.getElementById(`species-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const skillName = new Map(skills.map((k) => [k.id, k.name]));

  const apply = async (s: Species, file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage({ text: "画像ファイルを選んでください", error: true });
      return;
    }
    setBusy(s.id);
    setMessage(null);
    try {
      const path = await uploadMonsterImage(s.id, file);
      const res = await setSpeciesImageAction(s.id, path);
      if (res.error) throw new Error(res.error);
      setMessage({ text: `${s.name} の画像を設定しました` });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const changeSize = async (s: Species, size: number) => {
    if (!confirm(`${s.name} のサイズを ${size} にします。特技の枠の数とステータスの倍率もサイズに合わせて変わります。\n編成のサイズの合計（4）を超えるプレイヤーがいれば、はみ出したモンスターを控えへ移します。よろしいですか？`)) return;
    setBusy(s.id);
    const res = await setSpeciesSizeAction(s.id, size);
    setBusy(null);
    setMessage(
      res.error
        ? { text: res.error, error: true }
        : { text: `${s.name} のサイズを ${size} にしました${res.moved ? `（編成からはみ出した ${res.moved} 体を控えへ移しました）` : ""}` },
    );
  };

  // 経験値の倍率の入力中の文字（種族 id → 文字）
  const [expText, setExpText] = useState<Record<number, string>>({});
  const saveExp = async (s: Species) => {
    const v = Number(expText[s.id]);
    if (!(expText[s.id] ?? "").trim() || !Number.isFinite(v) || v <= 0) {
      setMessage({ text: "経験値の倍率は 0 より大きい数字にしてください", error: true });
      return;
    }
    setBusy(s.id);
    const res = await setSpeciesExpMultiplierAction(s.id, v);
    setBusy(null);
    if (res.error) return setMessage({ text: res.error, error: true });
    setExpText((t) => {
      const next = { ...t };
      delete next[s.id];
      return next;
    });
    setMessage({ text: `${s.name} の経験値の倍率を ${v} 倍にしました` });
  };

  // ステータス（初期値）の入力中の文字（種族 id → ステータス → 文字）
  const [statText, setStatText] = useState<Record<number, Partial<Record<keyof Stats, string>>>>({});
  const draftStats = (s: Species): Stats => {
    const t = statText[s.id] ?? {};
    const out = { ...s.baseStats };
    for (const k of STATS) if (t[k] !== undefined) out[k] = Math.max(0, Math.trunc(Number(t[k]) || 0));
    return out;
  };
  const statsChanged = (s: Species) => {
    const d = draftStats(s);
    return STATS.some((k) => d[k] !== s.baseStats[k]);
  };
  /** そのレベルのステータス（LP・合成のボーナスなし。ランクの成長倍率・サイズの倍率込み） */
  const statsAtLevel = (s: Species, base: Stats, level: number) =>
    applySizeRates(statsAt({ rank: s.rank, ...base }, { level, ...NO_ALLOC }, rankTable), Math.max(1, s.size ?? 1), sizeRules);
  const saveStats = async (s: Species) => {
    const d = draftStats(s);
    setBusy(s.id);
    const res = await setSpeciesStatsAction(s.id, d);
    setBusy(null);
    if (res.error) return setMessage({ text: res.error, error: true });
    setStatText((t) => {
      const next = { ...t };
      delete next[s.id];
      return next;
    });
    setMessage({ text: `${s.name} のステータスを保存しました` });
  };

  // 追加
  const [newName, setNewName] = useState("");
  const [newRank, setNewRank] = useState<string>(rankCodes[rankCodes.length - 1] ?? "");
  const [newSize, setNewSize] = useState(1);
  const create = async () => {
    if (!newName.trim()) return setMessage({ text: "名前を入れてください", error: true });
    setBusy(-1);
    const res = await createSpeciesAction(newName.trim(), newRank || null, newSize);
    setBusy(null);
    if (res.error) return setMessage({ text: res.error, error: true });
    setMessage({ text: `「${newName.trim()}」（ID ${res.id}）を追加しました。画像・ステータス・特技を決めてください` });
    setNewName("");
    // 読み直しのあとでカードへ移動する
    setTimeout(() => res.id && jump(res.id), 800);
  };

  // 名前・ランクの変更（編集中の種族 id → 入力）
  const [profile, setProfile] = useState<{ id: number; name: string; rank: string; element: string; description: string } | null>(null);
  const elementName = new Map(elements.map((e) => [e.id, e.name]));
  const saveProfile = async (s: Species) => {
    if (!profile) return;
    if (profile.rank !== (s.rank ?? "") && !confirm(`${s.name} のランクを ${profile.rank || "なし"} にします。持っているモンスターの成長・経験値にもすぐ効きます。よろしいですか？`)) return;
    setBusy(s.id);
    const res = await updateSpeciesProfileAction(s.id, {
      name: profile.name.trim(),
      rank: profile.rank || null,
      elementId: profile.element ? Number(profile.element) : null,
      description: profile.description,
    });
    setBusy(null);
    if (res.error) return setMessage({ text: res.error, error: true });
    setProfile(null);
    setMessage({ text: `${profile.name.trim()} を保存しました` });
  };
  const remove = async (s: Species) => {
    if (
      !confirm(
        `${s.name}（ID ${s.id}）を図鑑から削除しますか？\nエリアの出現・ボス・合成の組み合わせ・ショップ・特技・耐性・プレイヤーの図鑑の記録も一緒に消えます（元に戻せません）。\nプレイヤーが持っている種族は削除できません。`,
      )
    )
      return;
    setBusy(s.id);
    const res = await deleteSpeciesAction(s.id);
    setBusy(null);
    if (res.error) return setMessage({ text: res.error, error: true });
    setProfile(null);
    setMessage({ text: `${s.name} を削除しました` });
  };

  const clear = async (s: Species) => {
    if (!confirm(`${s.name} の画像を外しますか？（Storage のファイルは残ります）`)) return;
    setBusy(s.id);
    const res = await setSpeciesImageAction(s.id, null);
    setBusy(null);
    setMessage(res.error ? { text: res.error, error: true } : { text: `${s.name} の画像を外しました` });
  };

  // サイズ 1 の種族の Lv50 の最大値（ステータスごと。計は攻撃〜素早さの合計の最大）。サイズの大きい種族の目安。編集中の値も入れる
  const size1 = species.filter((x) => Math.max(1, x.size ?? 1) === 1).map((x) => statsAtLevel(x, draftStats(x), 50));
  const size1Max = size1.length
    ? {
        ...(Object.fromEntries(STATS.map((k) => [k, Math.max(...size1.map((st) => st[k]))])) as Stats),
        total: Math.max(...size1.map((st) => st.atk + st.def + st.int + st.spd)),
      }
    : null;

  return (
    <div className="flex items-start gap-4 p-4">
      {/* 一覧（画面に固定して、一覧だけでスクロールする。押すとそのカードへ移動） */}
      <aside className="sticky top-2 flex max-h-[calc(100dvh-1rem)] w-56 shrink-0 flex-col gap-2">
        <details className="rounded-md bg-white p-2 text-sm dark:bg-neutral-950" open={species.length === 0}>
          <summary className="cursor-pointer font-semibold text-emerald-700 dark:text-emerald-400">＋ モンスターを追加</summary>
          <div className="mt-2 space-y-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && create()}
              placeholder="名前"
              className="w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
            />
            <div className="flex gap-2">
              <label className="flex items-center gap-1">
                ランク
                <select value={newRank} onChange={(e) => setNewRank(e.target.value)} className="rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900">
                  <option value="">なし</option>
                  {rankCodes.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1">
                サイズ
                <select value={newSize} onChange={(e) => setNewSize(Number(e.target.value))} className="rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900">
                  {Array.from({ length: PARTY_SIZE_LIMIT }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
            <button onClick={create} disabled={busy !== null} className="w-full rounded bg-emerald-600 px-2 py-1 font-semibold text-white disabled:opacity-50">
              {busy === -1 ? "追加中…" : "追加する"}
            </button>
            <p className="text-[11px] opacity-60">ステータスは同じランクの平均から始まります。追加したら画像・ステータス・特技を決めてください。</p>
          </div>
        </details>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="名前でしぼりこむ"
          className="w-full rounded-md border border-black/15 bg-white px-2 py-1.5 text-sm dark:border-white/20 dark:bg-neutral-950"
        />
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => jump(s.id)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm ${
                  focus === s.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-950 dark:hover:bg-white/10"
                }`}
              >
                <span className="w-8 shrink-0 text-xs opacity-60">#{s.id}</span>
                <span className="flex-1 truncate font-semibold">{s.name}</span>
                {s.rank && <span className="text-xs opacity-70">{s.rank}</span>}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="min-w-0 flex-1 space-y-3">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {species.length > 0 && (
        <BreakdownTable species={species} rankCodes={rankCodes} elements={elements} cell={cell} onCell={setCell} keyOf={keyOf} />
      )}
      {species.length === 0 && <p className="text-sm opacity-70">図鑑（Monster_Species）にモンスターがいません。</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3">
        {shown.map((s) => (
          <li
            key={s.id}
            id={`species-${s.id}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(s.id);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              apply(s, e.dataTransfer.files[0]);
            }}
            className={`flex flex-col items-center gap-2 rounded-xl border-2 bg-white p-3 dark:bg-neutral-950 ${
              over === s.id || focus === s.id ? "border-emerald-500" : "border-transparent"
            }`}
          >
            <MonsterImage imagePath={s.image_path} name={s.name} size={120} />
            {profile?.id === s.id ? (
              <div className="w-full space-y-1 rounded-lg bg-black/5 p-2 text-sm dark:bg-white/5">
                <input
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && saveProfile(s)}
                  className="w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1">
                    ランク
                    <select
                      value={profile.rank}
                      onChange={(e) => setProfile({ ...profile, rank: e.target.value })}
                      className="rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900"
                    >
                      <option value="">なし</option>
                      {rankCodes.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1">
                    属性
                    <select
                      value={profile.element}
                      onChange={(e) => setProfile({ ...profile, element: e.target.value })}
                      className="rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900"
                    >
                      <option value="">なし</option>
                      {elements.map((el) => (
                        <option key={el.id} value={el.id}>{el.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <textarea
                  value={profile.description}
                  onChange={(e) => setProfile({ ...profile, description: e.target.value })}
                  placeholder="説明文（図鑑・モンスターの詳細に出ます）"
                  rows={3}
                  maxLength={1000}
                  className="w-full rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => saveProfile(s)} disabled={busy !== null} className="rounded bg-emerald-600 px-2 py-0.5 text-white">
                    保存
                  </button>
                  <button onClick={() => setProfile(null)} className="underline opacity-70">
                    やめる
                  </button>
                  <button onClick={() => remove(s)} disabled={busy !== null} className="ml-auto text-xs text-red-600 underline">
                    削除
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <div className="font-semibold">{s.name}</div>
                <div className="text-xs opacity-60">
                  ID {s.id}
                  {s.rank && ` / ランク ${s.rank}`}
                  {` / ${s.element_id ? `${elementName.get(s.element_id) ?? "？"}属性` : "属性なし"}`}
                  <button
                    onClick={() =>
                      setProfile({ id: s.id, name: s.name, rank: s.rank ?? "", element: s.element_id ? String(s.element_id) : "", description: s.description ?? "" })
                    }
                    className="ml-2 underline"
                  >
                    編集
                  </button>
                </div>
                {s.description && <p className="mt-1 line-clamp-2 text-xs opacity-70" title={s.description}>{s.description}</p>}
              </div>
            )}
            <label className="flex items-center gap-1 text-sm">
              サイズ
              <select
                value={Math.max(1, s.size ?? 1)}
                disabled={busy !== null}
                onChange={(e) => changeSize(s, Number(e.target.value))}
                className="rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900"
              >
                {Array.from({ length: PARTY_SIZE_LIMIT }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              <span className="text-xs opacity-60">特技 {s.skillSlots} 枠</span>
            </label>
            <div className="flex flex-wrap items-center justify-center gap-1 text-sm">
              <span>経験値 ×</span>
              <NumberInput
                min={0.05}
                step={0.1}
                value={expText[s.id] ?? String(s.expMultiplier)}
                onChange={(e) => setExpText((t) => ({ ...t, [s.id]: e.target.value }))}
                className="w-16 rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900"
              />
              {expText[s.id] !== undefined && Number(expText[s.id]) !== s.expMultiplier && (
                <button onClick={() => saveExp(s)} disabled={busy !== null} className="rounded bg-emerald-600 px-2 py-0.5 text-xs text-white">
                  保存
                </button>
              )}
              {s.expAt10 !== null && (
                <span className="w-full text-center text-[11px] opacity-60">
                  Lv10 で倒すと {Math.floor(s.expAt10 * (Number(expText[s.id] ?? s.expMultiplier) || 0)).toLocaleString()} EXP
                </span>
              )}
            </div>
            <label className="cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">
              {busy === s.id ? "アップロード中…" : s.image_path ? "画像を変える" : "画像を選ぶ"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busy !== null}
                onChange={(e) => apply(s, e.target.files?.[0])}
              />
            </label>
            {s.image_path && (
              <button onClick={() => clear(s)} disabled={busy !== null} className="text-xs underline opacity-70">
                画像を外す
              </button>
            )}
            <table className="w-full table-fixed text-center text-[11px] tabular-nums [&_td]:px-px [&_th]:px-px" title="目標は図鑑の値（Lv50 の値）。各レベルは LP・合成のボーナスなし（ランクの成長倍率・サイズの倍率込み）。計は攻撃〜素早さの合計">
              <thead>
                <tr className="opacity-60">
                  <th className="w-8" />
                  {STAT_HEAD.map(([k, l]) => (
                    <th key={k} className="font-normal">{l}</th>
                  ))}
                  <th className="w-9 font-normal">計</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="text-left opacity-60" title="図鑑の値（Lv50 でこの値になる）">目標</td>
                  {STAT_HEAD.map(([k]) => (
                    <td key={k}>
                      <NumberInput
                        min={k === "hp" ? 1 : 0}
                        aria-label={`${s.name} の目標の${k}`}
                        value={statText[s.id]?.[k] ?? String(s.baseStats[k])}
                        onChange={(e) => setStatText((t) => ({ ...t, [s.id]: { ...t[s.id], [k]: e.target.value } }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && statsChanged(s)) saveStats(s);
                        }}
                        className={`w-full rounded border bg-white px-0 py-0.5 text-center text-[11px] [appearance:textfield] dark:bg-neutral-900 [&::-webkit-inner-spin-button]:appearance-none ${
                          statText[s.id]?.[k] !== undefined && Number(statText[s.id]?.[k]) !== s.baseStats[k]
                            ? "border-amber-500"
                            : "border-black/15 dark:border-white/15"
                        }`}
                      />
                    </td>
                  ))}
                  <td className="opacity-60">{(() => { const d = draftStats(s); return d.atk + d.def + d.int + d.spd; })()}</td>
                </tr>
                {([1, 10, 30, 50] as const).map((level) => {
                  const st = statsAtLevel(s, draftStats(s), level);
                  return (
                    <tr key={level} className={level === 50 ? "text-emerald-700 dark:text-emerald-400" : "opacity-60"}>
                      <td className="text-left">Lv{level}</td>
                      {STAT_HEAD.map(([k]) => (
                        <td key={k}>{st[k]}</td>
                      ))}
                      <td>{st.atk + st.def + st.int + st.spd}</td>
                    </tr>
                  );
                })}
                {(() => {
                  const st = applySizeRates(statsAt({ rank: s.rank, ...draftStats(s) }, { level: 50, ...NO_ALLOC }, rankTable), 1, sizeRules);
                  return (
                    <tr className="border-t border-black/10 text-violet-700 dark:border-white/10 dark:text-violet-400" title="この種族がサイズ 1 だったときの Lv50 の値（サイズによる倍率をかける前）">
                      <td className="text-left">S1時</td>
                      {STAT_HEAD.map(([k]) => (
                        <td key={k}>{st[k]}</td>
                      ))}
                      <td>{st.atk + st.def + st.int + st.spd}</td>
                    </tr>
                  );
                })()}
                {size1Max && (
                  <tr className="border-t border-black/10 text-sky-700 dark:border-white/10 dark:text-sky-400" title="サイズ 1 の種族の Lv50 の最大値（ステータスごと。計は攻撃〜素早さの合計がいちばん大きい種族の値）。サイズの大きい種族の目安">
                    <td className="text-left">S1最大</td>
                    {STAT_HEAD.map(([k]) => (
                      <td key={k}>{size1Max[k]}</td>
                    ))}
                    <td>{size1Max.total}</td>
                  </tr>
                )}
              </tbody>
            </table>
            {statsChanged(s) && (
              <div className="flex w-full items-center justify-end gap-2 text-xs">
                <span className="mr-auto text-amber-700 dark:text-amber-400">未保存（各レベルは変更後の値）</span>
                <button
                  onClick={() =>
                    setStatText((t) => {
                      const next = { ...t };
                      delete next[s.id];
                      return next;
                    })
                  }
                  className="underline opacity-70"
                >
                  戻す
                </button>
                <button onClick={() => saveStats(s)} disabled={busy !== null} className="rounded bg-emerald-600 px-2 py-0.5 text-white">
                  ステータスを保存
                </button>
              </div>
            )}
            <div className="w-full border-t border-black/10 pt-2 text-xs dark:border-white/10">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">初期の特技</span>
                <button
                  onClick={() => setEditing(s)}
                  className="rounded border border-emerald-600 px-2 py-0.5 text-emerald-700 dark:text-emerald-400"
                >
                  特技
                </button>
              </div>
              <p className="opacity-70">{s.skillIds.length ? s.skillIds.map((id) => skillName.get(id) ?? `#${id}`).join("・") : "なし"}</p>
              <div className="mb-1 mt-2 flex items-center justify-between">
                <span className="font-semibold">ドロップアイテム</span>
                <button
                  onClick={() => setEditingDrops(s)}
                  className="rounded border border-amber-600 px-2 py-0.5 text-amber-700 dark:text-amber-400"
                >
                  ドロップ
                </button>
              </div>
              <p className="opacity-70">
                {s.drops.length
                  ? s.drops
                      .map((d) => `${d.rarity === "rare" ? "【レア】" : ""}${itemName.get(d.item_id) ?? `#${d.item_id}`} ${d.chance}%${d.max_quantity > 1 ? ` ×${d.min_quantity === d.max_quantity ? d.min_quantity : `${d.min_quantity}〜${d.max_quantity}`}` : ""}`)
                      .join("・")
                  : "なし"}
              </p>
            </div>
          </li>
        ))}
      </ul>
      </div>
      {editing && (
        <SpeciesSkills
          key={editing.id}
          speciesId={editing.id}
          speciesName={editing.name}
          slots={editing.skillSlots}
          initial={editing.skillIds}
          skills={skills}
          onClose={() => setEditing(null)}
        />
      )}
      {editingDrops && (
        <SpeciesDrops
          key={editingDrops.id}
          speciesId={editingDrops.id}
          speciesName={editingDrops.name}
          initial={editingDrops.drops}
          items={items}
          onClose={() => setEditingDrops(null)}
        />
      )}
    </div>
  );
}

/**
 * ランク×属性の内訳（種族の数）。通常の合成は「親の属性」と「親の低い方のランク」で子の候補が決まるので、
 * 0 体のマス（その組み合わせでは子が生まれない）を目立たせる。マスを押すと、その組み合わせだけに絞り込む
 */
function BreakdownTable({
  species,
  rankCodes,
  elements,
  cell,
  onCell,
  keyOf,
}: {
  species: Species[];
  rankCodes: string[];
  elements: { id: number; name: string }[];
  cell: { rank: string; element: string } | null;
  onCell: (c: { rank: string; element: string } | null) => void;
  keyOf: (s: Species) => { rank: string; element: string };
}) {
  const count = new Map<string, number>();
  for (const s of species) {
    const k = keyOf(s);
    count.set(`${k.rank}|${k.element}`, (count.get(`${k.rank}|${k.element}`) ?? 0) + 1);
  }
  const n = (rank: string, element: string) => count.get(`${rank}|${element}`) ?? 0;
  // ランクなし・属性なしは、いるときだけ出す（属性なしはいつも出す: 合成の候補になるので）
  const ranks = [...rankCodes, ...(species.some((s) => !s.rank) ? [""] : [])];
  const cols = [...elements.map((e) => ({ key: String(e.id), name: e.name })), { key: "", name: "なし" }];
  const rowTotal = (r: string) => cols.reduce((a, c) => a + n(r, c.key), 0);
  const colTotal = (c: string) => ranks.reduce((a, r) => a + n(r, c), 0);
  const th = "border border-black/10 px-2 py-1 font-semibold whitespace-nowrap dark:border-white/15";
  return (
    <details open className="rounded-xl bg-white p-3 text-sm dark:bg-neutral-950">
      <summary className="cursor-pointer font-bold">
        ランク×属性の内訳（{species.length} 体）
        {cell && (
          <span className="ml-2 font-normal">
            — ランク {cell.rank || "なし"}・{cols.find((c) => c.key === cell.element)?.name ?? "？"}属性 で絞り込み中
            <button onClick={() => onCell(null)} className="ml-2 underline">
              解除
            </button>
          </span>
        )}
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="border-collapse text-center tabular-nums">
          <thead>
            <tr>
              <th className={th}>ランク＼属性</th>
              {cols.map((c) => (
                <th key={c.key} className={`${th} whitespace-nowrap`}>
                  {c.name}
                </th>
              ))}
              <th className={th}>計</th>
            </tr>
          </thead>
          <tbody>
            {ranks.map((r) => (
              <tr key={r}>
                <th className={th}>{r || "なし"}</th>
                {cols.map((c) => {
                  const v = n(r, c.key);
                  const on = cell?.rank === r && cell.element === c.key;
                  return (
                    <td key={c.key} className="border border-black/10 p-0 dark:border-white/15">
                      <button
                        disabled={v === 0 && !on}
                        onClick={() => onCell(on ? null : { rank: r, element: c.key })}
                        title={v ? `ランク ${r || "なし"}・${c.name}属性: ${v} 体（押すと絞り込み）` : `ランク ${r || "なし"}・${c.name}属性はいません`}
                        className={`block w-full min-w-10 px-2 py-1 ${
                          on
                            ? "bg-emerald-600 font-bold text-white"
                            : v === 0
                              ? "cursor-default bg-red-50 text-red-400 dark:bg-red-950/40"
                              : "hover:bg-emerald-50 dark:hover:bg-emerald-950"
                        }`}
                      >
                        {v || "·"}
                      </button>
                    </td>
                  );
                })}
                <td className="border border-black/10 px-2 py-1 font-semibold dark:border-white/15">{rowTotal(r)}</td>
              </tr>
            ))}
            <tr>
              <th className={th}>計</th>
              {cols.map((c) => (
                <td key={c.key} className="border border-black/10 px-2 py-1 font-semibold dark:border-white/15">
                  {colTotal(c.key)}
                </td>
              ))}
              <td className="border border-black/10 px-2 py-1 font-bold dark:border-white/15">{species.length}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs opacity-60">
        数を押すと、そのランク・属性のモンスターだけを下に出します（もう一度押すと解除。名前のしぼりこみとも組み合わせられます）。赤いマスは 0 体です（通常の合成で、その組み合わせからは子が生まれません）。
      </p>
    </details>
  );
}
