"use client";

import { useState, useTransition } from "react";
import { saveHouseSettingsAction, type HouseSettingsPayload } from "./actions";

const FIELDS: { key: keyof HouseSettingsPayload; label: string; max: number }[] = [
  { key: "daycare_slots", label: "モンスターを預ける枠の数", max: 20 },
  { key: "daycare_minutes", label: "タマゴが生まれるまでの時間（分）", max: 525600 },
  { key: "hatchery_slots", label: "タマゴのふ化器の数", max: 20 },
  { key: "species_egg_minutes", label: "「○○のタマゴ」のふ化にかかる時間（分）", max: 525600 },
];

/** マイハウスの預り所の設定（全プレイヤー共通） */
export function HouseSettingsEditor({ initial }: { initial: HouseSettingsPayload }) {
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  return (
    <section className="mt-4 space-y-2 rounded-lg border border-black/10 bg-white p-3 text-sm dark:border-white/15 dark:bg-neutral-950">
      <h2 className="font-bold">マイハウスの預り所</h2>
      <p className="text-xs opacity-70">
        同じ種族の 2 体を預けると、決めた時間のあとにその種族の「○○のタマゴ」がもらえます（タマゴのアイテムは種族ごとに自動で作られ、ふ化の時間は作ったときの設定になります。あとから変えるときは各タマゴのアイテムで）。
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="space-y-1">
            <span className="block text-xs opacity-70">{f.label}</span>
            <input
              type="number"
              min={1}
              max={f.max}
              value={v[f.key]}
              onChange={(e) => setV((x) => ({ ...x, [f.key]: Math.min(f.max, Math.max(1, Math.trunc(Number(e.target.value) || 1))) }))}
              className="w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
            />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await saveHouseSettingsAction(v);
              setMessage(res.error ? { text: res.error, error: true } : { text: "保存しました" });
            })
          }
          className="rounded-md bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          保存
        </button>
        {message && <span className={message.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-300"}>{message.text}</span>}
      </div>
    </section>
  );
}
