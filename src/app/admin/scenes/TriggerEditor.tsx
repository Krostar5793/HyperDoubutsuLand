"use client";

import { useState } from "react";
import { notifyChanged } from "@/lib/session";
import { SCENE_TRIGGERS } from "@/lib/game/scenes";
import { createClient } from "@/lib/supabase/client";
import type { EditorScene } from "./SceneEditor";

type Trigger = { trigger: string; scene_id: number | null; once: boolean };
const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** 決まった場面（チュートリアル・ショップを開いたときなど）で出すシーン */
export function TriggerEditor({ scenes, initial }: { scenes: EditorScene[]; initial: { trigger: string; scene_id: number; once: boolean }[] }) {
  const [rows, setRows] = useState<Trigger[]>(() =>
    SCENE_TRIGGERS.map((t) => {
      const r = initial.find((x) => x.trigger === t.key);
      return { trigger: t.key, scene_id: r?.scene_id ?? null, once: r?.once ?? false };
    }),
  );
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<Trigger>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setBusy(true);
    const { error } = await createClient().rpc("save_scene_triggers", { p_triggers: rows as never });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: "保存しました" });
    notifyChanged();
  };

  return (
    <div className="max-w-4xl space-y-3 bg-white p-4 text-sm dark:bg-neutral-950">
      {message && (
        <p className={`rounded-lg p-3 ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <p className="text-xs opacity-70">
        それぞれの場面で出すシーンを選びます。チュートリアルの場面でシーンを選ばなければ、ヘルプのガイドの文章が出ます。エリアの中で出すシーンは、エリアエディタで設定します。
      </p>
      <table className="w-full">
        <thead>
          <tr className="text-left text-xs opacity-70">
            <th className="py-1">場面</th>
            <th>シーン</th>
            <th>最初の 1 回だけ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.trigger} className="border-t border-black/5 dark:border-white/10">
              <td className="py-1.5">{SCENE_TRIGGERS[i].label}</td>
              <td>
                <select value={r.scene_id ?? ""} onChange={(e) => set(i, { scene_id: e.target.value === "" ? null : Number(e.target.value) })} className={`${box} w-72`}>
                  <option value="">（出さない）</option>
                  {scenes.map((s) => (
                    <option key={s.id} value={s.id ?? ""}>{s.name}</option>
                  ))}
                </select>
              </td>
              <td>
                <input type="checkbox" checked={r.once} disabled={!r.scene_id} onChange={(e) => set(i, { once: e.target.checked })} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={save} disabled={busy} className="rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {busy ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
