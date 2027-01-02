"use client";

import { NumberInput } from "@/components/NumberInput";
import { describePassive, PASSIVE_TYPE_LABELS, type PassiveRow } from "@/lib/game/passives";

type Named = { id: number; name: string };
/** 状態異常（effect_type があれば、「生き残る」の選択肢を絞る） */
type StatusNamed = Named & { effect_type?: string; has_resist?: boolean };
/** 耐性のある状態異常（耐性なしのものは、耐性の効果で選べない） */
const resistable = (list: StatusNamed[]) => list.filter((s) => s.has_resist !== false);
export type PassivePayload = Omit<PassiveRow, "skill_id">;

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

const EMPTY: PassivePayload = {
  effect_type: "stat",
  stat: "atk",
  mode: "percent",
  value: 10,
  element_id: null,
  status_effect_id: null,
  level: null,
  target_skill_id: null,
  target_element_id: null,
  target_category: null,
  min_count: null,
  max_count: null,
  skill_type_id: null,
  chance: null,
  dice_face: null,
  slot_symbol_id: null,
};
/** ダイス・スロットのパッシブ（特技エディタだけ。装備・アイテムには出さない） */
const GAMBLE_TYPES = ["dice_weight", "slot_symbol", "slot_speed"];

/** 種類を変えたときの初期値 */
function reset(type: string, elements: Named[], statusEffects: StatusNamed[], skillTypes: Named[]): PassivePayload {
  switch (type) {
    case "stat":
      return { ...EMPTY };
    case "element_resist":
      return { ...EMPTY, effect_type: type, stat: null, value: null, element_id: elements[0]?.id ?? null, level: "resist" };
    case "status_resist":
      return { ...EMPTY, effect_type: type, stat: null, value: null, status_effect_id: resistable(statusEffects)[0]?.id ?? null, level: "immune" };
    case "type_resist":
      return { ...EMPTY, effect_type: type, stat: null, value: null, skill_type_id: skillTypes[0]?.id ?? null, level: "resist" };
    case "status_resist_step":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, status_effect_id: resistable(statusEffects)[0]?.id ?? null };
    case "element_resist_step":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, element_id: elements[0]?.id ?? null };
    case "type_resist_step":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, skill_type_id: skillTypes[0]?.id ?? null };
    case "status_break":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, status_effect_id: resistable(statusEffects)[0]?.id ?? null };
    case "element_break":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, element_id: elements[0]?.id ?? null };
    case "type_break":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, skill_type_id: skillTypes[0]?.id ?? null };
    case "skill_mp":
      return { ...EMPTY, effect_type: type, stat: null, mode: "percent", value: 25 };
    case "evasion":
    case "damage_taken":
    case "crit_rate":
    case "accuracy":
      return { ...EMPTY, effect_type: type, stat: null, value: 10 };
    case "action_speed":
      return { ...EMPTY, effect_type: type, stat: null, value: 20 };
    case "multi_action":
      return { ...EMPTY, effect_type: type, stat: null, value: 50, min_count: 1, max_count: 2 };
    case "multi_hit":
      return { ...EMPTY, effect_type: type, stat: null, value: 50, min_count: 2, max_count: 3, target_category: "attack" };
    case "skill_chance":
      return { ...EMPTY, effect_type: type, stat: null, value: 20 };
    case "counter":
      return { ...EMPTY, effect_type: type, stat: null, mode: "fixed", value: 100, min_count: 50, max_count: 150, skill_type_id: null, chance: 100 };
    case "attack_status":
    case "counter_status":
      return { ...EMPTY, effect_type: type, stat: null, value: 30, status_effect_id: statusEffects[0]?.id ?? null, skill_type_id: skillTypes[0]?.id ?? null };
    case "status_damage":
      return { ...EMPTY, effect_type: type, stat: null, value: 50, status_effect_id: statusEffects.find((s) => s.effect_type !== "stat_down")?.id ?? null };
    case "dice_weight":
      return { ...EMPTY, effect_type: type, stat: null, value: 100, dice_face: 6 };
    case "slot_symbol":
      return { ...EMPTY, effect_type: type, stat: null, value: 1, slot_symbol_id: null };
    case "slot_speed":
      return { ...EMPTY, effect_type: type, stat: null, value: -30 };
    case "endure":
      return { ...EMPTY, effect_type: type, stat: null, value: null, status_effect_id: statusEffects.find((s) => s.effect_type === "endure")?.id ?? null };
    default:
      return { ...EMPTY, effect_type: type, stat: null, value: type === "skill_power" ? 20 : 50 };
  }
}

/** 特技の強化の対象（特技 1 つ / 属性 / 種類 / すべて） */
function TargetPicker({
  p,
  onChange,
  skills,
  elements,
  skillTypes,
}: {
  p: PassivePayload;
  onChange: (p: PassivePayload) => void;
  skills: Named[];
  elements: Named[];
  skillTypes: Named[];
}) {
  const kind =
    p.target_skill_id !== null
      ? "skill"
      : p.target_element_id !== null
        ? "element"
        : p.skill_type_id != null
          ? "type"
        : p.target_category === "fight"
          ? "fight"
          : p.target_category !== null
            ? "category"
            : "all";
  // 「戦う」（通常攻撃）を選べるのは、威力の変化と複数回ヒットだけ（消費 MP・付与率は「戦う」にはない）
  const canFight =
    p.effect_type === "skill_power" || p.effect_type === "multi_hit" || p.effect_type === "crit_rate" || p.effect_type === "accuracy" || p.effect_type === "status_damage";
  const none = { target_skill_id: null, target_element_id: null, target_category: null, skill_type_id: null };
  return (
    <span className="flex items-center gap-1">
      <span className="text-xs opacity-70">対象</span>
      <select
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          onChange({
            ...p,
            ...none,
            ...(k === "skill" ? { target_skill_id: skills[0]?.id ?? null } : {}),
            ...(k === "element" ? { target_element_id: elements[0]?.id ?? null } : {}),
            ...(k === "type" ? { skill_type_id: skillTypes[0]?.id ?? null } : {}),
            ...(k === "category" ? { target_category: "attack" } : {}),
            ...(k === "fight" ? { target_category: "fight" } : {}),
          });
        }}
        className={box}
      >
        <option value="all">すべての特技</option>
        <option value="skill">特技を 1 つ</option>
        <option value="element">属性</option>
        {skillTypes.length > 0 && <option value="type">特技のタイプ</option>}
        <option value="category">種類</option>
        {canFight && <option value="fight">「戦う」（通常攻撃）</option>}
      </select>
      {kind === "skill" && (
        <select value={p.target_skill_id ?? ""} onChange={(e) => onChange({ ...p, target_skill_id: Number(e.target.value) })} className={box}>
          {skills.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      )}
      {kind === "element" && (
        <select value={p.target_element_id ?? ""} onChange={(e) => onChange({ ...p, target_element_id: Number(e.target.value) })} className={box}>
          {elements.map((s) => (
            <option key={s.id} value={s.id}>{s.name}属性</option>
          ))}
        </select>
      )}
      {kind === "type" && (
        <select value={p.skill_type_id ?? ""} onChange={(e) => onChange({ ...p, skill_type_id: Number(e.target.value) })} className={box}>
          {skillTypes.map((t) => (
            <option key={t.id} value={t.id}>{t.name}タイプ</option>
          ))}
        </select>
      )}
      {kind === "all" && p.effect_type === "skill_power" && <span className="text-xs opacity-60">（「戦う」は含まない）</span>}
      {kind === "category" && (
        <select value={p.target_category ?? "attack"} onChange={(e) => onChange({ ...p, target_category: e.target.value })} className={box}>
          <option value="attack">攻撃</option>
          <option value="heal">回復</option>
          <option value="support">効果のみ</option>
        </select>
      )}
    </span>
  );
}

/** パッシブ特技の効果の一覧（1 つの特技に何個でも） */
export function PassiveEffectsEditor({
  value,
  onChange,
  skills,
  elements,
  statusEffects,
  levels,
  skillTypes = [],
  title = "パッシブの効果",
  note = "（持っているだけで効く。戦闘のコマンドには出ない）",
  slotSymbols,
  gambleSkills,
}: {
  value: PassivePayload[];
  onChange: (v: PassivePayload[]) => void;
  /** 強化の対象に選べる特技（パッシブ以外） */
  skills: Named[];
  elements: Named[];
  statusEffects: StatusNamed[];
  levels: { code: string; name: string }[];
  /** 特技のタイプ */
  skillTypes?: Named[];
  /** 見出し（装備エディタでも使う） */
  title?: string;
  note?: string;
  /** スロットの絵柄（あれば、ダイス・スロットのパッシブを選べる） */
  slotSymbols?: { id: number; name: string; label: string }[];
  /** ダイス・スロットの特技（パッシブの対象） */
  gambleSkills?: { id: number; name: string; kind: "dice" | "slot" }[];
}) {
  const update = (i: number, p: PassivePayload) => onChange(value.map((x, j) => (j === i ? p : x)));
  const names = {
    elements: Object.fromEntries(elements.map((e) => [e.id, e.name])),
    statusEffects: Object.fromEntries(statusEffects.map((e) => [e.id, e.name])),
    skills: Object.fromEntries(skills.map((e) => [e.id, e.name])),
    levels: Object.fromEntries(levels.map((l) => [l.code, l.name])),
    skillTypes: Object.fromEntries(skillTypes.map((t) => [t.id, t.name])),
    slotSymbols: Object.fromEntries((slotSymbols ?? []).map((t) => [t.id, `${t.label} ${t.name}`])),
  };
  const types = Object.entries(PASSIVE_TYPE_LABELS).filter(([k]) => slotSymbols || !GAMBLE_TYPES.includes(k));
  const num = (v: string) => (v === "" || Number.isNaN(Number(v)) ? 0 : Number(v));

  return (
    <section className="space-y-2 text-sm">
      <h3 className="font-semibold">
        {title} <span className="text-xs font-normal opacity-60">{note}</span>
      </h3>
      {value.length === 0 && <p className="text-xs opacity-60">まだ効果がありません</p>}
      {value.map((p, i) => (
        <div key={i} className="space-y-1 rounded border border-black/10 p-2 dark:border-white/15">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={p.effect_type}
              onChange={(e) => {
                const np = reset(e.target.value, elements, statusEffects, skillTypes);
                update(i, np.effect_type === "slot_symbol" ? { ...np, slot_symbol_id: slotSymbols?.[0]?.id ?? null } : np);
              }}
              className={box}
            >
              {types.map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>

            {p.effect_type === "stat" && (
              <>
                <select value={p.stat ?? "atk"} onChange={(e) => update(i, { ...p, stat: e.target.value })} className={box}>
                  {[["hp", "HP"], ["mp", "MP"], ["atk", "攻撃"], ["def", "防御"], ["int", "賢さ"], ["spd", "素早さ"]].map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </select>
                <NumberInput value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: num(e.target.value) })} className={`${box} w-20`} />
                <select value={p.mode} onChange={(e) => update(i, { ...p, mode: e.target.value })} className={box}>
                  <option value="percent">%（割合）</option>
                  <option value="fixed">（固定値）</option>
                </select>
                <span className="text-xs opacity-60">マイナスで下がる</span>
              </>
            )}

            {(p.effect_type === "element_resist" || p.effect_type === "status_resist") && (
              <>
                {p.effect_type === "element_resist" ? (
                  <select value={p.element_id ?? ""} onChange={(e) => update(i, { ...p, element_id: e.target.value ? Number(e.target.value) : null })} className={box}>
                    <option value="">すべての属性</option>
                    {elements.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}属性</option>
                    ))}
                  </select>
                ) : (
                  <select value={p.status_effect_id ?? ""} onChange={(e) => update(i, { ...p, status_effect_id: e.target.value ? Number(e.target.value) : null })} className={box}>
                    <option value="">すべての状態異常</option>
                    {resistable(statusEffects).map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
                <span className="text-xs opacity-70">を</span>
                <select value={p.level ?? "resist"} onChange={(e) => update(i, { ...p, level: e.target.value })} className={box}>
                  {levels
                    .filter((l) => p.effect_type === "element_resist" || l.code !== "absorb")
                    .map((l) => (
                      <option key={l.code} value={l.code}>{l.name}</option>
                    ))}
                </select>
                <span className="text-xs opacity-60">にする（種族の耐性より優先。「すべて」と個別の指定が重なったら強いほう）</span>
              </>
            )}

            {p.effect_type === "endure" && (
              <>
                {statusEffects.some((s) => s.effect_type === "endure") ? (
                  <select value={p.status_effect_id ?? ""} onChange={(e) => update(i, { ...p, status_effect_id: Number(e.target.value) })} className={box}>
                    {statusEffects
                      .filter((s) => s.effect_type === "endure")
                      .map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                  </select>
                ) : (
                  <span className="text-xs text-red-600">種類「生き残る」の状態異常がまだありません（「状態異常」タブで作れます）</span>
                )}
                <span className="text-xs opacity-60">
                  の設定で、死に至るダメージを受けても HP 1 で生き残る（発動したときにかかる効果も、その状態異常で決める。1 回の戦闘で 1 回まで）
                </span>
              </>
            )}

            {p.effect_type === "type_resist" && (
              <>
                {skillTypes.length === 0 ? (
                  <span className="text-xs text-red-600">特技のタイプがまだありません（「特技のタイプ」タブで作れます）</span>
                ) : (
                  <select value={p.skill_type_id ?? ""} onChange={(e) => update(i, { ...p, skill_type_id: e.target.value ? Number(e.target.value) : null })} className={box}>
                    <option value="">すべてのタイプ</option>
                    {skillTypes.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                )}
                <span className="text-xs opacity-70">タイプへの耐性を</span>
                <select value={p.level ?? "resist"} onChange={(e) => update(i, { ...p, level: e.target.value })} className={box}>
                  {levels
                    .filter((l) => ["weak", "normal", "resist", "adapt", "immune", "absorb", "reflect"].includes(l.code))
                    .map((l) => (
                      <option key={l.code} value={l.code}>{l.name}</option>
                    ))}
                </select>
                <span className="text-xs opacity-60">にする（種族の耐性より優先。ダメージと追加効果の付与率に効く。吸収・反射は、属性・状態異常の耐性より優先して等倍で吸収・反射する）</span>
              </>
            )}
            {(p.effect_type === "status_resist_step" || p.effect_type === "element_resist_step" || p.effect_type === "type_resist_step" ||
              p.effect_type === "status_break" || p.effect_type === "element_break" || p.effect_type === "type_break") && (
              <>
                {p.effect_type === "status_resist_step" || p.effect_type === "status_break" ? (
                  <select
                    value={p.status_effect_id ?? ""}
                    onChange={(e) => update(i, { ...p, status_effect_id: e.target.value === "" ? null : Number(e.target.value) })}
                    className={box}
                  >
                    <option value="">すべての状態異常</option>
                    {resistable(statusEffects).map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                ) : p.effect_type === "element_resist_step" || p.effect_type === "element_break" ? (
                  <select
                    value={p.element_id ?? ""}
                    onChange={(e) => update(i, { ...p, element_id: e.target.value === "" ? null : Number(e.target.value) })}
                    className={box}
                  >
                    <option value="">すべての属性</option>
                    {elements.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}属性</option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={p.skill_type_id ?? ""}
                    onChange={(e) => update(i, { ...p, skill_type_id: e.target.value === "" ? null : Number(e.target.value) })}
                    className={box}
                  >
                    <option value="">すべてのタイプ</option>
                    {skillTypes.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}タイプ</option>
                    ))}
                  </select>
                )}
                <span className="text-xs opacity-70">{p.effect_type.endsWith("_break") ? "について、相手の耐性を" : "の耐性を"}</span>
                <NumberInput
                  step={1}
                  min={p.effect_type.endsWith("_break") ? 1 : undefined}
                  max={p.effect_type.endsWith("_break") ? 6 : undefined}
                  value={Number(p.value ?? 0)}
                  onChange={(e) =>
                    update(i, { ...p, value: p.effect_type.endsWith("_break") ? Math.min(6, Math.max(1, Math.trunc(num(e.target.value)))) : Math.trunc(num(e.target.value)) })
                  }
                  className={`${box} w-20`}
                />
                <span className="text-xs opacity-70">{p.effect_type.endsWith("_break") ? "段階低くして判定する" : "段階"}</span>
                {p.effect_type.endsWith("_break") ? (
                  <span className="w-full text-xs opacity-60">
                    この特技を持つモンスターが、特技（「戦う」・追加効果・「攻撃で状態異常」なども）で相手に判定するときだけ、相手の耐性を下げて扱う（相手の耐性そのものは変わらない）。
                    弱点 → 普通 → 耐性 → 適応 → 無効 の順に下がり、反射・吸収も無効から数えて下がる。耐性低下とは足し算。自分自身には効かない
                  </span>
                ) : (
                <span className="w-full text-xs opacity-60">
                  マイナスで下がる。弱点 → 普通 → 耐性 → 適応 → 無効 の順に動き、無効より上にはならない（超えたぶんは下がる段階を打ち消す。例: 無効+1 に −2 → 適応）。
                  「指定」の耐性があればそこから動かす{p.effect_type === "element_resist_step" ? "（吸収・反射は無効の 1 つ上として数える）" : ""}
                </span>
                )}
              </>
            )}

            {p.effect_type === "skill_mp" && (
              <>
                {/* 値はプラスで減る・マイナスで増える。画面では「減らす / 増やす」で選ぶ */}
                <NumberInput
                  min={0}
                  value={Math.abs(Number(p.value ?? 0))}
                  onChange={(e) => update(i, { ...p, value: Math.abs(num(e.target.value)) * (Number(p.value ?? 0) < 0 ? -1 : 1) })}
                  className={`${box} w-20`}
                />
                <select value={p.mode} onChange={(e) => update(i, { ...p, mode: e.target.value })} className={box}>
                  <option value="percent">%</option>
                  <option value="fixed">（固定値）</option>
                </select>
                <select
                  value={Number(p.value ?? 0) < 0 ? "up" : "down"}
                  onChange={(e) => update(i, { ...p, value: Math.abs(Number(p.value ?? 0)) * (e.target.value === "up" ? -1 : 1) })}
                  className={box}
                >
                  <option value="down">減らす</option>
                  <option value="up">増やす</option>
                </select>
              </>
            )}
            {(p.effect_type === "skill_power" || p.effect_type === "exp_rate" || p.effect_type === "perica_rate") && (
              <>
                <NumberInput value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: num(e.target.value) })} className={`${box} w-20`} />
                <span>%</span>
                <span className="text-xs opacity-60">マイナスで下がる・減る</span>
              </>
            )}
            {(p.effect_type === "recruit_rate" || p.effect_type === "drop_rate") && (
              <>
                <span>+</span>
                <NumberInput min={-100} value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: Math.max(-100, num(e.target.value)) })} className={`${box} w-20`} />
                <span>%</span>
                <span className="text-xs opacity-60">
                  ×{Math.round(Math.max(0, 1 + Number(p.value ?? 0) / 100) * 100) / 100}。パーティ（スタンバイ含む）にいれば効く。複数あると掛け算
                </span>
              </>
            )}
            {(p.effect_type === "multi_action" || p.effect_type === "multi_hit") && (
              <>
                <NumberInput
                  min={1}
                  max={10}
                  value={Number(p.min_count ?? 1)}
                  onChange={(e) => {
                    const min = Math.min(10, Math.max(1, Math.trunc(num(e.target.value))));
                    update(i, { ...p, min_count: min, max_count: Math.max(min, Number(p.max_count ?? min)) });
                  }}
                  className={`${box} w-16`}
                />
                <span>〜</span>
                <NumberInput
                  min={1}
                  max={10}
                  value={Number(p.max_count ?? 1)}
                  onChange={(e) => {
                    const max = Math.min(10, Math.max(1, Math.trunc(num(e.target.value))));
                    update(i, { ...p, max_count: max, min_count: Math.min(max, Number(p.min_count ?? max)) });
                  }}
                  className={`${box} w-16`}
                />
                <span>回。追加の確率</span>
                <NumberInput
                  min={0}
                  max={100}
                  value={Number(p.value ?? 0)}
                  onChange={(e) => update(i, { ...p, value: Math.min(100, Math.max(0, num(e.target.value))) })}
                  className={`${box} w-20`}
                />
                <span>%</span>
                <span className="w-full text-xs opacity-60">
                  最小回数のあと、確率で 1 回ずつ追加（失敗したらそこで終わり。最大回数まで）。
                  {p.effect_type === "multi_action"
                    ? "コマンドは 1 回目の行動だけ。2 回目からは使える特技から効果的なものを自動で選ぶ"
                    : "同じ相手に、命中・ダメージ・追加効果をヒットごとに判定（倒れたら止まる）。対象が「すべての特技」か種類「攻撃」なら「戦う」も含む"}
                </span>
              </>
            )}
            {(p.effect_type === "evasion" || p.effect_type === "damage_taken" || p.effect_type === "crit_rate" || p.effect_type === "accuracy") && (
              <>
                <NumberInput value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: num(e.target.value) })} className={`${box} w-20`} />
                <span>%</span>
                <span className="text-xs opacity-60">
                  {p.effect_type === "damage_taken"
                    ? "受ける攻撃のダメージをこのぶん減らす（威力の変化と同じく、防御を引いたあとの最後にかける。30 なら 0.7 倍）。マイナスで増える。いくつも重なると掛け算（30% と 30% なら 0.49 倍）。属性・特技のタイプを選ぶと、その攻撃を受けたときだけ（両方選ぶと両方に当てはまるとき。「戦う」は属性・タイプなし）"
                    : p.effect_type === "evasion"
                    ? "攻撃の命中率からこのぶん引く（命中 100% の攻撃は、回避 20 なら 80%）。マイナスで当たりやすくなる。いくつも重なると掛け算（20% と 20% なら 36%）"
                    : p.effect_type === "accuracy"
                      ? "特技の命中率に足す（0〜100%。相手の回避率はこのあとで引く。命中 70% の特技に +20 なら 90%）。マイナスで外れやすくなる。対象が「すべての特技」か種類「攻撃」なら「戦う」も含む"
                      : "会心率に足す（標準は 5%。特技ごとに変えられる）。対象が「すべての特技」か種類「攻撃」なら「戦う」も含む"}
                </span>
              </>
            )}
            {p.effect_type === "damage_taken" && (
              <>
                <select
                  value={p.element_id ?? ""}
                  onChange={(e) => update(i, { ...p, element_id: e.target.value === "" ? null : Number(e.target.value) })}
                  className={box}
                  title="受ける攻撃の属性"
                >
                  <option value="">すべての属性</option>
                  {elements.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}属性</option>
                  ))}
                </select>
                <select
                  value={p.skill_type_id ?? ""}
                  onChange={(e) => update(i, { ...p, skill_type_id: e.target.value === "" ? null : Number(e.target.value) })}
                  className={box}
                  title="受ける攻撃の特技のタイプ"
                >
                  <option value="">すべてのタイプ</option>
                  {skillTypes.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}タイプ</option>
                  ))}
                </select>
              </>
            )}
            {p.effect_type === "action_speed" && (
              <>
                <NumberInput min={-100} max={100000} value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: num(e.target.value) })} className={`${box} w-24`} />
                <span>%</span>
                <span className="text-xs opacity-60">
                  行動の順番を決めるときの素早さにかける（+50 で 1.5 倍、−50 で半分、+100000 まで。ステータスの素早さは変わらない）。いくつも重なると足し算。素早さの補正がある特技を使うターンは、こちらは無視して特技の補正だけを使う
                </span>
              </>
            )}
            {p.effect_type === "status_damage" && (
              <>
                <select value={p.status_effect_id ?? ""} onChange={(e) => update(i, { ...p, status_effect_id: Number(e.target.value) })} className={box}>
                  {statusEffects
                    .filter((s) => s.effect_type !== "stat_down")
                    .map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                </select>
                <span className="text-xs opacity-70">の相手へのダメージ</span>
                <NumberInput value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: num(e.target.value) })} className={`${box} w-20`} />
                <span>%</span>
                <span className="w-full text-xs opacity-60">
                  相手がその状態異常にかかっていれば、最終的なダメージにかける（+50 なら 1.5 倍。いくつも当てはまれば % を足し合わせ、特技の倍率とは掛け算）。マイナスで減る。対象が「すべての特技」か種類「攻撃」なら「戦う」も含む。ステータスダウン（段階）は選べない
                </span>
              </>
            )}
            {(p.effect_type === "attack_status" || p.effect_type === "counter_status") && (
              <>
                <select
                  value={p.skill_type_id ?? ""}
                  onChange={(e) => update(i, { ...p, skill_type_id: e.target.value === "" ? null : Number(e.target.value) })}
                  className={box}
                >
                  <option value="">すべての攻撃（「戦う」も含む）</option>
                  {skillTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}タイプの特技</option>
                  ))}
                </select>
                <span className="text-xs opacity-70">{p.effect_type === "attack_status" ? "で攻撃して当たった相手に" : "で攻撃してきた相手に"}</span>
                <select value={p.status_effect_id ?? ""} onChange={(e) => update(i, { ...p, status_effect_id: Number(e.target.value) })} className={box}>
                  {statusEffects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <span className="text-xs opacity-70">を</span>
                <NumberInput
                  min={0}
                  max={100}
                  value={Number(p.value ?? 0)}
                  onChange={(e) => update(i, { ...p, value: Math.min(100, Math.max(0, num(e.target.value))) })}
                  className={`${box} w-20`}
                />
                <span>%</span>
                <span className="w-full text-xs opacity-60">
                  攻撃のダメージが相手に当たるたびに判定（複数回ヒットならヒットごと。外れた・無効・吸収・反射されたときは起こらない）。かかるかどうかは受ける側の状態異常への耐性で決まる（反射なら跳ね返る）
                </span>
              </>
            )}
            {p.effect_type === "counter" && (
              <>
                <select
                  value={p.skill_type_id ?? ""}
                  onChange={(e) => update(i, { ...p, skill_type_id: e.target.value === "" ? null : Number(e.target.value) })}
                  className={box}
                >
                  <option value="">すべての攻撃（「戦う」も含む）</option>
                  {skillTypes.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}タイプの特技</option>
                  ))}
                </select>
                <span className="text-xs opacity-70">で攻撃されたら、威力</span>
                <select
                  value={p.mode === "mirror" || p.mode === "range" ? p.mode : "fixed"}
                  onChange={(e) =>
                    update(i, {
                      ...p,
                      mode: e.target.value,
                      value: e.target.value === "fixed" ? (Number(p.value) || 100) : p.value,
                      min_count: p.min_count ?? 50,
                      max_count: p.max_count ?? 150,
                    })
                  }
                  className={box}
                >
                  <option value="fixed">指定した威力</option>
                  <option value="mirror">相手の攻撃と同じ威力</option>
                  <option value="range">範囲からランダム</option>
                </select>
                {(p.mode === "fixed" || (p.mode !== "mirror" && p.mode !== "range")) && (
                  <NumberInput
                    min={1}
                    max={1000}
                    value={Number(p.value ?? 100)}
                    onChange={(e) => update(i, { ...p, value: Math.min(1000, Math.max(1, Math.trunc((num(e.target.value) || 100)))) })}
                    className={`${box} w-20`}
                  />
                )}
                {p.mode === "range" && (
                  <>
                    <NumberInput
                      min={1}
                      max={1000}
                      value={p.min_count ?? 50}
                      onChange={(e) => {
                        const min = Math.min(1000, Math.max(1, Math.trunc((num(e.target.value) || 1))));
                        update(i, { ...p, min_count: min, max_count: Math.max(min, p.max_count ?? min) });
                      }}
                      className={`${box} w-20`}
                    />
                    <span>〜</span>
                    <NumberInput
                      min={p.min_count ?? 1}
                      max={1000}
                      value={p.max_count ?? 150}
                      onChange={(e) => update(i, { ...p, max_count: Math.min(1000, Math.max(p.min_count ?? 1, Math.trunc((num(e.target.value) || 1)))) })}
                      className={`${box} w-20`}
                    />
                  </>
                )}
                <span className="text-xs opacity-70">で反撃する。発動率</span>
                <NumberInput
                  min={0}
                  max={100}
                  value={p.chance == null ? 100 : Number(p.chance)}
                  onChange={(e) => update(i, { ...p, chance: Math.min(100, Math.max(0, num(e.target.value))) })}
                  className={`${box} w-20`}
                />
                <span className="text-xs opacity-70">%</span>
                <span className="w-full text-xs opacity-60">
                  攻撃を受けて（当たって）ダメージを受けたあと、攻撃してきた相手に「戦う」（攻撃と防御で計算。威力 100 で通常攻撃と同じ）で反撃する。攻撃 1 回につき 1 回（複数回ヒット・全体攻撃でも 1 回）。外れた・無効・吸収・反射したとき、倒れた・麻痺や眠りで動けないときは反撃しない。カウンターへのカウンターはない。いくつも持っていれば最初に当てはまる 1 つだけ（発動率で外れたら反撃しない）。身代わりが攻撃を受けたときは、身代わり自身がカウンターを持っているときだけ反撃する（かばわれた仲間は反撃しない）。「相手の攻撃と同じ威力」は、相手の特技の威力（「戦う」なら 100）
                </span>
              </>
            )}
            {GAMBLE_TYPES.includes(p.effect_type) && (
              <>
                <span className="text-xs opacity-70">対象</span>
                <select
                  value={p.target_skill_id ?? ""}
                  onChange={(e) => update(i, { ...p, target_skill_id: e.target.value === "" ? null : Number(e.target.value) })}
                  className={box}
                >
                  <option value="">{p.effect_type === "dice_weight" ? "すべてのダイス" : "すべてのスロット"}</option>
                  {(gambleSkills ?? [])
                    .filter((g) => g.kind === (p.effect_type === "dice_weight" ? "dice" : "slot"))
                    .map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                </select>
              </>
            )}
            {p.effect_type === "dice_weight" && (
              <>
                <span className="text-xs opacity-70">出目</span>
                <NumberInput min={1} max={20} value={p.dice_face ?? 1} onChange={(e) => update(i, { ...p, dice_face: Math.min(20, Math.max(1, Math.trunc(num(e.target.value)) || 1)) })} className={`${box} w-16`} />
                <span className="text-xs opacity-70">の出やすさ</span>
                <NumberInput min={-100} value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: Math.max(-100, num(e.target.value)) })} className={`${box} w-20`} />
                <span>%</span>
              </>
            )}
            {p.effect_type === "slot_symbol" && (
              <>
                <select value={p.slot_symbol_id ?? ""} onChange={(e) => update(i, { ...p, slot_symbol_id: e.target.value === "" ? null : Number(e.target.value) })} className={box}>
                  {(slotSymbols ?? []).length === 0 && <option value="">（絵柄がありません）</option>}
                  {(slotSymbols ?? []).map((t) => (
                    <option key={t.id} value={t.id}>{t.label} {t.name}</option>
                  ))}
                </select>
                <span className="text-xs opacity-70">がリールに</span>
                <NumberInput value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: Math.trunc(num(e.target.value)) })} className={`${box} w-16`} />
                <span className="text-xs opacity-70">個（マイナスで減る。スロットに入っている絵柄だけ）</span>
              </>
            )}
            {p.effect_type === "slot_speed" && (
              <>
                <NumberInput min={-99} value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: Math.max(-99, num(e.target.value)) })} className={`${box} w-20`} />
                <span>%</span>
                <span className="text-xs opacity-60">マイナスで遅くなる（目押ししやすい）</span>
              </>
            )}
            {p.effect_type === "skill_chance" && (
              <>
                <span className="text-xs opacity-70">付与率に</span>
                <NumberInput value={Number(p.value ?? 0)} onChange={(e) => update(i, { ...p, value: num(e.target.value) })} className={`${box} w-20`} />
                <span className="text-xs opacity-70">を足す（30% → 30 + 値 %。0〜100%。マイナスで付きにくくなる）</span>
              </>
            )}

            <button onClick={() => onChange(value.filter((_, j) => j !== i))} className="ml-auto text-xs text-red-600 underline">
              外す
            </button>
          </div>
          {(p.effect_type === "skill_mp" ||
            p.effect_type === "skill_power" ||
            p.effect_type === "skill_chance" ||
            p.effect_type === "multi_hit" ||
            p.effect_type === "crit_rate" ||
            p.effect_type === "accuracy" ||
            p.effect_type === "status_damage") && (
            <TargetPicker p={p} onChange={(np) => update(i, np)} skills={skills} elements={elements} skillTypes={skillTypes} />
          )}
          <p className="text-xs opacity-70">→ {describePassive({ ...p, skill_id: 0 }, names)}</p>
        </div>
      ))}
      <button
        onClick={() => onChange([...value, { ...EMPTY }])}
        className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
      >
        ＋ 効果を足す
      </button>
    </section>
  );
}
