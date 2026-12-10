"use client";

/** 特技のステータスアップ・デバフ解除（Skill_Buffs）。1 つの特技に何個でも */
export type BuffPayload = {
  kind: "stat_up" | "cure";
  stat: string | null;
  stats: string[] | null;
  /** デバフ解除で治す状態異常（ステータスダウン以外。Status_Effects の id） */
  status_ids: number[] | null;
  percent: number | null;
  turns_min: number | null;
  turns_max: number | null;
  chance: number;
  /** true なら特技の相手ではなく、使った本人（自分）にかける */
  to_self?: boolean;
};

const STATS = [
  ["atk", "攻撃"],
  ["def", "防御"],
  ["int", "賢さ"],
  ["spd", "素早さ"],
] as const;
const NAME: Record<string, string> = Object.fromEntries(STATS);

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

const STAT_UP: BuffPayload = { kind: "stat_up", stat: "atk", stats: null, status_ids: null, percent: 30, turns_min: 3, turns_max: 3, chance: 100 };
const CURE: BuffPayload = { kind: "cure", stat: null, stats: ["atk", "def", "int", "spd"], status_ids: [], percent: null, turns_min: null, turns_max: null, chance: 100 };

type Ailment = { id: number; name: string };

/** 1 つの説明（例: 攻撃 +30%（2〜4 ターン）/ 攻撃ダウン・防御ダウン・毒を治す） */
function describeBuff(b: BuffPayload, ailments: Ailment[]) {
  return `${b.to_self ? "自分に: " : ""}${describeBuffBody(b, ailments)}`;
}
function describeBuffBody(b: BuffPayload, ailments: Ailment[]) {
  const chance = b.chance < 100 ? `（${b.chance}%）` : "";
  if (b.kind === "cure") {
    const names = [
      ...(b.stats ?? []).map((k) => `${NAME[k] ?? k}ダウン`),
      ...(b.status_ids ?? []).map((id) => ailments.find((a) => a.id === id)?.name ?? `#${id}`),
    ];
    return `${names.join("・") || "（何も選ばれていません）"}を治す${chance}`;
  }
  const turns = b.turns_min === b.turns_max ? `${b.turns_min} ターン` : `${b.turns_min}〜${b.turns_max} ターン`;
  return `${NAME[b.stat ?? ""] ?? b.stat} +${b.percent}%（${turns}）${chance}`;
}

export function BuffsEditor({
  value,
  onChange,
  ailments,
  selfOnly,
}: {
  value: BuffPayload[];
  onChange: (v: BuffPayload[]) => void;
  /** 治せる状態異常（ステータスダウン以外） */
  ailments: Ailment[];
  /** 自分にかけるものだけ（「相手に / 自分に」を出さない。生き残る状態の発動したときの効果） */
  selfOnly?: boolean;
}) {
  const update = (i: number, b: BuffPayload) => onChange(value.map((x, j) => (j === i ? b : x)));
  const int = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(Number(v) || 0)));

  return (
    <section className="space-y-2 text-sm">
      <h3 className="font-semibold">
        ステータスアップ・デバフ解除{" "}
        <span className="text-xs font-normal opacity-60">
          （{selfOnly ? "自分にかかる" : "特技の相手か、使った自分にかかる"}。耐性・反射はなし。重ねると % は足し算で上限 +100%、ターン数は長い方）
        </span>
      </h3>
      {value.length === 0 && <p className="text-xs opacity-60">なし</p>}
      {value.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          {!selfOnly && (
            <select value={b.to_self ? "self" : "target"} onChange={(e) => update(i, { ...b, to_self: e.target.value === "self" })} className={box}>
              <option value="target">相手に</option>
              <option value="self">自分に</option>
            </select>
          )}
          <select value={b.kind} onChange={(e) => update(i, { ...(e.target.value === "cure" ? CURE : STAT_UP), to_self: b.to_self })} className={box}>
            <option value="stat_up">ステータスアップ</option>
            <option value="cure">デバフ解除</option>
          </select>
          {b.kind === "stat_up" ? (
            <>
              <select value={b.stat ?? "atk"} onChange={(e) => update(i, { ...b, stat: e.target.value })} className={box}>
                {STATS.map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
              <span>+</span>
              <input type="number" min={1} max={100} value={b.percent ?? 0} onChange={(e) => update(i, { ...b, percent: int(e.target.value, 1, 100) })} className={`${box} w-20`} />
              <span>%・</span>
              <input
                type="number"
                min={1}
                max={99}
                value={b.turns_min ?? 1}
                onChange={(e) => {
                  const min = int(e.target.value, 1, 99);
                  update(i, { ...b, turns_min: min, turns_max: Math.max(min, b.turns_max ?? min) });
                }}
                className={`${box} w-16`}
              />
              <span>〜</span>
              <input
                type="number"
                min={1}
                max={99}
                value={b.turns_max ?? 1}
                onChange={(e) => {
                  const max = int(e.target.value, 1, 99);
                  update(i, { ...b, turns_max: max, turns_min: Math.min(max, b.turns_min ?? max) });
                }}
                className={`${box} w-16`}
              />
              <span>ターン（ランダム）</span>
            </>
          ) : (
            <>
              {STATS.map(([k, l]) => (
                <label key={k} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={(b.stats ?? []).includes(k)}
                    onChange={(e) => {
                      const next = e.target.checked ? [...(b.stats ?? []), k] : (b.stats ?? []).filter((x) => x !== k);
                      // 何か 1 つは選んでおく
                      if (next.length || (b.status_ids ?? []).length)
                        update(i, { ...b, stats: STATS.map(([s]) => s).filter((s) => next.includes(s)) });
                    }}
                  />
                  {l}
                </label>
              ))}
              <span className="text-xs opacity-70">のダウンをすべて戻す</span>
              {ailments.map((a) => (
                <label key={a.id} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={(b.status_ids ?? []).includes(a.id)}
                    onChange={(e) => {
                      const next = e.target.checked ? [...(b.status_ids ?? []), a.id] : (b.status_ids ?? []).filter((x) => x !== a.id);
                      if (next.length || (b.stats ?? []).length) update(i, { ...b, status_ids: ailments.map((x) => x.id).filter((x) => next.includes(x)) });
                    }}
                  />
                  {a.name}
                </label>
              ))}
            </>
          )}
          <span className="text-xs opacity-70">確率</span>
          <input type="number" min={0} max={100} value={b.chance} onChange={(e) => update(i, { ...b, chance: int(e.target.value, 0, 100) })} className={`${box} w-16`} />
          <span>%</span>
          <button onClick={() => onChange(value.filter((_, j) => j !== i))} className="ml-auto text-xs text-red-600 underline">
            外す
          </button>
          <p className="w-full text-xs opacity-70">→ {describeBuff(b, ailments)}</p>
        </div>
      ))}
      <div className="flex gap-2">
        <button onClick={() => onChange([...value, { ...STAT_UP }])} className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400">
          ＋ ステータスアップ
        </button>
        <button onClick={() => onChange([...value, { ...CURE }])} className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400">
          ＋ デバフ解除
        </button>
      </div>
    </section>
  );
}
