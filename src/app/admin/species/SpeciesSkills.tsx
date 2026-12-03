"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveSpeciesSkillsAction } from "../skills/actions";

export type SkillOption = { id: number; name: string; slot_cost: number; mp_cost: number };

/** 図鑑の初期の特技を編集するパネル（並び順＝枠の順） */
export function SpeciesSkills({
  speciesId,
  speciesName,
  slots,
  initial,
  skills,
  onClose,
}: {
  speciesId: number;
  speciesName: string;
  /** 特技の枠の数（サイズで決まる） */
  slots: number;
  initial: number[];
  skills: SkillOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [ids, setIds] = useState<number[]>(initial);
  const [adding, setAdding] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const byId = new Map(skills.map((s) => [s.id, s]));
  const used = ids.reduce((sum, id) => sum + (byId.get(id)?.slot_cost ?? 0), 0);
  const over = used > slots;

  const move = (i: number, d: -1 | 1) =>
    setIds((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveSpeciesSkillsAction(speciesId, ids);
      if (res.error) return setError(res.error);
      router.refresh();
      onClose();
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md space-y-3 rounded-xl bg-white p-4 text-sm dark:bg-neutral-950" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">{speciesName} の初期の特技</h2>
        <p className={over ? "font-semibold text-red-600" : "opacity-70"}>
          使用枠 {used} / {slots}
          {over && "（枠が足りません）"}
        </p>

        {ids.length === 0 && <p className="opacity-60">まだ特技がありません（「たたかう」だけで戦います）</p>}
        <ol className="space-y-1">
          {ids.map((id, i) => {
            const s = byId.get(id);
            return (
              <li key={`${id}-${i}`} className="flex items-center gap-2 rounded bg-black/5 px-2 py-1 dark:bg-white/10">
                <span className="w-5 text-xs opacity-60">{i + 1}</span>
                <span className="flex-1 font-semibold">{s?.name ?? `#${id}`}</span>
                <span className="text-xs opacity-70">
                  枠{s?.slot_cost ?? "?"} / MP{s?.mp_cost ?? "?"}
                </span>
                <button onClick={() => move(i, -1)} disabled={i === 0} className="px-1 disabled:opacity-30" title="上へ">
                  ↑
                </button>
                <button onClick={() => move(i, 1)} disabled={i === ids.length - 1} className="px-1 disabled:opacity-30" title="下へ">
                  ↓
                </button>
                <button onClick={() => setIds((xs) => xs.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">
                  外す
                </button>
              </li>
            );
          })}
        </ol>

        <div className="flex gap-2">
          <select
            value={adding}
            onChange={(e) => setAdding(e.target.value === "" ? "" : Number(e.target.value))}
            className="flex-1 rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
          >
            <option value="">特技を選ぶ…</option>
            {skills
              .filter((s) => !ids.includes(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}（枠{s.slot_cost} / MP{s.mp_cost}）
                </option>
              ))}
          </select>
          <button
            disabled={adding === ""}
            onClick={() => {
              if (adding === "") return;
              setIds((xs) => [...xs, adding]);
              setAdding("");
            }}
            className="rounded border border-emerald-600 px-3 py-1 text-emerald-700 disabled:opacity-40 dark:text-emerald-400"
          >
            追加
          </button>
        </div>

        {error && <p className="rounded bg-red-50 p-2 text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        <p className="text-xs opacity-60">
          すでに持っているモンスターにもすぐ反映されます（合成で特技を選び直したモンスターだけは、その個体の特技のままです）。敵として出てくるモンスターもこの特技を使います。
        </p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded px-3 py-1.5 underline">
            やめる
          </button>
          <button
            onClick={save}
            disabled={pending || over}
            className="rounded-md bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
