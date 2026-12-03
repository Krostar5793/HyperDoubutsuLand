"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { publicImageUrl } from "@/lib/game/storage";
import { createClient } from "@/lib/supabase/client";
import { deleteItemAction, saveItemAction, type FusionRankPayload, type ItemEffectType, type ItemPayload } from "./actions";

export type EditorItem = ItemPayload & {
  id: number | null;
  fusionRanks: FusionRankPayload[];
  /** 手に入るエリア（「エリア名（宝箱）」など） */
  foundIn: string[];
  /** 持っているプレイヤーの数と、全員の合計 */
  holders: number;
  total: number;
};

/** 効果の種類ごとの説明。使える場所は効果で決まる（効果が働く場所でしか使えないため） */
const EFFECTS: Record<
  ItemEffectType,
  { label: string; help: string; valueLabel?: string; battle: boolean; field: boolean; defaultValue?: number }
> = {
  none: { label: "効果なし", help: "使えないアイテム。素材・合成用・換金用などに。", battle: false, field: false },
  recruit_boost: {
    label: "仲間になりやすくする",
    help: "戦闘中に使う。選んだ敵 1 体の「仲間になる確率」を、その戦闘のあいだ ○ 倍にする。",
    valueLabel: "倍率（例: 2 = 2倍）",
    battle: true,
    field: false,
    defaultValue: 2,
  },
  box_expand: {
    label: "控えの上限を増やす",
    help: "フィールド（アイテム画面）で使う。控えの上限を ○ 体増やす。",
    valueLabel: "増やす数",
    battle: false,
    field: true,
    defaultValue: 10,
  },
};

const NEW_ITEM: EditorItem = {
  id: null,
  name: "",
  description: "",
  image_path: null,
  effect_type: "none",
  effect_value: null,
  usable_in_battle: false,
  usable_in_field: false,
  fusionRanks: [],
  foundIn: [],
  holders: 0,
  total: 0,
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const input = `w-full ${box}`;

/** 画像を Images バケットの items/ フォルダにアップロードして、パスを返す */
async function uploadItemImage(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `items/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

function ItemIcon({ path, name, size }: { path: string | null; name: string; size: number }) {
  const url = publicImageUrl(path);
  if (!url)
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded bg-amber-100 font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-100"
        style={{ width: size, height: size, fontSize: size * 0.45 }}
      >
        {name.slice(0, 1) || "?"}
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={name} className="shrink-0 rounded object-contain" style={{ width: size, height: size }} />;
}

export function ItemEditor({ items, ranks }: { items: EditorItem[]; ranks: { code: string; itemId: number | null }[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<EditorItem | null>(items[0] ?? null);
  const [filter, setFilter] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof EditorItem>(key: K, value: EditorItem[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const itemName = (id: number | null) => items.find((i) => i.id === id)?.name ?? `#${id}`;

  const open = (i: EditorItem) => {
    setDraft(i);
    setMessage(null);
  };

  const setEffect = (type: ItemEffectType) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            effect_type: type,
            effect_value: type === "none" ? null : d.effect_value ?? EFFECTS[type].defaultValue ?? 1,
            usable_in_battle: EFFECTS[type].battle,
            usable_in_field: EFFECTS[type].field,
          }
        : d,
    );

  const pickImage = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMessage({ text: "画像ファイルを選んでください", error: true });
    setUploading(true);
    try {
      set("image_path", await uploadItemImage(file));
      setMessage({ text: "画像をアップロードしました。保存すると反映されます" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setUploading(false);
    }
  };

  const toggleRank = (code: string, on: boolean) =>
    set(
      "fusionRanks",
      on ? [...draft!.fusionRanks, { code, quantity: 1 }] : draft!.fusionRanks.filter((r) => r.code !== code),
    );

  const save = () => {
    if (!draft) return;
    const { id, fusionRanks } = draft;
    const payload: ItemPayload = {
      name: draft.name,
      description: draft.description,
      image_path: draft.image_path,
      effect_type: draft.effect_type,
      effect_value: draft.effect_value,
      usable_in_battle: draft.usable_in_battle,
      usable_in_field: draft.usable_in_field,
    };
    startTransition(async () => {
      const res = await saveItemAction(id, payload, fusionRanks);
      if (res.error) return setMessage({ text: res.error, error: true });
      setDraft({ ...draft, id: res.id ?? id });
      setMessage({ text: `「${draft.name}」を保存しました` });
      router.refresh();
    });
  };

  const remove = () => {
    if (!draft?.id) return;
    const notes = [
      draft.holders ? `${draft.holders} 人のプレイヤーの所持品（合計 ${draft.total} 個）から消えます。` : "",
      draft.foundIn.length ? `${draft.foundIn.join("・")} の候補から外れます。` : "",
      draft.fusionRanks.length ? `ランク ${draft.fusionRanks.map((r) => r.code).join("・")} の合成はアイテム不要になります。` : "",
    ].filter(Boolean);
    if (!confirm(`「${draft.name}」を削除します。\n${notes.join("\n")}\nよろしいですか？`)) return;
    startTransition(async () => {
      const res = await deleteItemAction(draft.id!);
      if (res.error) return setMessage({ text: res.error, error: true });
      setMessage({ text: `「${draft.name}」を削除しました` });
      setDraft(null);
      router.refresh();
    });
  };

  const shown = items.filter((i) => !filter || i.name.includes(filter));
  const effect = draft ? EFFECTS[draft.effect_type] : null;

  return (
    <div className="flex gap-4 p-4">
      {/* 一覧 */}
      <aside className="w-72 shrink-0 space-y-2">
        <button
          onClick={() => open({ ...NEW_ITEM, fusionRanks: [] })}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          ＋ 新しいアイテム
        </button>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="名前でしぼりこむ" className={input} />
        <ul className="space-y-1">
          {shown.map((i) => (
            <li key={i.id}>
              <button
                onClick={() => open(i)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  draft?.id === i.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-950 dark:hover:bg-white/10"
                }`}
              >
                <ItemIcon path={i.image_path} name={i.name} size={24} />
                <span className="flex-1 truncate font-semibold">{i.name}</span>
                <span className="text-xs opacity-70">{EFFECTS[i.effect_type].label}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* 編集 */}
      <main className="flex-1">
        {message && (
          <p
            className={`mb-3 rounded-lg p-3 text-sm ${
              message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            }`}
          >
            {message.text}
          </p>
        )}
        {!draft || !effect ? (
          <p className="text-sm opacity-70">左の一覧からアイテムを選ぶか、「新しいアイテム」を押してください。</p>
        ) : (
          <div className="max-w-3xl space-y-4 rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="text-lg font-bold">{draft.id ? `アイテム #${draft.id}` : "新しいアイテム"}</h2>

            <div className="flex gap-4">
              {/* 画像 */}
              <div
                className="flex w-36 shrink-0 flex-col items-center gap-2"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  pickImage(e.dataTransfer.files[0]);
                }}
              >
                <ItemIcon path={draft.image_path} name={draft.name} size={96} />
                <label className="cursor-pointer rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700">
                  {uploading ? "アップロード中…" : draft.image_path ? "画像を変える" : "画像を選ぶ"}
                  <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={(e) => pickImage(e.target.files?.[0])} />
                </label>
                {draft.image_path && (
                  <button onClick={() => set("image_path", null)} className="text-xs underline opacity-70">
                    画像を外す
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-3 text-sm">
                <label className="block space-y-1">
                  <span className="font-semibold">名前</span>
                  <input value={draft.name} onChange={(e) => set("name", e.target.value)} className={input} />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold">説明（プレイヤーのアイテム画面に出ます）</span>
                  <textarea value={draft.description} onChange={(e) => set("description", e.target.value)} rows={2} className={input} />
                </label>
              </div>
            </div>

            {/* 効果 */}
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">効果</h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs opacity-70">種類</span>
                  <select value={draft.effect_type} onChange={(e) => setEffect(e.target.value as ItemEffectType)} className={input}>
                    {Object.entries(EFFECTS).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </label>
                {effect.valueLabel && (
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">{effect.valueLabel}</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={draft.effect_value ?? ""}
                      onChange={(e) => set("effect_value", e.target.value === "" ? null : Number(e.target.value))}
                      className={input}
                    />
                  </label>
                )}
              </div>
              <p className="text-xs opacity-70">{effect.help.replace("○", String(draft.effect_value ?? "○"))}</p>
              <p className="text-xs">
                使える場所:{" "}
                {draft.usable_in_battle ? "戦闘中" : draft.usable_in_field ? "フィールド（アイテム画面）" : "なし"}
                <span className="opacity-60">（効果の種類で決まります）</span>
              </p>
            </section>

            {/* 合成 */}
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">
                合成に使う{" "}
                <span className="text-xs font-normal opacity-60">（チェックしたランクのモンスターを合成するとき、このアイテムを消費する。1 ランクにつき 1 種類）</span>
              </h3>
              <ul className="flex flex-wrap gap-2">
                {ranks.map((r) => {
                  const mine = draft.fusionRanks.find((x) => x.code === r.code);
                  const other = r.itemId !== null && r.itemId !== draft.id ? itemName(r.itemId) : null;
                  return (
                    <li key={r.code} className={`flex items-center gap-1 rounded px-2 py-1 ${mine ? "bg-emerald-100 dark:bg-emerald-900/50" : "bg-black/5 dark:bg-white/10"}`}>
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={!!mine} onChange={(e) => toggleRank(r.code, e.target.checked)} />
                        <span className="font-semibold">{r.code}</span>
                      </label>
                      {mine ? (
                        <>
                          <input
                            type="number"
                            min={1}
                            value={mine.quantity}
                            onChange={(e) =>
                              set(
                                "fusionRanks",
                                draft.fusionRanks.map((x) => (x.code === r.code ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)),
                              )
                            }
                            className={`${box} w-14 text-xs`}
                          />
                          <span className="text-xs">個</span>
                          {other && <span className="text-xs text-amber-700 dark:text-amber-300">（{other} から置き換え）</span>}
                        </>
                      ) : (
                        other && <span className="text-xs opacity-60">今: {other}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            {draft.id && (
              <div className="space-y-1 text-xs opacity-70">
                <p>手に入る場所: {draft.foundIn.length ? draft.foundIn.join("・") : "なし（エリアエディタの落とし物・宝箱で設定）"}</p>
                <p>
                  持っているプレイヤー: {draft.holders} 人（合計 {draft.total} 個）
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button
                onClick={save}
                disabled={pending || uploading}
                className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {pending ? "保存中…" : "保存"}
              </button>
              {draft.id && (
                <button onClick={remove} disabled={pending} className="ml-auto rounded-md border border-red-500 px-3 py-2 text-sm text-red-600">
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
