"use client";

import { NumberInput } from "@/components/NumberInput";
import { useState, useTransition } from "react";
import { STAT_LABELS } from "@/lib/game/names";
import { BuffsEditor } from "../skills/BuffsEditor";
import { deleteStatusEffectAction, saveStatusEffectAction, type BarrierKind, type StatusEffectPayload, type StatusEffectType } from "./actions";

export type EditorStatusEffect = StatusEffectPayload & {
  id: number | null;
  /** species_id → 耐性の段階（設定なし＝普通） */
  resistances: Record<number, string>;
  /** この状態異常を付ける特技（「名前（付与率%）」） */
  usedBy: string[];
};

type Species = { id: number; name: string; rank: string | null };
type Level = { code: string; name: string };

/** ステータスダウンで下げられるステータス（HP・MP は下げない） */
const DOWN_STATS = ["atk", "def", "int", "spd"] as const;

const NEW_EFFECT: EditorStatusEffect = {
  id: null,
  name: "",
  description: "",
  effect_type: "stat_down",
  stat: "atk",
  stages: 1,
  turns_min: null,
  turns_max: null,
  value: null,
  chance: null,
  trigger_status_ids: [],
  trigger_buffs: [],
  has_resist: true,
  skill_type_id: null,
  element_id: null,
  barrier_kind: null,
  resistances: {},
  usedBy: [],
};

/** 種類ごとの名前・説明と、使う設定 */
const TYPES: Record<StatusEffectType, { label: string; help: string; turns?: boolean; value?: string; chance?: string }> = {
  stat_down: { label: "ステータスダウン", help: "ステータスを段階で下げる。戦闘が終わるまで続く" },
  confusion: { label: "混乱", help: "特技を使えず、味方も含めたランダムな相手を攻撃する。ターンの終わりに一定の確率で治る", chance: "ターンの終わりに治る確率（%）" },
  poison: { label: "毒", help: "自分が行動したあと、最大 HP の割合のダメージを受ける", turns: true, value: "ダメージ（最大 HP の %）" },
  seal: { label: "封印", help: "特技が使えない（「特技」を選べなくなる）", turns: true },
  paralysis: { label: "麻痺", help: "一切の行動ができない", turns: true },
  resist_down: { label: "耐性低下", help: "状態異常・属性・タイプへの耐性が下がる（重ねると足し算。4 段階まで）", turns: true, value: "下げる段階（1〜4）" },
  sleep: { label: "眠り", help: "一切の行動ができない。ダメージを受けると一定の確率で目が覚める（眠りをかける攻撃のダメージでは覚めない）", turns: true, chance: "ダメージで目が覚める確率（%）" },
  charm: { label: "魅了", help: "コマンドを選べず、自分か味方（場にいるもの）を「戦う」で攻撃する", turns: true },
  doom: {
    label: "死亡カウント",
    help: "自分の番が終わるたびにカウントが 1 減り、0 になると倒れる。カウント中は、死に至るダメージを受けても HP 1 で耐える",
    value: "カウント（1〜99）",
  },
  endure: {
    label: "生き残る",
    help: "死に至るダメージを受けても HP 1 で生き残る。発動するとこの状態は消え、下で選んだ効果が自分にかかる（1 回の戦闘で 1 回まで）",
    turns: true,
  },
  substitute: {
    label: "身代わり",
    help: "かかっている間、同じ側の仲間が受ける攻撃（攻撃の特技・「戦う」）をすべて代わりに受ける。全体攻撃なら当たる数だけ受ける。特技の「自分への効果」でかけて使う（「身代わりを無視する」攻撃は除く）",
    turns: true,
  },
  resist_up: {
    label: "耐性アップ",
    help: "状態異常・属性・タイプへの耐性が上がる（耐性低下の逆。重ねると足し算で 4 段階まで。耐性低下とは差し引き。「無効」より上にはならない）。特技の追加効果で味方にかけて使う",
    turns: true,
    value: "上げる段階（1〜4）",
  },
  type_seal: {
    label: "タイプ封印",
    help: "選んだタイプの特技が使えなくなる（ほかのタイプの特技と「戦う」は使える）。特技の対象を「敵味方全体」にすると、場の全員にかけられる",
    turns: true,
  },
  damage_taken: {
    label: "被ダメージ増減",
    help: "かかっている間、受ける攻撃のダメージが増える・減る（+30 で 1.3 倍、−30 で 0.7 倍）。違う状態異常どうし・パッシブ特技・装備の「被ダメージ減少」とは掛け算。特技の追加効果（相手・味方）や「自分への効果」、パッシブ特技・装備の「攻撃で状態異常」「攻撃されたら状態異常」でかけられる",
    turns: true,
    value: "被ダメージの増減（%。+ で増える、− で減る。−100〜1000）",
  },
  destiny_bond: {
    label: "道連れ",
    help: "かかっているあいだに相手の攻撃で倒されると、倒した相手も確率で倒れる（倒した相手の、この状態異常への耐性で判定。反射は霧散する）。特技の「自分への効果」や、味方にかける追加効果で使う（自分・味方にかけるときは耐性で防がない）。自動蘇生で起き上がったときは発動しない。ダメージチャレンジの的は倒れない",
    turns: true,
    chance: "道連れにする確率（%）",
  },
  instant_death: {
    label: "即死",
    help: "かかった時点で HP が 0 になって倒れる（付与率と耐性で判定する）。状態としては残らないので、生き返っても引き継がない。生き残る状態（食いしばり）・死亡カウントでも耐えられない。自動蘇生は効く。ダメージチャレンジの的は倒れない",
  },
  auto_revive: {
    label: "自動蘇生",
    help: "かかっているあいだに倒れると、その場で確率で生き返る（リレイズ。自爆・死亡カウントで倒れたときも）。生き返ると、この状態を含む状態異常・ステータスの上下は消える。確率に外れたときもこの状態は消える。特技の追加効果で味方にかけたり、「自分への効果」でかけたりして使う",
    turns: true,
    value: "生き返ったときの HP（最大 HP の %。1〜100）",
    chance: "生き返る確率（%）",
  },
  barrier: {
    label: "結界",
    help: "場全体にかかる効果。特技の追加効果に入れると、特技を使ったときに 1 回だけ張られる（対象の数・耐性に関係なし。付与率はかかる確率）。結界は場に 1 つだけで、別の結界を張ると前の結界は消えて上書きされる。ターンの終わりに数える",
    turns: true,
  },
};

/** 結界の種類 */
const BARRIER_KINDS: Record<BarrierKind, { label: string; help: string; value?: string; min?: number; max?: number }> = {
  type_seal: { label: "タイプ封印", help: "場の全員（敵も味方も）が、選んだタイプの特技を使えなくなる" },
  damage_cap: { label: "ダメージ上限", help: "1 回の攻撃のダメージの上限（ふだんは 999）を変える", value: "ダメージの上限（1〜999999）", min: 1, max: 999999 },
  crit: { label: "会心率アップ", help: "場の全員の会心率が上がる（− で下がる）", value: "会心率（%。−100〜100）", min: -100, max: 100 },
  accuracy: { label: "命中率アップ", help: "場の全員（敵も味方も）の特技・「戦う」の命中率が上がる（− で下がる）。回避率を引く前に足す。100% より上にはならない", value: "命中率（%。−100〜100）", min: -100, max: 100 },
  reverse_heal: { label: "回復とダメージの反転", help: "ダメージを受けると回復し、回復するとダメージを受ける（自爆と、ダメージチャレンジの的は反転しない）" },
  reverse_speed: { label: "行動順の反転", help: "素早さの遅い順に行動する（防御・入れ替え・アイテムはこれまでどおり先）" },
};

/** 種類を変えたときの初期値（空のところだけ埋める） */
function withDefaults(d: EditorStatusEffect, t: StatusEffectType): EditorStatusEffect {
  const spec = TYPES[t];
  return {
    ...d,
    effect_type: t,
    // 生き残る状態はバフ寄りなので、はじめは耐性なし
    has_resist: t === "barrier" ? false : (t === "endure" || t === "substitute" || t === "resist_up" || t === "auto_revive") && d.effect_type !== t ? false : d.has_resist,
    barrier_kind: t === "barrier" ? (d.barrier_kind ?? "type_seal") : d.barrier_kind,
    turns_min: spec.turns ? (d.turns_min ?? (t === "substitute" ? 1 : 2)) : d.turns_min,
    turns_max: spec.turns ? (d.turns_max ?? (t === "substitute" ? 1 : 4)) : d.turns_max,
    value: spec.value
      ? d.effect_type !== t && t === "damage_taken"
        ? 30
        : d.effect_type !== t && t === "auto_revive"
          ? 50
          : (d.value ?? (t === "poison" ? 10 : t === "doom" ? 3 : 1))
      : d.value,
    chance: spec.chance
      ? d.effect_type !== t && (t === "auto_revive" || t === "destiny_bond")
        ? 100
        : (d.chance ?? (t === "sleep" ? 50 : 30))
      : d.chance,
  };
}

/** 一覧に出す短い説明 */
function summary(e: EditorStatusEffect) {
  if (e.effect_type === "stat_down") return `${STAT_LABELS[e.stat]}−${e.stages}`;
  if (e.effect_type === "barrier") {
    const k = e.barrier_kind ? BARRIER_KINDS[e.barrier_kind] : null;
    return `結界・${k?.label ?? "?"}${k?.value ? ` ${e.value}` : ""} ${e.turns_min}〜${e.turns_max}T`;
  }
  const spec = TYPES[e.effect_type];
  const turns = spec.turns ? ` ${e.turns_min}〜${e.turns_max}T` : e.effect_type === "doom" ? ` ${e.value}` : "";
  const rate =
    e.effect_type === "damage_taken"
      ? ` ${Number(e.value) > 0 ? "+" : ""}${e.value}%`
      : e.effect_type === "resist_up" || e.effect_type === "resist_down"
        ? ` ${e.effect_type === "resist_up" ? "+" : "−"}${e.value}`
        : "";
  const by = e.effect_type === "damage_taken" && (e.element_id != null || e.skill_type_id != null) ? "（対象あり）" : "";
  return `${spec.label}${rate}${turns}${by}`;
}

/** 数の入力（空にできる） */
function NumField({ label, value, onChange, min, max }: { label: string; value: number | null; onChange: (v: number | null) => void; min?: number; max?: number }) {
  return (
    <label className="space-y-1">
      <span className="font-semibold">{label}</span>
      <NumberInput
        min={min}
        max={max}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className={input}
      />
    </label>
  );
}

/** 耐性の段階ごとの色（一覧で目立たせる） */
const LEVEL_COLORS: Record<string, string> = {
  weak: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  resist: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  adapt: "bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  immune: "bg-neutral-300 text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100",
  reflect: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const input = `w-full ${box}`;

export function StatusEffectEditor({
  effects,
  species,
  levels,
  skillTypes,
  elements = [],
}: {
  effects: EditorStatusEffect[];
  species: Species[];
  levels: Level[];
  skillTypes: { id: number; name: string }[];
  elements?: { id: number; name: string }[];
}) {
  const [draft, setDraft] = useState<EditorStatusEffect | null>(effects[0] ?? null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof EditorStatusEffect>(key: K, value: EditorStatusEffect[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  const levelName = (code: string) => levels.find((l) => l.code === code)?.name ?? code;

  const open = (e: EditorStatusEffect) => {
    setDraft(e);
    setMessage(null);
  };

  const save = () => {
    if (!draft) return;
    const payload: StatusEffectPayload = {
      name: draft.name,
      description: draft.description,
      effect_type: draft.effect_type,
      stat: draft.stat,
      stages: draft.stages,
      turns_min: TYPES[draft.effect_type].turns ? draft.turns_min : null,
      turns_max: TYPES[draft.effect_type].turns ? draft.turns_max : null,
      value: TYPES[draft.effect_type].value || (draft.effect_type === "barrier" && draft.barrier_kind && BARRIER_KINDS[draft.barrier_kind].value) ? draft.value : null,
      chance: TYPES[draft.effect_type].chance ? draft.chance : null,
      trigger_status_ids: draft.effect_type === "endure" ? (draft.trigger_status_ids ?? []) : [],
      trigger_buffs: draft.effect_type === "endure" ? (draft.trigger_buffs ?? []) : [],
      has_resist: draft.effect_type === "barrier" ? false : draft.has_resist,
      skill_type_id:
        draft.effect_type === "type_seal" || draft.effect_type === "damage_taken" || (draft.effect_type === "barrier" && draft.barrier_kind === "type_seal")
          ? (draft.skill_type_id ?? null)
          : null,
      element_id: draft.effect_type === "damage_taken" ? (draft.element_id ?? null) : null,
      barrier_kind: draft.effect_type === "barrier" ? (draft.barrier_kind ?? null) : null,
    };
    if ((draft.effect_type === "type_seal" || payload.barrier_kind === "type_seal") && !draft.skill_type_id) return setMessage({ text: "使えなくするタイプを選んでください", error: true });
    const resistances = !payload.has_resist ? [] : Object.entries(draft.resistances)
      .filter(([, level]) => level !== "normal")
      .map(([id, level]) => ({ species_id: Number(id), level }));
    startTransition(async () => {
      const res = await saveStatusEffectAction(draft.id, payload, resistances);
      if (res.error) return setMessage({ text: res.error, error: true });
      setDraft({ ...draft, id: res.id ?? draft.id });
      setMessage({ text: `「${draft.name}」を保存しました` });
    });
  };

  /** 今の内容（保存していない変更・種族ごとの耐性も含む）をコピーして、新しい状態異常として開く。保存するまで追加されない */
  const duplicate = () => {
    if (!draft) return;
    setDraft({ ...draft, id: null, name: `${draft.name}のコピー`, resistances: { ...draft.resistances }, usedBy: [] });
    setMessage({ text: `「${draft.name}」を複製しました。名前などを変えて「保存」すると、新しい状態異常として追加されます` });
  };

  const remove = () => {
    if (!draft?.id) return;
    const used = draft.usedBy.length ? `\n${draft.usedBy.join("・")} の追加効果からも外れます。` : "";
    if (!confirm(`「${draft.name}」を削除します。${used}\nよろしいですか？`)) return;
    startTransition(async () => {
      const res = await deleteStatusEffectAction(draft.id!);
      if (res.error) return setMessage({ text: res.error, error: true });
      setMessage({ text: `「${draft.name}」を削除しました` });
      setDraft(null);
    });
  };

  const specialCount = (e: EditorStatusEffect) => Object.values(e.resistances).filter((l) => l !== "normal").length;

  return (
    <div className="flex gap-4 p-4">
      {/* 一覧 */}
      <aside className="w-72 shrink-0 space-y-2">
        <button
          onClick={() => open({ ...NEW_EFFECT, resistances: {} })}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          ＋ 新しい状態異常
        </button>
        <ul className="space-y-1">
          {effects.map((e) => (
            <li key={e.id}>
              <button
                onClick={() => open(e)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  draft?.id === e.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-950 dark:hover:bg-white/10"
                }`}
              >
                <span className="flex-1 truncate font-semibold">{e.name}</span>
                <span className="text-xs opacity-70">
                  {summary(e)}
                  {!e.has_resist && "・耐性なし"}
                </span>
              </button>
            </li>
          ))}
          {effects.length === 0 && <li className="text-sm opacity-60">まだ状態異常がありません</li>}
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
        {!draft ? (
          <p className="text-sm opacity-70">左の一覧から状態異常を選ぶか、「新しい状態異常」を押してください。</p>
        ) : (
          <div className="max-w-3xl space-y-4 rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="text-lg font-bold">{draft.id ? `状態異常 #${draft.id}` : "新しい状態異常"}</h2>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="col-span-2 space-y-1">
                <span className="font-semibold">名前（他と重ならないように）</span>
                <input value={draft.name} onChange={(e) => set("name", e.target.value)} className={input} />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-semibold">説明</span>
                <textarea value={draft.description} onChange={(e) => set("description", e.target.value)} rows={2} className={input} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">種類</span>
                <select
                  value={draft.effect_type}
                  onChange={(e) => setDraft(withDefaults(draft, e.target.value as StatusEffectType))}
                  className={input}
                >
                  {(Object.keys(TYPES) as StatusEffectType[]).map((t) => (
                    <option key={t} value={t}>{TYPES[t].label}</option>
                  ))}
                </select>
              </label>
              <p className="self-end text-xs opacity-70">{TYPES[draft.effect_type].help}</p>
              {draft.effect_type === "stat_down" && (
                <>
                  <label className="space-y-1">
                    <span className="font-semibold">下げるステータス</span>
                    <select value={draft.stat} onChange={(e) => set("stat", e.target.value as StatusEffectPayload["stat"])} className={input}>
                      {DOWN_STATS.map((k) => (
                        <option key={k} value={k}>{STAT_LABELS[k]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">下げる段階（1 段階 = 20%、最大 4 段階まで重なる）</span>
                    <select value={draft.stages} onChange={(e) => set("stages", Number(e.target.value))} className={input}>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>{n} 段階（−{n * 20}%）</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {TYPES[draft.effect_type].turns && (
                <>
                  <NumField label="続くターン数（最小）" value={draft.turns_min} onChange={(v) => set("turns_min", v)} min={1} max={99} />
                  <NumField label="続くターン数（最大。この間でランダム）" value={draft.turns_max} onChange={(v) => set("turns_max", v)} min={1} max={99} />
                </>
              )}
              {TYPES[draft.effect_type].value && (
                <NumField
                  label={TYPES[draft.effect_type].value!}
                  value={draft.value}
                  onChange={(v) => set("value", v)}
                  min={draft.effect_type === "damage_taken" ? -100 : 1}
                  max={draft.effect_type === "resist_down" || draft.effect_type === "resist_up" ? 4 : draft.effect_type === "doom" ? 99 : draft.effect_type === "damage_taken" ? 1000 : 100}
                />
              )}
              {TYPES[draft.effect_type].chance && (
                <NumField label={TYPES[draft.effect_type].chance!} value={draft.chance} onChange={(v) => set("chance", v)} min={0} max={100} />
              )}
              {TYPES[draft.effect_type].turns && draft.effect_type !== "barrier" && (
                <p className="col-span-2 text-xs opacity-60">
                  もう一度かけられたら、残りターンの長い方になります{draft.effect_type === "resist_down" || draft.effect_type === "resist_up" ? "（段階は足し算）" : ""}。
                  {draft.effect_type === "resist_down" ||
                  draft.effect_type === "resist_up" ||
                  draft.effect_type === "endure" ||
                  draft.effect_type === "substitute" ||
                  draft.effect_type === "damage_taken" ||
                  draft.effect_type === "auto_revive"
                    ? `ターンの終わりに数えます。${draft.effect_type === "substitute" ? "1 ならかけたターンだけ続きます。" : ""}`
                    : "ターンは、かかったモンスター自身の番で数えます。"}
                </p>
              )}
              {draft.effect_type === "barrier" && (
                <>
                  <label className="space-y-1">
                    <span className="font-semibold">結界の種類</span>
                    <select
                      value={draft.barrier_kind ?? "type_seal"}
                      onChange={(e) => {
                        const k = e.target.value as BarrierKind;
                        setDraft({ ...draft, barrier_kind: k, value: k === "damage_cap" ? 9999 : k === "crit" ? 30 : k === "accuracy" ? 20 : null });
                      }}
                      className={input}
                    >
                      {(Object.keys(BARRIER_KINDS) as BarrierKind[]).map((k) => (
                        <option key={k} value={k}>{BARRIER_KINDS[k].label}</option>
                      ))}
                    </select>
                  </label>
                  {draft.barrier_kind && BARRIER_KINDS[draft.barrier_kind].value && (
                    <NumField
                      label={BARRIER_KINDS[draft.barrier_kind].value!}
                      value={draft.value}
                      onChange={(v) => set("value", v)}
                      min={BARRIER_KINDS[draft.barrier_kind].min}
                      max={BARRIER_KINDS[draft.barrier_kind].max}
                    />
                  )}
                  <p className="col-span-2 text-xs opacity-60">
                    {BARRIER_KINDS[draft.barrier_kind ?? "type_seal"].help}。1 つの特技に結界の効果をいくつか入れると、まとめて 1 つの結界になります（名前は特技の名前）。
                  </p>
                </>
              )}
              {(draft.effect_type === "type_seal" || (draft.effect_type === "barrier" && draft.barrier_kind === "type_seal")) && (
                <label className="space-y-1">
                  <span className="font-semibold">使えなくするタイプ</span>
                  <select value={draft.skill_type_id ?? ""} onChange={(e) => set("skill_type_id", e.target.value ? Number(e.target.value) : null)} className={input}>
                    <option value="">（選ぶ）</option>
                    {skillTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {draft.effect_type === "resist_up" && (
                <p className="col-span-2 text-xs opacity-60">味方を守るバフなので、「耐性あり」を外す（いつもかかる）のがおすすめです。</p>
              )}
              {draft.effect_type === "damage_taken" && (
                <>
                  <label className="space-y-1">
                    <span className="font-semibold">受ける攻撃の属性</span>
                    <select value={draft.element_id ?? ""} onChange={(e) => set("element_id", e.target.value ? Number(e.target.value) : null)} className={input}>
                      <option value="">すべての属性</option>
                      {elements.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">受ける攻撃の特技のタイプ</span>
                    <select value={draft.skill_type_id ?? ""} onChange={(e) => set("skill_type_id", e.target.value ? Number(e.target.value) : null)} className={input}>
                      <option value="">すべてのタイプ</option>
                      {skillTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="col-span-2 text-xs opacity-60">
                    属性・タイプを選ぶと、その攻撃を受けたときだけ増減します（両方選ぶと両方に当てはまるとき。「戦う」は属性・タイプなし）。
                  </p>
                </>
              )}
              {draft.effect_type === "damage_taken" && (
                <p className="col-span-2 text-xs opacity-60">
                  味方を守るバフ（− で減らす）として使うなら、「耐性あり」を外すと、耐性に関係なくいつもかかります。
                </p>
              )}
              {draft.effect_type === "doom" && (
                <p className="col-span-2 text-xs opacity-60">
                  もう一度かけられても、カウントは変わりません。カウントは、行動できなかった番（麻痺・眠り）も 1 回と数えます。特技の追加効果で相手にかけることもできます（「死の宣告」のように）。
                </p>
              )}
            </div>

            {draft.effect_type === "endure" && (
              <section className="space-y-3 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
                <h3 className="font-semibold">
                  発動したときに自分にかかる効果 <span className="text-xs font-normal opacity-60">（耐性・反射はなし）</span>
                </h3>
                <div>
                  <p className="mb-1 text-xs opacity-70">状態異常（死亡カウントなど。いくつでも）</p>
                  <div className="flex flex-wrap gap-2">
                    {effects
                      .filter((e) => e.id !== null && e.effect_type !== "endure")
                      .map((e) => {
                        const on = (draft.trigger_status_ids ?? []).includes(e.id!);
                        return (
                          <label key={e.id} className={`flex items-center gap-1 rounded px-2 py-1 ${on ? "bg-violet-100 dark:bg-violet-950" : "bg-black/5 dark:bg-white/10"}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                set(
                                  "trigger_status_ids",
                                  on ? (draft.trigger_status_ids ?? []).filter((x) => x !== e.id) : [...(draft.trigger_status_ids ?? []), e.id!],
                                )
                              }
                            />
                            {e.name}
                            <span className="text-xs opacity-60">{summary(e)}</span>
                          </label>
                        );
                      })}
                  </div>
                  {!effects.some((e) => e.effect_type === "doom") && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">死亡カウントの状態異常がまだありません。先に種類「死亡カウント」の状態異常を作ってください。</p>
                  )}
                </div>
                <BuffsEditor
                  value={draft.trigger_buffs ?? []}
                  onChange={(v) => set("trigger_buffs", v)}
                  ailments={effects.filter((e) => e.id !== null && e.effect_type !== "stat_down").map((e) => ({ id: e.id!, name: e.name }))}
                  selfOnly
                />
                <p className="text-xs opacity-60">パッシブ特技・装備の「死に至るダメージで生き残る」も、ここで選んだ効果を使います。</p>
              </section>
            )}

            {/* 耐性あり・なし */}
            {draft.effect_type !== "barrier" && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={draft.has_resist} onChange={(e) => set("has_resist", e.target.checked)} className="mt-1" />
              <span>
                <span className="font-semibold">耐性あり</span>
                <span className="block text-xs opacity-60">
                  外すと、ガッツのようなバフ寄りの状態として扱います。モンスター詳細・図鑑の耐性や、パッシブ特技・装備の耐性の選択肢に出なくなり、
                  戦闘でも耐性（耐性低下を含む）が効かず、いつも「普通」で判定します。
                </span>
              </span>
            </label>
            )}

            {/* 種族ごとの耐性 */}
            {draft.has_resist && draft.effect_type !== "barrier" && (
            <section className="space-y-2 text-sm">
              <h3 className="font-semibold">
                モンスターごとの耐性{" "}
                <span className="text-xs font-normal opacity-60">（設定していないモンスターは「普通」。反射は、付けてきた相手に跳ね返す）</span>
              </h3>
              {species.length === 0 ? (
                <p className="text-xs opacity-60">図鑑にモンスターがいません</p>
              ) : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
                  {species.map((s) => {
                    const level = draft.resistances[s.id] ?? "normal";
                    return (
                      <li key={s.id} className="flex items-center gap-2 rounded bg-black/5 px-2 py-1 dark:bg-white/10">
                        <span className="min-w-0 flex-1 truncate">
                          {s.name}
                          {s.rank && <span className="ml-1 text-xs opacity-60">{s.rank}</span>}
                        </span>
                        <select
                          value={level}
                          onChange={(e) => set("resistances", { ...draft.resistances, [s.id]: e.target.value })}
                          className={`${box} shrink-0 text-xs ${LEVEL_COLORS[level] ?? ""}`}
                        >
                          {levels.map((l) => (
                            <option key={l.code} value={l.code}>{l.name}</option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-xs opacity-60">
                普通以外: {specialCount(draft) ? Object.entries(draft.resistances).filter(([, l]) => l !== "normal").map(([id, l]) => `${species.find((s) => s.id === Number(id))?.name ?? id}=${levelName(l)}`).join("、") : "なし"}
              </p>
            </section>
            )}

            {draft.id && (
              <p className="text-xs opacity-70">この状態異常を付ける特技: {draft.usedBy.length ? draft.usedBy.join("・") : "なし"}</p>
            )}

            <div className="flex items-center gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button
                onClick={save}
                disabled={pending}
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
