"use client";

import { NumberInput } from "@/components/NumberInput";
import { useState, useTransition } from "react";
import { baseDamage } from "@/lib/game/battle";
import { SKILL_STAT_LABELS, STAT_LABELS } from "@/lib/game/names";
import { StatCurveEditor } from "./StatCurveEditor";
import { StatusBonusEditor } from "./StatusBonusEditor";
import { SKILL_CATEGORY_LABELS, SKILL_TARGET_LABELS } from "@/lib/game/skill-labels";
import { deleteSkillAction, saveSkillAction, type SkillEffectPayload, type SkillPayload } from "./actions";
import { PassiveEffectsEditor, type PassivePayload } from "./PassiveEffectsEditor";
import { BuffsEditor, type BuffPayload } from "./BuffsEditor";
import { GambleSimulator } from "./GambleSimulator";
import { defaultFaces, EMPTY_GAMBLE, GambleEditor, type GamblePayload, type SlotSymbolRow } from "./GambleEditor";

export type EditorSkill = SkillPayload & {
  id: number | null;
  effects: SkillEffectPayload[];
  passives: PassivePayload[];
  buffs: BuffPayload[];
  gamble: GamblePayload;
  usedBy: string[];
};

type Named = { id: number; name: string };
type StatusEffect = Named & { effect_type: string; stat: string | null; stages: number };

const NEW_SKILL: EditorSkill = {
  id: null,
  name: "",
  description: "",
  category: "attack",
  attack_stat: "atk",
  defense_stat: "def",
  power: 100,
  mp_cost: 0,
  target: "enemy",
  accuracy: 100,
  element_id: null,
  slot_cost: 1,
  hits_min: 1,
  hits_max: 1,
  hits_chance: 0,
  hits_only: false,
  crit_rate: null,
  skill_type_id: null,
  self_faint: false,
  self_hp_percent: null,
  self_condition: "always",
  drain_percent: null,
  stat_curve: [],
  status_bonus: [],
  stat_ref_percent: null,
  ignore_substitute: false,
  speed_mod: null,
  revive_chance: null,
  revive_hp_percent: 50,
  gamble_kind: null,
  slot_reels: 3,
  slot_speed: 6,
  slot_power_rate: 150,
  slot_chance_rate: 150,
  gamble: EMPTY_GAMBLE,
  effects: [],
  passives: [],
  buffs: [],
  usedBy: [],
};

const CATEGORY_COLORS: Record<SkillPayload["category"], string> = {
  attack: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  heal: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  support: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  passive: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
};

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const input = `w-full ${box}`;

export function SkillEditor({
  skills,
  elements,
  statusEffects,
  levels,
  skillTypes,
  slotSymbols,
}: {
  skills: EditorSkill[];
  elements: Named[];
  statusEffects: StatusEffect[];
  levels: { code: string; name: string }[];
  skillTypes: Named[];
  slotSymbols: SlotSymbolRow[];
}) {
  const [draft, setDraft] = useState<EditorSkill | null>(skills[0] ?? null);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const elementName = (id: number | null) => elements.find((e) => e.id === id)?.name ?? "無属性";
  const set = <K extends keyof EditorSkill>(key: K, value: EditorSkill[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  const num = (v: string, fallback = 0) => (v === "" || Number.isNaN(Number(v)) ? fallback : Number(v));

  const open = (s: EditorSkill) => {
    setDraft(s);
    setMessage(null);
  };

  const save = () => {
    if (!draft) return;
    const { id, effects, passives, buffs, gamble, ...rest } = draft;
    const payload: SkillPayload = {
      name: rest.name,
      description: rest.description,
      category: rest.category,
      attack_stat: rest.attack_stat,
      defense_stat: rest.defense_stat,
      power: rest.power,
      mp_cost: rest.mp_cost,
      target: rest.target,
      accuracy: rest.accuracy,
      element_id: rest.element_id,
      slot_cost: rest.slot_cost,
      hits_min: rest.hits_min,
      hits_max: rest.hits_max,
      hits_chance: rest.hits_chance,
      hits_only: rest.hits_only,
      crit_rate: rest.crit_rate,
      skill_type_id: rest.skill_type_id,
      self_faint: rest.self_faint,
      self_hp_percent: rest.self_hp_percent,
      self_condition: rest.self_condition,
      drain_percent: rest.category === "attack" ? rest.drain_percent : null,
      stat_curve: rest.category === "attack" || rest.category === "heal" ? rest.stat_curve.filter((c) => c.to > c.from) : [],
      status_bonus: rest.category === "attack" ? rest.status_bonus : [],
      stat_ref_percent: rest.attack_stat === "hp" || rest.attack_stat === "mp" ? rest.stat_ref_percent : null,
      ignore_substitute: (rest.category === "attack" || rest.category === "support") && rest.ignore_substitute,
      speed_mod: rest.category === "passive" ? null : rest.speed_mod,
      revive_chance: rest.category === "heal" && (rest.target === "ally" || rest.target === "all_allies") ? rest.revive_chance : null,
      revive_hp_percent: rest.revive_hp_percent,
      gamble_kind: rest.category === "passive" ? null : rest.gamble_kind,
      slot_reels: rest.slot_reels,
      slot_speed: rest.slot_speed,
      slot_power_rate: rest.slot_power_rate,
      slot_chance_rate: rest.slot_chance_rate,
    };
    const isGambleSave = rest.category !== "passive" && rest.gamble_kind !== null;
    if ((rest.category === "attack" || rest.category === "heal") && rest.stat_curve.some((c) => !(c.to > c.from))) {
      return setMessage({ text: "ダメージの区間は「〜まで」を「から」より大きくしてください", error: true });
    }
    startTransition(async () => {
      const res = await saveSkillAction(id, payload, rest.category === "passive" || isGambleSave ? [] : effects, passives, isGambleSave ? [] : buffs, gamble);
      if (res.error) return setMessage({ text: res.error, error: true });
      setDraft({ ...draft, id: res.id ?? id });
      setMessage({ text: `「${draft.name}」を保存しました` });
    });
  };

  /** 今の内容（保存していない変更も含む）をコピーして、新しい特技として開く。保存するまで追加されない */
  const duplicate = () => {
    if (!draft) return;
    setDraft({
      ...draft,
      id: null,
      name: `${draft.name}のコピー`,
      effects: draft.effects.map((e) => ({ ...e })),
      passives: draft.passives.map((p) => ({ ...p })),
      buffs: draft.buffs.map((b) => ({ ...b, stats: b.stats ? [...b.stats] : null })),
      gamble: { faces: draft.gamble.faces.map((f) => ({ ...f })), symbols: draft.gamble.symbols.map((s) => ({ ...s })), miss: draft.gamble.miss.map((m) => ({ ...m })) },
      stat_curve: draft.stat_curve.map((c) => ({ ...c })),
      status_bonus: draft.status_bonus.map((b) => ({ ...b })),
      usedBy: [],
    });
    setMessage({ text: `「${draft.name}」を複製しました。名前などを変えて「保存」すると、新しい特技として追加されます` });
  };

  const remove = () => {
    if (!draft?.id) return;
    const used = draft.usedBy.length ? `\n${draft.usedBy.join("・")} の初期の特技からも外れます。` : "";
    if (!confirm(`「${draft.name}」を削除します。覚えているモンスターからも消えます。${used}\nよろしいですか？`)) return;
    startTransition(async () => {
      const res = await deleteSkillAction(draft.id!);
      if (res.error) return setMessage({ text: res.error, error: true });
      setMessage({ text: `「${draft.name}」を削除しました` });
      setDraft(null);
    });
  };

  const shown = skills.filter((s) => !filter || s.name.includes(filter));
  const isAttack = draft?.category === "attack";
  const usesCurve = (draft?.category === "attack" || draft?.category === "heal") && (draft?.stat_curve.length ?? 0) > 0;
  const isPassive = draft?.category === "passive";
  const isGamble = !isPassive && !!draft?.gamble_kind;
  /** ダイス・スロットから出せる特技 */
  const gambleTargets = skills.filter((k) => k.id !== null && k.category !== "passive" && !k.gamble_kind && k.id !== draft?.id).map((k) => ({ id: k.id!, name: k.name }));

  return (
    <div className="flex items-start gap-4 p-4">
      {/* 一覧（画面に固定して、一覧だけでスクロールする） */}
      <aside className="sticky top-2 flex max-h-[calc(100dvh-1rem)] w-72 shrink-0 flex-col gap-2">
        <button
          onClick={() => open({ ...NEW_SKILL })}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          ＋ 新しい特技
        </button>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="名前でしぼりこむ" className={input} />
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => open(s)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  draft?.id === s.id ? "bg-emerald-600 text-white" : "bg-white hover:bg-black/5 dark:bg-neutral-950 dark:hover:bg-white/10"
                }`}
              >
                <span className={`rounded px-1.5 text-xs ${CATEGORY_COLORS[s.category]}`}>{SKILL_CATEGORY_LABELS[s.category]}</span>
                <span className="flex-1 truncate font-semibold">{s.name}</span>
                {s.category !== "passive" && <span className="text-xs opacity-70">MP{s.mp_cost}</span>}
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
        {!draft ? (
          <p className="text-sm opacity-70">左の一覧から特技を選ぶか、「新しい特技」を押してください。</p>
        ) : (
          <div className="max-w-3xl space-y-4 rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="text-lg font-bold">{draft.id ? `特技 #${draft.id}` : "新しい特技"}</h2>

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
                <select value={draft.category} onChange={(e) => set("category", e.target.value as SkillPayload["category"])} className={input}>
                  {Object.entries(SKILL_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              {!isPassive && (
                <label className="space-y-1">
                  <span className="font-semibold">ギャンブル</span>
                  <select
                    value={draft.gamble_kind ?? ""}
                    onChange={(e) => {
                      const k = (e.target.value || null) as EditorSkill["gamble_kind"];
                      setDraft((d) =>
                        d
                          ? {
                              ...d,
                              gamble_kind: k,
                              // 初めてダイスにしたら 6 面、スロットにしたら絵柄の一覧をすべてリールに入れておく
                              gamble:
                                k === "dice" && d.gamble.faces.length === 0
                                  ? { ...d.gamble, faces: defaultFaces(6) }
                                  : k === "slot" && d.gamble.symbols.length === 0
                                    ? { ...d.gamble, symbols: slotSymbols.map((x) => ({ symbol_id: x.id, count: 1, skill_id: null })) }
                                    : d.gamble,
                            }
                          : d,
                      );
                    }}
                    className={input}
                  >
                    <option value="">なし（ふつうの特技）</option>
                    <option value="dice">🎲 ダイス（出目で特技が変わる）</option>
                    <option value="slot">🎰 スロット（揃った絵柄で特技が変わる）</option>
                  </select>
                </label>
              )}
              {!isPassive && (
                <>
              {!isGamble && <>
              <label className="space-y-1">
                <span className="font-semibold">対象</span>
                <select value={draft.target} onChange={(e) => set("target", e.target.value as SkillPayload["target"])} className={input}>
                  {Object.entries(SKILL_TARGET_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold">{draft.category === "heal" ? "回復量の元にするステータス" : "使う側のステータス"}</span>
                <select value={draft.attack_stat} onChange={(e) => set("attack_stat", e.target.value)} className={input}>
                  {Object.entries(SKILL_STAT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              {(draft.attack_stat === "hp" || draft.attack_stat === "mp") && (
                <div className="col-span-2 space-y-1">
                  <span className="font-semibold">{SKILL_STAT_LABELS[draft.attack_stat]}の参照のしかた</span>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-1">
                      <input type="radio" checked={draft.stat_ref_percent == null} onChange={() => set("stat_ref_percent", null)} />
                      今の値（減ると弱くなる）
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" checked={draft.stat_ref_percent != null} onChange={() => set("stat_ref_percent", draft.stat_ref_percent ?? 75)} />
                      最大値の
                    </label>
                    <NumberInput
                      min={1}
                      max={1000}
                      value={draft.stat_ref_percent ?? ""}
                      disabled={draft.stat_ref_percent == null}
                      onChange={(e) => set("stat_ref_percent", e.target.value === "" ? 75 : Math.max(1, Math.min(1000, Number(e.target.value))))}
                      className={`${box} w-24`}
                    />
                    <span>%（減っても変わらない）</span>
                  </div>
                </div>
              )}
              <label className={`space-y-1 ${isAttack && !usesCurve ? "" : "opacity-40"}`}>
                <span className="font-semibold">受ける側のステータス（攻撃のみ{usesCurve ? "。区間があるので使わない" : ""}）</span>
                <select value={draft.defense_stat} onChange={(e) => set("defense_stat", e.target.value)} className={input} disabled={!isAttack || usesCurve}>
                  {Object.entries(SKILL_STAT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>

              <label className={`space-y-1 ${usesCurve ? "opacity-40" : ""}`}>
                <span className="font-semibold">威力（100 = 通常攻撃と同じ{usesCurve ? "。区間があるので使わない" : ""}）</span>
                <NumberInput min={0} value={draft.power} onChange={(e) => set("power", num(e.target.value))} className={input} />
                {!usesCurve && <PowerHint power={draft.power} category={draft.category} multiHit={draft.hits_max > 1} />}
              </label>
              {(isAttack || draft.category === "heal") && (
                <StatCurveEditor
                  curve={draft.stat_curve}
                  statLabel={SKILL_STAT_LABELS[draft.attack_stat as keyof typeof SKILL_STAT_LABELS] ?? draft.attack_stat}
                  heal={draft.category === "heal"}
                  onChange={(c) => set("stat_curve", c)}
                />
              )}
              {draft.category === "heal" && (draft.target === "ally" || draft.target === "all_allies") && (
                <div className="space-y-1 rounded border border-black/10 p-2 sm:col-span-2 dark:border-white/15">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={draft.revive_chance !== null}
                      onChange={(e) => set("revive_chance", e.target.checked ? 100 : null)}
                    />
                    蘇生（倒れた味方を生き返らせる）
                  </label>
                  {draft.revive_chance !== null && (
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <label className="flex items-center gap-1">
                        <span className="whitespace-nowrap">生き返る確率</span>
                        <NumberInput
                          min={1}
                          max={100}
                          value={draft.revive_chance}
                          onChange={(e) => set("revive_chance", Math.min(100, Math.max(1, num(e.target.value, 1))))}
                          className={`${input} w-20`}
                        />
                        %
                      </label>
                      <label className="flex items-center gap-1">
                        <span className="whitespace-nowrap">生き返ったときの HP: 最大 HP の</span>
                        <NumberInput
                          min={1}
                          max={100}
                          value={draft.revive_hp_percent}
                          onChange={(e) => set("revive_hp_percent", Math.min(100, Math.max(1, num(e.target.value, 50))))}
                          className={`${input} w-20`}
                        />
                        %
                      </label>
                    </div>
                  )}
                  <p className="text-xs opacity-60">
                    オンにすると、対象は倒れた味方だけになります（{draft.target === "all_allies" ? "倒れた味方の全員" : "倒れた味方 1 体"}）。回復量・威力は使いません。
                    状態異常やステータスの上下は消えた状態で起き上がります。場から外れていた仲間はスタンバイに戻ります。
                  </p>
                </div>
              )}
              {isAttack && (
                <StatusBonusEditor
                  bonus={draft.status_bonus}
                  statuses={statusEffects.filter((e) => e.effect_type !== "stat_down")}
                  onChange={(b) => set("status_bonus", b)}
                />
              )}
              <label className="space-y-1">
                <span className="font-semibold">命中率（%）</span>
                <NumberInput min={0} max={100} value={draft.accuracy} onChange={(e) => set("accuracy", num(e.target.value, 100))} className={input} />
              </label>
              <label className={`space-y-1 ${isAttack ? "" : "opacity-40"}`}>
                <span className="font-semibold">会心率（%。空なら標準の 5%。攻撃のみ）</span>
                <NumberInput
                  min={0}
                  max={100}
                  disabled={!isAttack}
                  value={draft.crit_rate ?? ""}
                  placeholder="5"
                  onChange={(e) => set("crit_rate", e.target.value === "" ? null : Math.min(100, Math.max(0, num(e.target.value))))}
                  className={input}
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">素早さの補正（%。行動の順番）</span>
                <NumberInput
                  min={-100}
                  max={100000}
                  value={draft.speed_mod ?? ""}
                  placeholder="0"
                  onChange={(e) =>
                    set("speed_mod", e.target.value === "" || Number(e.target.value) === 0 ? null : Math.min(100000, Math.max(-100, Math.trunc(num(e.target.value)))))
                  }
                  className={input}
                />
                <span className="block text-xs opacity-60">
                  この特技を使うターンだけ、素早さにかけて順番を決める（+50 で 1.5 倍、−50 で半分、+100000 まで）。0 ならパッシブ特技・装備の補正が乗り、0 以外ならパッシブの補正は無視
                </span>
              </label>
              <label className={`flex items-start gap-2 ${isAttack || draft.category === "support" ? "" : "opacity-40"}`}>
                <input
                  type="checkbox"
                  className="mt-1"
                  disabled={!isAttack && draft.category !== "support"}
                  checked={draft.ignore_substitute}
                  onChange={(e) => set("ignore_substitute", e.target.checked)}
                />
                <span>
                  <span className="font-semibold">身代わりを無視する</span>
                  <span className="block text-xs opacity-60">攻撃・補助のみ。相手に「身代わり」の状態の仲間がいても、狙った相手に当たる（補助なら状態異常などが狙った相手にかかる）</span>
                </span>
              </label>
              <div className="col-span-2 space-y-1">
                <span className="font-semibold">ヒット数</span>
                <div className="flex flex-wrap items-center gap-2">
                  <NumberInput
                    min={1}
                    max={10}
                    value={draft.hits_min}
                    onChange={(e) => {
                      const min = Math.min(10, Math.max(1, Math.trunc(num(e.target.value, 1))));
                      setDraft((d) => (d ? { ...d, hits_min: min, hits_max: Math.max(min, d.hits_max) } : d));
                    }}
                    className={`${box} w-16`}
                  />
                  <span>〜</span>
                  <NumberInput
                    min={1}
                    max={10}
                    value={draft.hits_max}
                    onChange={(e) => {
                      const max = Math.min(10, Math.max(1, Math.trunc(num(e.target.value, 1))));
                      setDraft((d) => (d ? { ...d, hits_max: max, hits_min: Math.min(max, d.hits_min) } : d));
                    }}
                    className={`${box} w-16`}
                  />
                  <span>回。追加の確率</span>
                  <NumberInput
                    min={0}
                    max={100}
                    value={draft.hits_chance}
                    disabled={draft.hits_min === draft.hits_max}
                    onChange={(e) => set("hits_chance", Math.min(100, Math.max(0, num(e.target.value))))}
                    className={`${box} w-20 disabled:opacity-40`}
                  />
                  <span>%</span>
                </div>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={draft.hits_only} onChange={(e) => set("hits_only", e.target.checked)} />
                  この特技のヒット数だけを使う（パッシブ特技の複数回ヒットを掛けない）
                </label>
                <p className="text-xs opacity-60">
                  最小回数のあと、確率で 1 回ずつ追加（失敗したらそこで終わり。最大回数まで）。同じ相手に、命中・ダメージ・回復・追加効果をヒットごとに判定し、倒れたら止まる。
                  パッシブ特技の複数回ヒットとは掛け算（特技 2 回 × パッシブ 2 回 = 4 回）。上のチェックを入れると、パッシブは無視して特技の回数だけになる
                </p>
              </div>
              </>}
              <label className="space-y-1">
                <span className="font-semibold">消費MP</span>
                <NumberInput min={0} value={draft.mp_cost} onChange={(e) => set("mp_cost", num(e.target.value))} className={input} />
              </label>
                </>
              )}
              <label className="space-y-1">
                <span className="font-semibold">使用枠（覚えるのに使う特技の枠の数）</span>
                <NumberInput min={1} value={draft.slot_cost} onChange={(e) => set("slot_cost", Math.max(1, num(e.target.value, 1)))} className={input} />
              </label>
              {!isPassive && !isGamble && (
              <label className="space-y-1">
                <span className="font-semibold">タイプ</span>
                <select
                  value={draft.skill_type_id ?? ""}
                  onChange={(e) => set("skill_type_id", e.target.value === "" ? null : Number(e.target.value))}
                  className={input}
                >
                  <option value="">タイプなし</option>
                  {skillTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
              )}
              {!isPassive && !isGamble && (
              <label className="space-y-1">
                <span className="font-semibold">属性</span>
                <select
                  value={draft.element_id ?? ""}
                  onChange={(e) => set("element_id", e.target.value === "" ? null : Number(e.target.value))}
                  className={input}
                >
                  <option value="">無属性</option>
                  {elements.map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
              </label>
              )}
            </div>

            {isPassive && (
              <PassiveEffectsEditor
                value={draft.passives}
                onChange={(v) => set("passives", v)}
                skills={skills.filter((k) => k.id !== null && k.category !== "passive").map((k) => ({ id: k.id!, name: k.name }))}
                elements={elements}
                statusEffects={statusEffects}
                levels={levels}
                skillTypes={skillTypes}
                slotSymbols={slotSymbols}
                gambleSkills={skills.filter((k) => k.id !== null && k.gamble_kind).map((k) => ({ id: k.id!, name: k.name, kind: k.gamble_kind! }))}
              />
            )}

            {isGamble && (
              <GambleEditor
                kind={draft.gamble_kind!}
                gamble={draft.gamble}
                onChange={(g) => set("gamble", g)}
                reels={draft.slot_reels}
                speed={draft.slot_speed}
                powerRate={draft.slot_power_rate}
                chanceRate={draft.slot_chance_rate}
                onSlot={(k, v) => set(k, v)}
                skills={gambleTargets}
                symbols={slotSymbols}
              />
            )}
            {isGamble && <GambleSimulator key={draft.id ?? "new"} draft={draft} skills={skills} symbols={slotSymbols} statusEffects={statusEffects} />}

            {!isPassive && !isGamble && <BuffsEditor value={draft.buffs} onChange={(v) => set("buffs", v)} ailments={statusEffects.filter((s) => s.effect_type !== "stat_down")} />}

            {/* 追加効果 */}
            <section className={`space-y-2 text-sm ${isPassive || isGamble ? "hidden" : ""}`}>
              <h3 className="font-semibold">
                追加効果{" "}
                <span className="text-xs font-normal opacity-60">（「相手に」は当たったとき確率で状態異常にする。「自分に」は使ったあと確率で自分にかかる。耐性・反射はなし）</span>
              </h3>
              {draft.effects.length === 0 && <p className="text-xs opacity-60">なし</p>}
              {draft.effects.map((ef, i) => (
                <div key={i} className="flex items-center gap-2">
                  <select
                    value={ef.to_self ? "self" : "target"}
                    onChange={(e) => set("effects", draft.effects.map((x, j) => (j === i ? { ...x, to_self: e.target.value === "self" } : x)))}
                    className={`${box} shrink-0`}
                  >
                    <option value="target">相手に</option>
                    <option value="self">自分に</option>
                  </select>
                  <select
                    value={ef.status_effect_id}
                    onChange={(e) =>
                      set("effects", draft.effects.map((x, j) => (j === i ? { ...x, status_effect_id: Number(e.target.value) } : x)))
                    }
                    className={`${box} min-w-0 flex-1`}
                  >
                    {statusEffects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.stat ? `（${STAT_LABELS[s.stat as keyof typeof STAT_LABELS] ?? s.stat} ${s.stages}段階ダウン）` : ""}
                      </option>
                    ))}
                  </select>
                  <NumberInput
                    min={0}
                    max={100}
                    value={ef.chance}
                    onChange={(e) => set("effects", draft.effects.map((x, j) => (j === i ? { ...x, chance: num(e.target.value) } : x)))}
                    className={`${box} w-20 shrink-0`}
                  />
                  <span>%</span>
                  <button onClick={() => set("effects", draft.effects.filter((_, j) => j !== i))} className="shrink-0 text-xs text-red-600 underline">
                    外す
                  </button>
                </div>
              ))}
              {statusEffects.length > 0 ? (
                <button
                  onClick={() => set("effects", [...draft.effects, { status_effect_id: statusEffects[0].id, chance: 100 }])}
                  className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
                >
                  ＋ 追加効果
                </button>
              ) : (
                <p className="text-xs opacity-60">状態異常（Status_Effects）がまだありません。</p>
              )}
            </section>

            {/* 自分への効果（自爆・反動など） */}
            <section className={`space-y-2 text-sm ${isPassive || isGamble ? "hidden" : ""}`}>
              <h3 className="font-semibold">
                使ったあと自分に{" "}
                <span className="text-xs font-normal opacity-60">（相手への効果がすべて終わったあとに 1 回。状態異常・ステータスアップは上の「自分に」で設定）</span>
              </h3>
              <div className="flex flex-wrap items-center gap-4">
                {draft.category === "attack" && (
                  <label className="flex items-center gap-1">
                    吸収
                    <NumberInput
                      min={0}
                      max={1000}
                      value={draft.drain_percent ?? ""}
                      onChange={(e) =>
                        set("drain_percent", e.target.value === "" || Number(e.target.value) <= 0 ? null : Math.min(1000, num(e.target.value)))
                      }
                      placeholder="0"
                      className={`${box} w-20`}
                    />
                    <span className="text-xs opacity-70">% （相手に与えたダメージのこの割合だけ HP を回復）</span>
                  </label>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">発動条件</span>
                <select value={draft.self_condition} onChange={(e) => set("self_condition", e.target.value as SkillPayload["self_condition"])} className={box}>
                  <option value="always">いつも</option>
                  <option value="hit">当たったとき（1 体にでも）</option>
                  <option value="miss">外れたとき（1 体にも当たらなかった）</option>
                </select>
                <span className="text-xs opacity-60">HP の増減・自爆・「自分に」の追加効果とステータスアップ・デバフ解除が、この条件で起こる（吸収は条件に関係なく、ダメージを与えたぶん）</span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-1">
                  HP
                  <NumberInput
                    min={-100}
                    max={100}
                    value={draft.self_hp_percent ?? ""}
                    onChange={(e) => set("self_hp_percent", e.target.value === "" || Number(e.target.value) === 0 ? null : Math.min(100, Math.max(-100, Math.trunc(num(e.target.value)))))}
                    placeholder="0"
                    className={`${box} w-20`}
                  />
                  <span className="text-xs opacity-70">% （最大 HP に対して。マイナスで減る＝反動、プラスで回復）</span>
                </label>
                <label className="flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                  <input type="checkbox" checked={draft.self_faint} onChange={(e) => set("self_faint", e.target.checked)} />
                  自爆（使ったあと自分は倒れる）
                </label>
              </div>
            </section>

            {draft.id && (
              <p className="text-xs opacity-70">
                最初から覚えているモンスター: {draft.usedBy.length ? draft.usedBy.join("・") : "なし"}
              </p>
            )}

            <div className="flex items-center gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              <button
                onClick={save}
                disabled={pending}
                className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {pending ? "保存中…" : "保存"}
              </button>
              <span className="text-xs opacity-60">
                {isPassive
                  ? `パッシブの効果 ${draft.passives.length} 個`
                  : isGamble
                  ? draft.gamble_kind === "dice" ? `ダイス ${draft.gamble.faces.length} 面` : `スロット リール ${draft.slot_reels} 本・絵柄 ${draft.gamble.symbols.length} 種類`
                  : `${elementName(draft.element_id)} / ${SKILL_TARGET_LABELS[draft.target]} / 威力 ${draft.power}`}
              </span>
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

/** 倍率の表示（0.33 → 「0.33」、2.666 → 「2.67」） */
const times = (v: number) => `×${(Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, "")}`;

/**
 * 威力の欄の下に出す目安: 通常攻撃（威力 100）の何倍のダメージ / 回復量になるか。
 * ダメージは 攻撃×攻撃÷(攻撃+防御) なので、相手の防御が高いほど威力の差が大きく出る（戦闘と同じ baseDamage で計算）
 */
function PowerHint({ power, category, multiHit }: { power: number; category: SkillPayload["category"]; multiHit: boolean }) {
  if (category === "heal") return <span className="block text-xs opacity-70">回復量: 使う側のステータスの {times(power / 100)}（威力に比例）</span>;
  if (category !== "attack") return null;
  const atk = 100;
  const rate = (def: number) => baseDamage(atk, def, power) / baseDamage(atk, def, 100);
  return (
    <span className="block text-xs opacity-70">
      通常攻撃と比べたダメージ{multiHit ? "（1 ヒットあたり）" : ""}: 防御の低い相手 {times(rate(0))} / 防御が攻撃の半分 {times(rate(50))} /{" "}
      <b>同じくらいの相手 {times(rate(100))}</b> / 防御が攻撃の 2 倍 {times(rate(200))}
    </span>
  );
}
