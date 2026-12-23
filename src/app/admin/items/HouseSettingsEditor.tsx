"use client";

import { NumberInput } from "@/components/NumberInput";
import { useState, useTransition } from "react";
import { saveHouseSettingsAction, type HouseSettingsPayload } from "./actions";
import { ItemIcon, uploadItemImage } from "./ItemEditor";

const FIELDS: { key: Exclude<keyof HouseSettingsPayload, "species_egg_image_path">; label: string; max: number }[] = [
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
  const [uploading, setUploading] = useState(false);
  const pickImage = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMessage({ text: "画像ファイルを選んでください", error: true });
    setUploading(true);
    try {
      const path = await uploadItemImage(file);
      setV((x) => ({ ...x, species_egg_image_path: path }));
      setMessage({ text: "画像をアップロードしました。保存すると反映されます" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setUploading(false);
    }
  };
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
            <NumberInput
              min={1}
              max={f.max}
              value={v[f.key]}
              onChange={(e) => setV((x) => ({ ...x, [f.key]: Math.min(f.max, Math.max(1, Math.trunc(Number(e.target.value) || 1))) }))}
              className="w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <ItemIcon path={v.species_egg_image_path} name="タマゴ" size={48} />
        <div className="space-y-1">
          <p className="text-xs font-semibold">「○○のタマゴ」のデフォルト画像</p>
          <p className="text-xs opacity-70">保存すると、画像がない・前のデフォルト画像のままの「○○のタマゴ」がすべてこの画像になります（個別に画像を付けたタマゴはそのまま）。これから作られるタマゴにも付きます。</p>
          <div className="flex gap-3 text-xs">
            <label className="cursor-pointer underline">
              {uploading ? "アップロード中…" : v.species_egg_image_path ? "画像を変える" : "画像を選ぶ"}
              <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={(e) => pickImage(e.target.files?.[0])} />
            </label>
            {v.species_egg_image_path && (
              <button onClick={() => setV((x) => ({ ...x, species_egg_image_path: null }))} className="underline opacity-70">
                画像を外す
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button
          disabled={pending || uploading}
          onClick={() =>
            start(async () => {
              const res = await saveHouseSettingsAction(v);
              setMessage(res.error ? { text: res.error, error: true } : { text: "保存しました（「○○のタマゴ」の画像はアイテム一覧を読み直すと反映されます）" });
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
