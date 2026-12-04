"use client";

import { useState, useTransition } from "react";
import { EQUIPMENT_SLOTS, MAX_PLUS, type EquipmentSlot } from "@/lib/game/equipment";
import { describePassive, scaleEquipmentEffect } from "@/lib/game/passives";
import { publicImageUrl } from "@/lib/game/storage";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { PassiveEffectsEditor, type PassivePayload } from "../skills/PassiveEffectsEditor";

export type EditorEquipment = {
  id: number | null;
  name: string;
  description: string;
  image_path: string | null;
  slot: EquipmentSlot;
  growth_per_level: number;
  sell_price: number | null;
  effects: PassivePayload[];
  /** 鍛冶工房: 作る・強化の費用と素材（費用が null なら作れない / 強化できない） */
  forge: ForgeSettings;
  holders: number;
  total: number;
};

type Named = { id: number; name: string };
type Material = { item_id: number; quantity: number };
export type ForgeSettings = { craft_cost: number | null; upgrade_cost: number | null; craft: Material[]; upgrade: Material[] };

const NEW: EditorEquipment = {
  id: null,
  name: "",
  description: "",
  image_path: null,
  slot: "weapon",
  growth_per_level: 10,
  sell_price: null,
  effects: [],
  forge: { craft_cost: null, upgrade_cost: null, craft: [], upgrade: [] },
  holders: 0,
  total: 0,
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const input = `w-full ${box}`;

async function uploadEquipmentImage(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `equipments/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

/** 装備のアイコン（画像がなければ種類の頭文字） */
export function EquipmentIcon({ path, slot, size }: { path: string | null; slot: EquipmentSlot; size: number }) {
  const url = publicImageUrl(path);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded bg-amber-100 font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-100"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {EQUIPMENT_SLOTS[slot][0]}
    </span>
  );
}

export function EquipmentEditor({
  equipments,
  skills,
  elements,
  statusEffects,
  levels,
  items,
}: {
  equipments: EditorEquipment[];
  skills: Named[];
  elements: Named[];
  statusEffects: Named[];
  levels: { code: string; name: string }[];
  /** 素材に選べるアイテム */
  items: Named[];
}) {
  const [draft, setDraft] = useState<EditorEquipment | null>(equipments[0] ?? null);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof EditorEquipment>(k: K, v: EditorEquipment[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const names = {
    elements: Object.fromEntries(elements.map((e) => [e.id, e.name])),
    statusEffects: Object.fromEntries(statusEffects.map((e) => [e.id, e.name])),
    skills: Object.fromEntries(skills.map((e) => [e.id, e.name])),
    levels: Object.fromEntries(levels.map((l) => [l.code, l.name])),
  };

  const open = (e: EditorEquipment) => {
    setDraft(e);
    setMessage(null);
  };

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) return setMessage({ text: "名前を入れてください", error: true });
    startTransition(async () => {
      const { data, error } = await createClient().rpc("save_equipment", {
        p_id: draft.id as number,
        p_equipment: {
          name: draft.name,
          description: draft.description,
          image_path: draft.image_path,
          slot: draft.slot,
          growth_per_level: draft.growth_per_level,
          sell_price: draft.sell_price,
        } as unknown as Json,
        p_effects: draft.effects as unknown as Json,
      });
      if (error) {
        return setMessage({
          text: error.message.includes("Equipment_Effects_params") ? "効果に、足りない設定があります" : error.message,
          error: true,
        });
      }
      const id = data ?? draft.id;
      const forge = await createClient().rpc("save_equipment_forge", { p_equipment_id: id!, p_settings: draft.forge as unknown as Json });
      if (forge.error) return setMessage({ text: forge.error.message, error: true });
      notifyChanged();
      setDraft({ ...draft, id });
      setMessage({ text: `「${draft.name}」を保存しました` });
    });
  };

  const duplicate = () => {
    if (!draft) return;
    setDraft({
      ...draft,
      id: null,
      name: `${draft.name}のコピー`,
      effects: draft.effects.map((e) => ({ ...e })),
      forge: { ...draft.forge, craft: draft.forge.craft.map((m) => ({ ...m })), upgrade: draft.forge.upgrade.map((m) => ({ ...m })) },
      holders: 0,
      total: 0,
    });
    setMessage({ text: `「${draft.name}」を複製しました。名前などを変えて「保存」すると、新しい装備として追加されます` });
  };

  const remove = () => {
    if (!draft?.id) return;
    const note = draft.holders ? `\n${draft.holders} 人のプレイヤーが持っている ${draft.total} 個も消えます。` : "";
    if (!confirm(`「${draft.name}」を削除します。${note}\nよろしいですか？`)) return;
    startTransition(async () => {
      const { error } = await createClient().rpc("delete_equipment", { p_id: draft.id! });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: `「${draft.name}」を削除しました` });
      setDraft(null);
    });
  };

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMessage({ text: "画像ファイルを選んでください", error: true });
    setUploading(true);
    try {
      set("image_path", await uploadEquipmentImage(file));
      setMessage({ text: "画像をアップロードしました。保存すると反映されます" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setUploading(false);
    }
  };

  const shown = equipments.filter((e) => !filter || e.name.includes(filter));

  return (
    <div className="flex gap-4 p-4">
      <aside className="w-72 shrink-0 space-y-2">
        <button onClick={() => open({ ...NEW })} className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
          ＋ 新しい装備
        </button>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="名前でしぼりこむ" className={input} />
        <ul className="space-y-1">
          {shown.map((e) => (
            <li key={e.id}>
              <button
                onClick={() => open(e)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  draft?.id === e.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-950 dark:hover:bg-white/10"
                }`}
              >
                <EquipmentIcon path={e.image_path} slot={e.slot} size={24} />
                <span className="flex-1 truncate font-semibold">{e.name}</span>
                <span className="text-xs opacity-70">{EQUIPMENT_SLOTS[e.slot]}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <main className="flex-1">
        {message && (
          <p className={`mb-3 rounded-lg p-3 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
            {message.text}
          </p>
        )}
        {!draft ? (
          <p className="text-sm opacity-70">左の一覧から装備を選ぶか、「新しい装備」を押してください。</p>
        ) : (
          <div className="max-w-3xl space-y-4 rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="text-lg font-bold">{draft.id ? `装備 #${draft.id}` : "新しい装備"}</h2>
            <div className="flex items-center gap-3">
              <EquipmentIcon path={draft.image_path} slot={draft.slot} size={72} />
              <label className="cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white">
                {uploading ? "アップロード中…" : draft.image_path ? "画像を変える" : "画像を選ぶ"}
                <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={(e) => pickImage(e.target.files?.[0])} />
              </label>
              {draft.image_path && (
                <button onClick={() => set("image_path", null)} className="text-xs underline opacity-70">
                  画像を外す
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="col-span-2 space-y-1">
                <span className="font-semibold">名前</span>
                <input value={draft.name} onChange={(e) => set("name", e.target.value)} className={input} />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-semibold">説明</span>
                <textarea value={draft.description} onChange={(e) => set("description", e.target.value)} rows={2} className={input} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">種類</span>
                <select value={draft.slot} onChange={(e) => set("slot", e.target.value as EquipmentSlot)} className={input}>
                  {(Object.keys(EQUIPMENT_SLOTS) as EquipmentSlot[]).map((k) => (
                    <option key={k} value={k}>{EQUIPMENT_SLOTS[k]}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">強化 1 回ごとの伸び（%）</span>
                <input
                  type="number"
                  min={0}
                  value={draft.growth_per_level}
                  onChange={(e) => set("growth_per_level", Math.max(0, Number(e.target.value) || 0))}
                  className={input}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">売値（ペリーカ。空なら売れない）</span>
                <input
                  type="number"
                  min={0}
                  value={draft.sell_price ?? ""}
                  onChange={(e) => set("sell_price", e.target.value === "" ? null : Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
                  className={input}
                />
              </label>
            </div>
            <PassiveEffectsEditor
              value={draft.effects}
              onChange={(v) => set("effects", v)}
              skills={skills}
              elements={elements}
              statusEffects={statusEffects}
              levels={levels}
              title="装備の効果"
              note="（身に着けたモンスターに効く。パッシブ特技と同じ効果が使える）"
            />
            {draft.effects.length > 0 && (
              <p className="text-xs opacity-70">
                +{MAX_PLUS} のとき:{" "}
                {draft.effects.map((p) => describePassive(scaleEquipmentEffect({ ...p, skill_id: 0 }, MAX_PLUS, draft.growth_per_level), names)).join(" / ")}
              </p>
            )}
            <ForgeEditor value={draft.forge} onChange={(v) => set("forge", v)} items={items} />
            {draft.id && (
              <p className="text-xs opacity-70">
                持っているプレイヤー: {draft.holders} 人（合計 {draft.total} 個）
              </p>
            )}
            <div className="flex items-center gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button onClick={save} disabled={pending || uploading} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {pending ? "保存中…" : "保存"}
              </button>
              {draft.id && (
                <button onClick={duplicate} disabled={pending} className="ml-auto rounded-md border border-emerald-600 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">
                  複製
                </button>
              )}
              {draft.id && (
                <button onClick={remove} disabled={pending} className="rounded-md border border-red-500 px-3 py-2 text-sm text-red-600">
                  削除
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/** 鍛冶工房の設定（作る・強化の費用と素材） */
function ForgeEditor({ value, onChange, items }: { value: ForgeSettings; onChange: (v: ForgeSettings) => void; items: Named[] }) {
  const materials = (key: "craft" | "upgrade") => (
    <div className="space-y-1">
      {value[key].map((m, i) => (
        <div key={i} className="flex items-center gap-2">
          <select
            value={m.item_id}
            onChange={(e) => onChange({ ...value, [key]: value[key].map((x, j) => (j === i ? { ...x, item_id: Number(e.target.value) } : x)) })}
            className={`${box} min-w-0 flex-1`}
          >
            {items.map((it) => (
              <option key={it.id} value={it.id}>{it.name}</option>
            ))}
          </select>
          <span>×</span>
          <input
            type="number"
            min={1}
            value={m.quantity}
            onChange={(e) => onChange({ ...value, [key]: value[key].map((x, j) => (j === i ? { ...x, quantity: Math.max(1, Math.trunc(Number(e.target.value) || 1)) } : x)) })}
            className={`${box} w-16`}
          />
          <button onClick={() => onChange({ ...value, [key]: value[key].filter((_, j) => j !== i) })} className="text-xs text-red-600 underline">
            外す
          </button>
        </div>
      ))}
      {items.length > 0 && (
        <button
          onClick={() => onChange({ ...value, [key]: [...value[key], { item_id: items[0].id, quantity: 1 }] })}
          className="rounded border border-emerald-600 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-400"
        >
          ＋ 素材
        </button>
      )}
    </div>
  );
  const cost = (key: "craft_cost" | "upgrade_cost", label: string) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={value[key] !== null} onChange={(e) => onChange({ ...value, [key]: e.target.checked ? 0 : null })} />
      {label}
      {value[key] !== null && (
        <>
          <input
            type="number"
            min={0}
            value={value[key] ?? 0}
            onChange={(e) => onChange({ ...value, [key]: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
            className={`${box} w-24`}
          />
          <span>P</span>
        </>
      )}
    </label>
  );
  return (
    <section className="space-y-3 text-sm">
      <h3 className="font-semibold">鍛冶工房</h3>
      <div className="space-y-1 rounded border border-black/10 p-2 dark:border-white/15">
        {cost("craft_cost", "作れる。費用")}
        {value.craft_cost !== null && (
          <>
            <p className="text-xs opacity-70">作るのに使う素材</p>
            {materials("craft")}
          </>
        )}
      </div>
      <div className="space-y-1 rounded border border-black/10 p-2 dark:border-white/15">
        {cost("upgrade_cost", "強化できる（+10 まで）。1 回の費用の基準")}
        {value.upgrade_cost !== null && (
          <>
            <p className="text-xs opacity-70">強化 1 回の素材の基準（+n にするときは、費用も素材も n 倍。例: +3 にするには 3 倍）</p>
            {materials("upgrade")}
          </>
        )}
      </div>
    </section>
  );
}
