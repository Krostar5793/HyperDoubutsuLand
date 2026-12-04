"use client";

import { useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import { createClient } from "@/lib/supabase/client";
import { setSpeciesExpMultiplierAction, setSpeciesImageAction, setSpeciesSizeAction } from "./actions";
import { PARTY_SIZE_LIMIT } from "@/lib/game/size";
import type { Stats } from "@/lib/game/growth";

const STAT_HEAD = [
  ["hp", "HP"],
  ["mp", "MP"],
  ["atk", "攻"],
  ["def", "防"],
  ["int", "賢"],
  ["spd", "速"],
] as const;
import { SpeciesSkills, type SkillOption } from "./SpeciesSkills";

type Species = {
  id: number;
  name: string;
  rank: string | null;
  image_path: string | null;
  size: number | null;
  skillSlots: number;
  /** 初期値（Lv1） */
  baseStats: Stats;
  /** Lv50 のステータス（LP・合成のボーナスなし。ランクの成長倍率・サイズの倍率込み） */
  lv50Stats: Stats;
  /** 倒したときの経験値の倍率 */
  expMultiplier: number;
  /** Lv10 の敵として倒したときの経験値（倍率 1 のとき） */
  expAt10: number | null;
  skillIds: number[];
};

/** 画像を Images バケットの monsters/ フォルダにアップロードして、パスを返す */
async function uploadMonsterImage(speciesId: number, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `monsters/${speciesId}-${Date.now()}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

export function SpeciesImages({ species, skills }: { species: Species[]; skills: SkillOption[] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [editing, setEditing] = useState<Species | null>(null);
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

  const clear = async (s: Species) => {
    if (!confirm(`${s.name} の画像を外しますか？（Storage のファイルは残ります）`)) return;
    setBusy(s.id);
    const res = await setSpeciesImageAction(s.id, null);
    setBusy(null);
    setMessage(res.error ? { text: res.error, error: true } : { text: `${s.name} の画像を外しました` });
  };

  return (
    <div className="space-y-3 p-4">
      {message && (
        <p className={`rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {species.length === 0 && <p className="text-sm opacity-70">図鑑（Monster_Species）にモンスターがいません。</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {species.map((s) => (
          <li
            key={s.id}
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
              over === s.id ? "border-emerald-500" : "border-transparent"
            }`}
          >
            <MonsterImage imagePath={s.image_path} name={s.name} size={120} />
            <div className="text-center">
              <div className="font-semibold">{s.name}</div>
              <div className="text-xs opacity-60">
                ID {s.id}
                {s.rank && ` / ランク ${s.rank}`}
              </div>
            </div>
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
              <input
                type="number"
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
            <table className="w-full table-fixed text-center text-[11px] tabular-nums [&_td]:px-px [&_th]:px-px" title="Lv50 は LP・合成のボーナスなし（ランクの成長倍率・サイズの倍率込み）。計は攻撃〜素早さの合計">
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
                {(
                  [
                    ["初期", s.baseStats],
                    ["Lv50", s.lv50Stats],
                  ] as const
                ).map(([label, st]) => (
                  <tr key={label} className={label === "Lv50" ? "text-emerald-700 dark:text-emerald-400" : "opacity-60"}>
                    <td className="text-left">{label}</td>
                    {STAT_HEAD.map(([k]) => (
                      <td key={k}>{st[k]}</td>
                    ))}
                    <td>{st.atk + st.def + st.int + st.spd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
            </div>
          </li>
        ))}
      </ul>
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
    </div>
  );
}
