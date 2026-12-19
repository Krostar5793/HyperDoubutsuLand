"use client";

import { useState, useTransition } from "react";
import { describeItemEffect } from "@/lib/game/items";
import { describePassive } from "@/lib/game/passives";
import { PassiveEffectsEditor, type PassivePayload } from "../skills/PassiveEffectsEditor";
import { publicImageUrl } from "@/lib/game/storage";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";
import { deleteItemAction, saveItemAction, type FusionRankPayload, type IngredientPayload, type ItemEffectType, type ItemPayload } from "./actions";

export type EditorItem = ItemPayload & {
  id: number | null;
  fusionRanks: FusionRankPayload[];
  /** 料理: 味方全員にかかる効果と、作るのに使う材料 */
  dishEffects: PassivePayload[];
  ingredients: IngredientPayload[];
  /** 手に入るエリア（「エリア名（宝箱）」など） */
  foundIn: string[];
  /** 持っているプレイヤーの数と、全員の合計 */
  holders: number;
  total: number;
};

/** 効果の種類ごとの説明。使える場所は効果で決まる（効果が働く場所でしか使えないため） */
const EFFECTS: Record<
  ItemEffectType,
  {
    label: string;
    help: string;
    valueLabel?: string;
    battle: boolean;
    field: boolean;
    explore?: boolean;
    defaultValue?: number;
    /** 対象（1 体 / 味方全員）を選べるか */
    hasTarget?: boolean;
  }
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
  heal_hp: {
    label: "HP 回復",
    help: "戦闘中・探索のポーズ中に使う。HP を回復する（倒れたモンスターには効かない）。",
    valueLabel: "回復量",
    battle: true,
    field: false,
    explore: true,
    defaultValue: 30,
    hasTarget: true,
  },
  heal_mp: {
    label: "MP 回復",
    help: "戦闘中・探索のポーズ中に使う。MP を回復する（倒れたモンスターには効かない）。",
    valueLabel: "回復量",
    battle: true,
    field: false,
    explore: true,
    defaultValue: 20,
    hasTarget: true,
  },
  stat_up: {
    label: "ステータスアップ",
    help: "戦闘中に使う。ステータスを上げる（1 段階 +20%、最大 4 段階。ダウンと打ち消し合う）。決めたターン数がたつと切れる。",
    battle: true,
    field: false,
    hasTarget: true,
  },
  cure: {
    label: "状態異常の解除",
    help: "戦闘中に使う。ステータスダウンをすべて治す。",
    battle: true,
    field: false,
    hasTarget: true,
  },
  exp_boost: {
    label: "経験値アップ",
    help: "探索のポーズ中に使う。その探索が終わるまで、戦闘で得る経験値が ○ 倍になる（重ねがけはできない）。",
    valueLabel: "倍率（例: 1.5 = 1.5倍）",
    battle: false,
    field: false,
    explore: true,
    defaultValue: 1.5,
  },
  dish: {
    label: "料理",
    help: "マイハウスで材料から作る。編成画面でセットすると、探索を始めるときに 1 個消費して、その探索の間ずっと味方全員に効く。",
    battle: false,
    field: false,
  },
  seed: {
    label: "タネ",
    help: "マイハウスの農園に植える。決めた時間がたつと、育つアイテムを決めた範囲の個数（ランダム）収穫できる。1 個で区画を 1 つ使う。",
    battle: false,
    field: false,
  },
  farm_expand: {
    label: "農園の拡張チケット",
    help: "フィールド（アイテム画面）で使う。マイハウスの農園の区画を ○ 増やす（50 区画まで）。",
    valueLabel: "増やす区画の数",
    battle: false,
    field: true,
    defaultValue: 1,
  },
  egg: {
    label: "モンスターのタマゴ",
    help: "マイハウスの預り所に置くと、決めた時間でふ化する。生まれるのは、決めた種族か、決めたランクの「通常合成で生まれるモンスター」（図鑑の「合成で選べる」がオン）の中から等確率で 1 匹。控えがいっぱいなら保管庫へ。預り所でモンスターを預けるともらえる「○○のタマゴ」は、種族ごとに自動で作られる。",
    battle: false,
    field: false,
  },
  skill_learn: {
    label: "特技を覚える",
    help: "アイテム画面の「覚えさせる」から使う。選んだモンスターに、決めた特技を覚えさせる（1 個消費）。特技の枠（サイズで決まる。特技ごとの枠の消費の合計）が足りなければ、覚えている特技を選んで忘れさせる。すでに覚えている特技や、預り所にいるモンスターには使えない。",
    battle: false,
    field: false,
  },
  explore_skip: {
    label: "探索スキップチケット",
    help: "探索の画面で、クリアしたことのあるエリアの「スキップ」に使う。1 枚で探索 1 回を最後まで一気に進め、戦闘はパーティに関係なくすべて勝ちになる。",
    battle: false,
    field: false,
  },
};

const STAT_OPTIONS = [
  ["atk", "攻撃"],
  ["def", "防御"],
  ["int", "賢さ"],
  ["spd", "素早さ"],
] as const;

const NEW_ITEM: EditorItem = {
  id: null,
  name: "",
  description: "",
  image_path: null,
  effect_type: "none",
  effect_value: null,
  effect_mode: "fixed",
  effect_target: "one",
  effect_stat: null,
  effect_stages: null,
  effect_turns: null,
  usable_in_battle: false,
  usable_in_field: false,
  usable_in_explore: false,
  dish_recruit_percent: 0,
  seed_crop_item_id: null,
  seed_grow_minutes: null,
  seed_min_quantity: null,
  seed_max_quantity: null,
  seed_return_min: 0,
  seed_return_max: 2,
  egg_rank: null,
  egg_level: 1,
  egg_species_id: null,
  egg_hatch_minutes: 60,
  learn_skill_id: null,
  dishEffects: [],
  ingredients: [],
  fusionRanks: [],
  foundIn: [],
  holders: 0,
  total: 0,
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const input = `w-full ${box}`;

/** 画像を Images バケットの items/ フォルダにアップロードして、パスを返す */
export async function uploadItemImage(file: File): Promise<string> {
  const img = await compressImage(file, IMAGE_MAX_SIDE.items);
  const ext = img.ext;
  const path = `items/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, img.blob, {
    cacheControl: "3600",
    upsert: false,
    contentType: img.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

export function ItemIcon({ path, name, size }: { path: string | null; name: string; size: number }) {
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

type Named = { id: number; name: string };
/** 料理の効果の編集に使う名前 */
export type EffectRefs = {
  skills: Named[];
  elements: Named[];
  statusEffects: (Named & { effect_type?: string })[];
  levels: { code: string; name: string }[];
  skillTypes: Named[];
  /** タマゴから生まれる候補: ランク → 通常合成で生まれるモンスターの名前 */
  eggSpecies: Record<string, string[]>;
  /** 種族を決めたタマゴに選べる種族（すべて） */
  species: Named[];
  /** 特技を覚えるアイテムで選べる特技（パッシブ特技も含む） */
  learnSkills?: (Named & { passive: boolean; slotCost: number })[];
};

export function ItemEditor({ items, ranks, refs }: { items: EditorItem[]; ranks: { code: string; itemId: number | null }[]; refs: EffectRefs }) {
  const [draft, setDraft] = useState<EditorItem | null>(items[0] ?? null);
  const [filter, setFilter] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof EditorItem>(key: K, value: EditorItem[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const itemName = (id: number | null) => items.find((i) => i.id === id)?.name ?? `#${id}`;
  const names = {
    elements: Object.fromEntries(refs.elements.map((e) => [e.id, e.name])),
    statusEffects: Object.fromEntries(refs.statusEffects.map((e) => [e.id, e.name])),
    skills: Object.fromEntries(refs.skills.map((e) => [e.id, e.name])),
    levels: Object.fromEntries(refs.levels.map((l) => [l.code, l.name])),
    skillTypes: Object.fromEntries(refs.skillTypes.map((t) => [t.id, t.name])),
  };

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
            effect_value: EFFECTS[type].valueLabel ? (d.effect_value ?? EFFECTS[type].defaultValue ?? 1) : null,
            effect_stat: type === "stat_up" ? (d.effect_stat ?? "atk") : null,
            effect_stages: type === "stat_up" ? (d.effect_stages ?? 1) : null,
            effect_turns: type === "stat_up" ? (d.effect_turns ?? 3) : null,
            seed_grow_minutes: type === "seed" ? (d.seed_grow_minutes ?? 60) : d.seed_grow_minutes,
            seed_min_quantity: type === "seed" ? (d.seed_min_quantity ?? 1) : d.seed_min_quantity,
            seed_max_quantity: type === "seed" ? (d.seed_max_quantity ?? 3) : d.seed_max_quantity,
            learn_skill_id: type === "skill_learn" ? (d.learn_skill_id ?? refs.learnSkills?.[0]?.id ?? null) : d.learn_skill_id,
            egg_rank: type === "egg" && !d.egg_species_id ? (d.egg_rank ?? ranks[ranks.length - 1]?.code ?? null) : d.egg_rank,
            usable_in_battle: EFFECTS[type].battle,
            usable_in_field: EFFECTS[type].field,
            usable_in_explore: !!EFFECTS[type].explore,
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
      effect_mode: draft.effect_mode,
      effect_target: draft.effect_target,
      effect_stat: draft.effect_stat,
      effect_stages: draft.effect_stages,
      effect_turns: draft.effect_turns,
      usable_in_battle: draft.usable_in_battle,
      usable_in_field: draft.usable_in_field,
      usable_in_explore: draft.usable_in_explore,
      dish_recruit_percent: draft.dish_recruit_percent,
      seed_crop_item_id: draft.seed_crop_item_id,
      seed_grow_minutes: draft.seed_grow_minutes,
      seed_min_quantity: draft.seed_min_quantity,
      seed_max_quantity: draft.seed_max_quantity,
      seed_return_min: draft.seed_return_min,
      seed_return_max: draft.seed_return_max,
      egg_rank: draft.egg_species_id ? null : draft.egg_rank,
      egg_level: draft.egg_level,
      egg_species_id: draft.egg_species_id,
      egg_hatch_minutes: draft.egg_hatch_minutes,
      learn_skill_id: draft.effect_type === "skill_learn" ? draft.learn_skill_id : null,
    };
    if (draft.effect_type === "skill_learn" && !draft.learn_skill_id) return setMessage({ text: "覚えさせる特技を決めてください", error: true });
    if (draft.effect_type === "egg" && !draft.egg_rank && !draft.egg_species_id)
      return setMessage({ text: "タマゴは、生まれるモンスター（ランクか種族）を決めてください", error: true });
    if (draft.effect_type === "seed" && (!draft.seed_crop_item_id || !draft.seed_grow_minutes))
      return setMessage({ text: "タネは、育つアイテムと育つ時間を決めてください", error: true });
    const dish = draft.effect_type === "dish" ? { effects: draft.dishEffects, ingredients: draft.ingredients } : undefined;
    startTransition(async () => {
      const res = await saveItemAction(id, payload, fusionRanks, dish);
      if (res.error) return setMessage({ text: res.error, error: true });
      setDraft({ ...draft, id: res.id ?? id });
      setMessage({ text: `「${draft.name}」を保存しました` });
    });
  };

  /**
   * 今の内容（保存していない変更も含む）をコピーして、新しいアイテムとして開く。保存するまで追加されない。
   * 合成に使うランクは 1 ランクにつき 1 種類なので、コピーしない（コピー元から奪わないように）
   */
  const duplicate = () => {
    if (!draft) return;
    setDraft({ ...draft, id: null, name: `${draft.name}のコピー`, fusionRanks: [], foundIn: [], holders: 0, total: 0 });
    setMessage({ text: `「${draft.name}」を複製しました。名前などを変えて「保存」すると、新しいアイテムとして追加されます（合成に使う設定はコピーしません）` });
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
    });
  };

  const shown = items.filter((i) => !filter || i.name.includes(filter));
  const effect = draft ? EFFECTS[draft.effect_type] : null;

  return (
    <div className="flex items-start gap-4 p-4">
      {/* 一覧（画面に固定して、一覧だけでスクロールする） */}
      <aside className="sticky top-2 flex max-h-[calc(100dvh-1rem)] w-72 shrink-0 flex-col gap-2">
        <button
          onClick={() => open({ ...NEW_ITEM, fusionRanks: [] })}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          ＋ 新しいアイテム
        </button>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="名前でしぼりこむ" className={input} />
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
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
                    <span className="text-xs opacity-70">
                      {effect.valueLabel}
                      {(draft.effect_type === "heal_hp" || draft.effect_type === "heal_mp") && draft.effect_mode === "percent" && "（%。100 まで）"}
                    </span>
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
              {(draft.effect_type === "heal_hp" || draft.effect_type === "heal_mp") && (
                <div className="flex gap-4 text-sm">
                  <span className="text-xs opacity-70">回復量の決め方</span>
                  {(
                    [
                      ["fixed", "固定値"],
                      ["percent", "最大値の割合（%）"],
                    ] as const
                  ).map(([v, label]) => (
                    <label key={v} className="flex items-center gap-1">
                      <input type="radio" checked={draft.effect_mode === v} onChange={() => set("effect_mode", v)} />
                      {label}
                    </label>
                  ))}
                </div>
              )}
              {draft.effect_type === "stat_up" && (
                <div className="grid grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">上げるステータス</span>
                    <select
                      value={draft.effect_stat ?? "atk"}
                      onChange={(e) => set("effect_stat", e.target.value as ItemPayload["effect_stat"])}
                      className={input}
                    >
                      {STAT_OPTIONS.map(([v, label]) => (
                        <option key={v} value={v}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">段階（1 段階 +20%）</span>
                    <select value={draft.effect_stages ?? 1} onChange={(e) => set("effect_stages", Number(e.target.value))} className={input}>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>{n} 段階（+{n * 20}%）</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">続くターン数</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={draft.effect_turns ?? 3}
                      onChange={(e) => set("effect_turns", Math.min(99, Math.max(1, Number(e.target.value) || 1)))}
                      className={input}
                    />
                  </label>
                </div>
              )}
              {effect.hasTarget && (
                <div className="flex gap-4 text-sm">
                  <span className="text-xs opacity-70">対象</span>
                  {(
                    [
                      ["one", "味方 1 体（選ぶ）"],
                      ["all", "味方全員"],
                    ] as const
                  ).map(([v, label]) => (
                    <label key={v} className="flex items-center gap-1">
                      <input type="radio" checked={draft.effect_target === v} onChange={() => set("effect_target", v)} />
                      {label}
                    </label>
                  ))}
                </div>
              )}
              <p className="text-xs opacity-70">{effect.help.replace("○", String(draft.effect_value ?? "○"))}</p>
              {draft.effect_type !== "none" && <p className="text-xs">→ {describeItemEffect({ ...draft, learn_skill: { name: refs.learnSkills?.find((k) => k.id === draft.learn_skill_id)?.name ?? "？" } })}</p>}
              <p className="text-xs">
                使える場所:{" "}
                {[
                  draft.usable_in_battle && "戦闘中",
                  draft.usable_in_explore && "探索のポーズ中",
                  draft.usable_in_field && "アイテム画面（探索していないとき）",
                ]
                  .filter(Boolean)
                  .join("・") || "なし"}
                <span className="opacity-60">（効果の種類で決まります）</span>
              </p>
            </section>

            {draft.effect_type === "dish" && (
              <section className="space-y-3 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
                <h3 className="font-semibold">料理の設定</h3>
                <label className="flex items-center gap-2">
                  <span className="text-xs opacity-70">敵が仲間になる確率</span>
                  <span>+</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step="any"
                    value={draft.dish_recruit_percent}
                    onChange={(e) => set("dish_recruit_percent", Math.max(0, Number(e.target.value) || 0))}
                    className={`${box} w-24`}
                  />
                  <span className="text-xs opacity-70">%（50 なら 1.5 倍。ボスには効かない。0 なら変わらない）</span>
                </label>
                <PassiveEffectsEditor
                  value={draft.dishEffects}
                  onChange={(v) => set("dishEffects", v)}
                  skills={refs.skills}
                  elements={refs.elements}
                  statusEffects={refs.statusEffects}
                  levels={refs.levels}
                  skillTypes={refs.skillTypes}
                  title="味方全員にかかる効果"
                  note="（探索の間ずっと、パーティの全員に効く。パッシブ特技と同じ効果が使える）"
                />
                {draft.dishEffects.length > 0 && (
                  <p className="text-xs opacity-70">→ {draft.dishEffects.map((p) => describePassive({ ...p, skill_id: 0 }, names)).join(" / ")}</p>
                )}
                <IngredientsEditor value={draft.ingredients} onChange={(v) => set("ingredients", v)} items={items.filter((i) => i.id !== null && i.id !== draft.id)} />
              </section>
            )}

            {draft.effect_type === "seed" && (
              <section className="space-y-2 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
                <h3 className="font-semibold">タネの設定</h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">育つアイテム（収穫できるもの）</span>
                    <select
                      value={draft.seed_crop_item_id ?? ""}
                      onChange={(e) => set("seed_crop_item_id", e.target.value === "" ? null : Number(e.target.value))}
                      className={input}
                    >
                      <option value="">（選ぶ）</option>
                      {items
                        .filter((i) => i.id !== null && i.id !== draft.id)
                        .map((i) => (
                          <option key={i.id} value={i.id!}>
                            {i.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">育つ時間（分。1 日 = 1440）</span>
                    <input
                      type="number"
                      min={1}
                      max={525600}
                      value={draft.seed_grow_minutes ?? ""}
                      onChange={(e) => set("seed_grow_minutes", e.target.value === "" ? null : Math.max(1, Math.trunc(Number(e.target.value) || 1)))}
                      className={input}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">収穫できる個数（最小）</span>
                    <input
                      type="number"
                      min={1}
                      value={draft.seed_min_quantity ?? 1}
                      onChange={(e) => set("seed_min_quantity", Math.max(1, Math.trunc(Number(e.target.value) || 1)))}
                      className={input}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">収穫できる個数（最大）</span>
                    <input
                      type="number"
                      min={1}
                      value={draft.seed_max_quantity ?? 1}
                      onChange={(e) => set("seed_max_quantity", Math.max(1, Math.trunc(Number(e.target.value) || 1)))}
                      className={input}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">収穫で戻るタネの数（最小）</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={draft.seed_return_min}
                      onChange={(e) => set("seed_return_min", Math.min(99, Math.max(0, Math.trunc(Number(e.target.value) || 0))))}
                      className={input}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">収穫で戻るタネの数（最大）</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={draft.seed_return_max}
                      onChange={(e) => set("seed_return_max", Math.min(99, Math.max(0, Math.trunc(Number(e.target.value) || 0))))}
                      className={input}
                    />
                  </label>
                </div>
              </section>
            )}

            {draft.effect_type === "skill_learn" && (
              <section className="space-y-2 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
                <h3 className="font-semibold">覚えさせる特技</h3>
                <select value={draft.learn_skill_id ?? ""} onChange={(e) => set("learn_skill_id", e.target.value ? Number(e.target.value) : null)} className={input}>
                  <option value="">（選ぶ）</option>
                  {(refs.learnSkills ?? []).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                      {k.passive ? "（パッシブ）" : ""}
                      {k.slotCost !== 1 ? `［枠 ${k.slotCost}］` : ""}
                    </option>
                  ))}
                </select>
              </section>
            )}

            {draft.effect_type === "egg" && (
              <section className="space-y-2 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
                <h3 className="font-semibold">タマゴの設定</h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">生まれるモンスター</span>
                    <select
                      value={draft.egg_species_id ? "species" : "rank"}
                      onChange={(e) =>
                        e.target.value === "species"
                          ? set("egg_species_id", refs.species[0]?.id ?? null)
                          : setDraft((d) => d && { ...d, egg_species_id: null, egg_rank: d.egg_rank ?? ranks[ranks.length - 1]?.code ?? null })
                      }
                      className={input}
                    >
                      <option value="rank">ランクから抽選</option>
                      <option value="species">決まった種族</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">ふ化にかかる時間（分）</span>
                    <input
                      type="number"
                      min={1}
                      max={525600}
                      value={draft.egg_hatch_minutes}
                      onChange={(e) => set("egg_hatch_minutes", Math.min(525600, Math.max(1, Math.trunc(Number(e.target.value) || 1))))}
                      className={input}
                    />
                  </label>
                  {draft.egg_species_id ? (
                    <label className="space-y-1">
                      <span className="text-xs opacity-70">生まれる種族</span>
                      <select value={draft.egg_species_id} onChange={(e) => set("egg_species_id", Number(e.target.value))} className={input}>
                        {refs.species.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            No.{sp.id} {sp.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">生まれるモンスターのランク</span>
                    <select value={draft.egg_rank ?? ""} onChange={(e) => set("egg_rank", e.target.value || null)} className={input}>
                      <option value="">（選ぶ）</option>
                      {ranks.map((r) => (
                        <option key={r.code} value={r.code}>
                          ランク {r.code}（{refs.eggSpecies[r.code]?.length ?? 0} 種）
                        </option>
                      ))}
                    </select>
                  </label>
                  )}
                  <label className="space-y-1">
                    <span className="text-xs opacity-70">生まれたときのレベル</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={draft.egg_level}
                      onChange={(e) => set("egg_level", Math.min(99, Math.max(1, Math.trunc(Number(e.target.value) || 1))))}
                      className={input}
                    />
                  </label>
                </div>
                {draft.egg_rank && !draft.egg_species_id && (
                  <p className="text-xs opacity-70">
                    {refs.eggSpecies[draft.egg_rank]?.length
                      ? `生まれる候補（等確率）: ${refs.eggSpecies[draft.egg_rank].join("、")}`
                      : "このランクには通常合成で生まれるモンスターがいません（孵化できません）"}
                  </p>
                )}
              </section>
            )}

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
                <button
                  onClick={duplicate}
                  disabled={pending}
                  className="ml-auto rounded-md border border-emerald-600 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400"
                >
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

/** 料理の材料（1 個作るのに使うアイテムと個数） */
function IngredientsEditor({
  value,
  onChange,
  items,
}: {
  value: IngredientPayload[];
  onChange: (v: IngredientPayload[]) => void;
  items: { id: number | null; name: string }[];
}) {
  const unused = items.filter((i) => !value.some((v) => v.item_id === i.id));
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold">
        材料 <span className="font-normal opacity-60">（1 個作るのに使うもの。材料がない料理はマイハウスで作れません）</span>
      </h4>
      <ul className="space-y-1">
        {value.map((v, i) => (
          <li key={v.item_id} className="flex items-center gap-2">
            <span className="flex-1">{items.find((x) => x.id === v.item_id)?.name ?? `#${v.item_id}`}</span>
            <input
              type="number"
              min={1}
              max={999}
              value={v.quantity}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, quantity: Math.min(999, Math.max(1, Math.trunc(Number(e.target.value) || 1))) } : x)))}
              className={`${box} w-20`}
            />
            <span className="text-xs">個</span>
            <button onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">
              外す
            </button>
          </li>
        ))}
      </ul>
      {unused.length > 0 && (
        <select
          value=""
          onChange={(e) => e.target.value && onChange([...value, { item_id: Number(e.target.value), quantity: 1 }])}
          className={box}
        >
          <option value="">＋ 材料を足す</option>
          {unused.map((i) => (
            <option key={i.id} value={i.id!}>
              {i.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
