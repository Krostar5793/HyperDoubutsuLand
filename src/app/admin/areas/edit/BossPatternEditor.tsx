"use client";

import { NumberInput } from "@/components/NumberInput";
import type { AreaBossPattern, AreaBossRule } from "@/lib/game/explore";

const box = "rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900";
const int = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(Number(v) || min)));

/**
 * ボスの行動の決まり。上から順に見て、最初に当てはまったものでそのターンの行動を決める。
 * 当てはまらないターンは「考えて動く」ならオートと同じ考え方で、そうでなければランダムに動く
 */
export function BossPatternEditor({
  pattern,
  skills,
  onChange,
}: {
  pattern: AreaBossPattern | null | undefined;
  skills: { id: number; name: string; passive: boolean }[];
  onChange: (p: AreaBossPattern | null) => void;
}) {
  const rules = pattern?.rules ?? [];
  const smart = !!pattern?.smart;
  const save = (next: { smart?: boolean; rules?: AreaBossRule[] }) => {
    const p = { smart, rules, ...next };
    onChange(p.smart || p.rules.length ? p : null);
  };
  const update = (i: number, patch: Partial<AreaBossRule>) => save({ rules: rules.map((r, j) => (i === j ? { ...r, ...patch } : r)) });
  const active = skills.filter((k) => !k.passive);
  return (
    <div className="max-w-md space-y-1 text-xs">
      <div className="font-semibold">行動の決まり</div>
      <label className="flex items-center gap-1">
        <input type="checkbox" checked={smart} onChange={(e) => save({ smart: e.target.checked })} />
        ふだんは考えて動く（弱点や回復を見て特技を選ぶ。外すとランダム）
      </label>
      {rules.map((r, i) => (
        <div key={i} className="space-y-0.5 rounded bg-black/5 p-1 dark:bg-white/10">
          <div className="flex flex-wrap items-center gap-1">
            <select
              value={r.when}
              onChange={(e) =>
                update(
                  i,
                  e.target.value === "hp"
                    ? { when: "hp", hp_percent: r.hp_percent ?? 50, from: null, every: null }
                    : { when: "turn", from: r.from ?? 1, every: r.every ?? 0, hp_percent: null },
                )
              }
              className={box}
            >
              <option value="turn">ターンで</option>
              <option value="hp">HP が % 以下になったとき（1 回）</option>
            </select>
            {r.when === "turn" ? (
              <>
                <NumberInput min={1} max={99} value={r.from ?? 1} onChange={(e) => update(i, { from: int(e.target.value, 1, 99) })} className={`${box} w-12`} />
                <span>ターン目から</span>
                <NumberInput min={0} max={99} value={r.every ?? 0} onChange={(e) => update(i, { every: int(e.target.value, 0, 99) })} className={`${box} w-12`} />
                <span>ターンごと（0 なら 1 回だけ）</span>
              </>
            ) : (
              <>
                <NumberInput min={1} max={100} value={r.hp_percent ?? 50} onChange={(e) => update(i, { hp_percent: int(e.target.value, 1, 100) })} className={`${box} w-14`} />
                <span>% 以下</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <select value={r.skill_id ?? ""} onChange={(e) => update(i, { skill_id: e.target.value ? Number(e.target.value) : null })} className={box}>
              <option value="">（特技を選ぶ）</option>
              {active.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
            <span>を使う</span>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!r.charge} onChange={(e) => update(i, { charge: e.target.checked })} />
              溜めてから（予告して次の行動で放つ）
            </label>
            <button onClick={() => i > 0 && save({ rules: rules.map((x, j) => (j === i - 1 ? rules[i] : j === i ? rules[i - 1] : x)) })} disabled={i === 0} className="px-1 disabled:opacity-30" aria-label="上へ">
              ↑
            </button>
            <button onClick={() => save({ rules: rules.filter((_, j) => j !== i) })} className="ml-auto text-red-600 underline">
              削除
            </button>
          </div>
          {!r.skill_id && <p className="text-red-600">特技を選んでください（選ばないと使われません）</p>}
          <input value={r.text ?? ""} onChange={(e) => update(i, { text: e.target.value })} placeholder={r.charge ? "溜めるときのセリフ（なくてもよい）" : "使うときのセリフ（なくてもよい）"} className={`${box} w-full`} />
        </div>
      ))}
      <button onClick={() => save({ rules: [...rules, { when: "turn", from: 1, every: 3, skill_id: null, charge: false, text: "" }] })} className="text-emerald-700 underline dark:text-emerald-400">
        ＋ 決まりを足す
      </button>
      {rules.length > 0 && <p className="opacity-60">上にある決まりほど先に見ます。溜めている間は、次の行動で必ずその特技を放ちます（封印・混乱で放てないと溜めは消えます）。</p>}
    </div>
  );
}
