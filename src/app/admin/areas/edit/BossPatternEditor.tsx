"use client";

import { NumberInput } from "@/components/NumberInput";
import type { AreaBossLimit, AreaBossPattern, AreaBossPhase, AreaBossRage, AreaBossRule, AreaBossShield } from "@/lib/game/explore";

const box = "rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900";
const int = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(Number(v) || min)));
/** ステータスの %（空欄・0 は 0。int だと 0 が下限の -90 になってしまう） */
const pct = (v: string) => Math.min(1000, Math.max(-90, Math.trunc(Number(v) || 0)));

/**
 * ボスの行動の決まり。上から順に見て、最初に当てはまったものでそのターンの行動を決める。
 * 当てはまらないターンは「考えて動く」ならオートと同じ考え方で、そうでなければランダムに動く
 */
type SkillOpt = { id: number; name: string; passive: boolean };
const STATS = [
  ["atk", "攻撃"],
  ["def", "防御"],
  ["int", "賢さ"],
  ["spd", "素早さ"],
] as const;

export function BossPatternEditor({
  pattern,
  skills,
  others,
  elements,
  types,
  onChange,
}: {
  pattern: AreaBossPattern | null | undefined;
  skills: SkillOpt[];
  /** ほかのボス（核に選べる。slot は並び順 1〜4） */
  others: { slot: number; name: string }[];
  /** 怒りで数える攻撃の属性・特技のタイプ */
  elements: { id: number; name: string }[];
  types: { id: number; name: string }[];
  onChange: (p: AreaBossPattern | null) => void;
}) {
  const rules = pattern?.rules ?? [];
  const phases = pattern?.phases ?? [];
  const smart = !!pattern?.smart;
  const shield = pattern?.shield ?? null;
  const limit = pattern?.limit ?? null;
  const rages = pattern?.rages ?? [];
  const save = (next: {
    smart?: boolean;
    rules?: AreaBossRule[];
    phases?: AreaBossPhase[];
    shield?: AreaBossShield | null;
    limit?: AreaBossLimit | null;
    rages?: AreaBossRage[];
  }) => {
    const p = { smart, rules, phases, shield, limit, rages, ...next };
    onChange(p.smart || p.rules.length || p.phases.length || p.shield || p.limit || p.rages.length ? p : null);
  };
  const updateRage = (i: number, patch: Partial<AreaBossRage>) => save({ rages: rages.map((x, j) => (i === j ? { ...x, ...patch } : x)) });
  const toggle = (list: number[] | undefined, id: number) => ((list ?? []).includes(id) ? (list ?? []).filter((x) => x !== id) : [...(list ?? []), id]);
  const updatePhase = (i: number, patch: Partial<AreaBossPhase>) => save({ phases: phases.map((x, j) => (i === j ? { ...x, ...patch } : x)) });
  const active = skills.filter((k) => !k.passive);
  return (
    <div className="max-w-md space-y-1 text-xs">
      <div className="font-semibold">行動の決まり</div>
      <label className="flex items-center gap-1">
        <input type="checkbox" checked={smart} onChange={(e) => save({ smart: e.target.checked })} />
        ふだんは考えて動く（弱点や回復を見て特技を選ぶ。外すとランダム）
      </label>
      <RulesEditor rules={rules} skills={skills} onChange={(r) => save({ rules: r })} />

      <div className="pt-2 font-semibold">核の守り</div>
      {others.length === 0 ? (
        <p className="opacity-60">ボスを 2 体以上にすると、ほかのボスを「核」にできます（核が残っている間、このボスへのダメージが減る）。</p>
      ) : (
        <>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={!!shield} onChange={(e) => save({ shield: e.target.checked ? { percent: 100, slots: [] } : null })} />
            核に守られる
          </label>
          {shield && (
            <div className="space-y-1 pl-4">
              <div className="flex flex-wrap items-center gap-2">
                <span>核:</span>
                {others.map((o) => (
                  <label key={o.slot} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={shield.slots.includes(o.slot)}
                      onChange={(e) =>
                        save({ shield: { ...shield, slots: e.target.checked ? [...shield.slots, o.slot].sort() : shield.slots.filter((x) => x !== o.slot) } })
                      }
                    />
                    {o.slot}. {o.name}
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-1">
                核が 1 体でも残っている間、受けるダメージを
                <NumberInput min={0} max={100} value={shield.percent} onChange={(e) => save({ shield: { ...shield, percent: int(e.target.value, 0, 100) } })} className={`${box} w-14`} />
                % 減らす（100 なら効かない。0 なら減らさない）
              </div>
              <div className="flex items-center gap-1">
                核が 1 体倒れるたびに、このボスの HP が最大 HP の
                <NumberInput min={0} max={100} value={shield.break_percent ?? 0} onChange={(e) => save({ shield: { ...shield, break_percent: int(e.target.value, 0, 100) } })} className={`${box} w-14`} />
                % 減る
              </div>
              {shield.slots.length === 0 && <p className="text-red-600">核にするボスを選んでください（選ばないと守られません）</p>}
            </div>
          )}
        </>
      )}

      <div className="pt-2 font-semibold">ターン制限</div>
      <label className="flex items-center gap-1">
        <input type="checkbox" checked={!!limit} onChange={(e) => save({ limit: e.target.checked ? { turns: 10, mode: "lose", skill_id: null, text: "" } : null })} />
        ターン制限をつける
      </label>
      {limit && (
        <div className="space-y-1 pl-4">
          <div className="flex flex-wrap items-center gap-1">
            <NumberInput min={1} max={99} value={limit.turns} onChange={(e) => save({ limit: { ...limit, turns: int(e.target.value, 1, 99) } })} className={`${box} w-12`} />
            <span>ターン目が終わっても倒せなければ</span>
            <select value={limit.mode} onChange={(e) => save({ limit: { ...limit, mode: e.target.value as AreaBossLimit["mode"] } })} className={box}>
              <option value="lose">時間切れでプレイヤーの負け</option>
              <option value="skill">次のターンから毎ターン特技を使う</option>
            </select>
          </div>
          {limit.mode === "skill" && (
            <div className="flex flex-wrap items-center gap-1">
              <select value={limit.skill_id ?? ""} onChange={(e) => save({ limit: { ...limit, skill_id: e.target.value ? Number(e.target.value) : null } })} className={box}>
                <option value="">（特技を選ぶ）</option>
                {active.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
              <span>を使う</span>
              {!limit.skill_id && <span className="text-red-600">特技を選んでください</span>}
            </div>
          )}
          <input value={limit.text ?? ""} onChange={(e) => save({ limit: { ...limit, text: e.target.value } })} placeholder="時間切れのときのセリフ（なくてもよい）" className={`${box} w-full`} />
          <p className="opacity-60">戦闘中はボスのカードに「⏳ あと ◯ ターン」が出ます。</p>
        </div>
      )}

      <div className="pt-2 font-semibold">怒り</div>
      {rages.map((r, i) => (
        <div key={i} className="space-y-1 rounded border border-red-400/50 bg-red-500/5 p-1">
          <div className="flex flex-wrap items-center gap-1">
            <span>数える攻撃（選ばなければ、どんな攻撃でも）</span>
            <button onClick={() => save({ rages: rages.filter((_, j) => j !== i) })} className="ml-auto text-red-600 underline">
              削除
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-2">
            <span className="opacity-70">属性:</span>
            {elements.map((el) => (
              <label key={el.id} className="flex items-center gap-0.5">
                <input type="checkbox" checked={(r.element_ids ?? []).includes(el.id)} onChange={() => updateRage(i, { element_ids: toggle(r.element_ids, el.id) })} />
                {el.name}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-2">
            <span className="opacity-70">タイプ:</span>
            {types.map((t) => (
              <label key={t.id} className="flex items-center gap-0.5">
                <input type="checkbox" checked={(r.type_ids ?? []).includes(t.id)} onChange={() => updateRage(i, { type_ids: toggle(r.type_ids, t.id) })} />
                {t.name}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span>を</span>
            <NumberInput min={1} max={99} value={r.count ?? 1} onChange={(e) => updateRage(i, { count: int(e.target.value, 1, 99) })} className={`${box} w-12`} />
            <span>回受けるたびに怒る（上限</span>
            <NumberInput min={0} max={99} value={r.max ?? 0} onChange={(e) => updateRage(i, { max: int(e.target.value, 0, 99) })} className={`${box} w-12`} />
            <span>回。0 なら何度でも）</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span>怒ったら、すぐ</span>
            <select value={r.skill_id ?? ""} onChange={(e) => updateRage(i, { skill_id: e.target.value ? Number(e.target.value) : null })} className={box}>
              <option value="">（反撃しない）</option>
              {active.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
            <span>で反撃する</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span>ステータス（%・怒るたびに重なる）:</span>
            {STATS.map(([k, label]) => (
              <span key={k} className="flex items-center gap-0.5">
                {label}
                <NumberInput
                  min={-90}
                  max={1000}
                  value={r.stats?.[k] ?? 0}
                  onChange={(e) => updateRage(i, { stats: { ...r.stats, [k]: pct(e.target.value) } })}
                  className={`${box} w-14`}
                />
              </span>
            ))}
          </div>
          <input value={r.text ?? ""} onChange={(e) => updateRage(i, { text: e.target.value })} placeholder="怒ったときのセリフ（なくてもよい）" className={`${box} w-full`} />
          {!r.skill_id && !STATS.some(([k]) => r.stats?.[k]) && <p className="text-red-600">反撃の特技かステータスを決めてください（どちらもないと怒りません）</p>}
        </div>
      ))}
      <button
        onClick={() => save({ rages: [...rages, { element_ids: [], type_ids: [], count: 3, max: 0, skill_id: null, stats: { atk: 20 }, text: "" }] })}
        className="rounded border border-dashed border-current px-2 py-0.5"
      >
        ＋ 怒りを足す
      </button>
      <p className="opacity-60">戦闘中はボスのカードに「💢 あと ◯ 回で怒る」が出ます。攻撃 1 回（全体攻撃・連続攻撃も 1 回）で 1 つ数え、カウンターは数えません。</p>

      <div className="pt-2 font-semibold">フェーズ移行</div>
      {phases.map((ph, i) => (
        <div key={i} className="space-y-1 rounded border border-violet-400/50 bg-violet-500/5 p-1">
          <div className="flex flex-wrap items-center gap-1">
            <span>HP</span>
            <NumberInput min={1} max={100} value={ph.hp_percent ?? 50} onChange={(e) => updatePhase(i, { hp_percent: int(e.target.value, 1, 100) })} className={`${box} w-14`} />
            <span>% 以下になったら</span>
            <input value={ph.name ?? ""} onChange={(e) => updatePhase(i, { name: e.target.value })} placeholder="見出し（例: 第二形態）" className={`${box} w-36`} />
            <button onClick={() => save({ phases: phases.filter((_, j) => j !== i) })} className="ml-auto text-red-600 underline">
              削除
            </button>
          </div>
          <input value={ph.text ?? ""} onChange={(e) => updatePhase(i, { text: e.target.value })} placeholder="セリフ（なくてもよい）" className={`${box} w-full`} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!ph.cleanse} onChange={(e) => updatePhase(i, { cleanse: e.target.checked })} />
              状態異常とステータスダウンを消す
            </label>
            <span className="flex items-center gap-1">
              HP を
              <NumberInput min={0} max={100} value={ph.heal_percent ?? 0} onChange={(e) => updatePhase(i, { heal_percent: int(e.target.value, 0, 100) })} className={`${box} w-12`} />
              % 回復
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span>ステータス（%・戦闘の終わりまで）:</span>
            {STATS.map(([k, label]) => (
              <span key={k} className="flex items-center gap-0.5">
                {label}
                <NumberInput
                  min={-90}
                  max={1000}
                  value={ph.stats?.[k] ?? 0}
                  onChange={(e) => updatePhase(i, { stats: { ...ph.stats, [k]: pct(e.target.value) } })}
                  className={`${box} w-14`}
                />
              </span>
            ))}
          </div>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={!!ph.skill_ids} onChange={(e) => updatePhase(i, { skill_ids: e.target.checked ? [] : null })} />
            使う特技を入れ替える
          </label>
          {ph.skill_ids && (
            <div className="space-y-1 pl-4">
              <ul className="flex flex-wrap gap-1">
                {ph.skill_ids.map((id, k) => (
                  <li key={`${id}-${k}`} className="flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                    {skills.find((x) => x.id === id)?.name ?? `#${id}`}
                    <button onClick={() => updatePhase(i, { skill_ids: ph.skill_ids!.filter((_, j) => j !== k) })} className="text-red-600" aria-label="外す">
                      ×
                    </button>
                  </li>
                ))}
                {ph.skill_ids.length === 0 && <li className="opacity-60">特技なし（「戦う」だけ）</li>}
              </ul>
              <select value="" onChange={(e) => e.target.value && updatePhase(i, { skill_ids: [...ph.skill_ids!, Number(e.target.value)] })} className={box}>
                <option value="">＋ 特技を足す</option>
                {active
                  .filter((k) => !ph.skill_ids!.includes(k.id))
                  .map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={!!ph.rules}
              onChange={(e) => updatePhase(i, e.target.checked ? { rules: [], smart } : { rules: null, smart: null })}
            />
            行動の決まりを入れ替える
          </label>
          {ph.rules && (
            <div className="space-y-1 pl-4">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={!!ph.smart} onChange={(e) => updatePhase(i, { smart: e.target.checked })} />
                ふだんは考えて動く
              </label>
              <RulesEditor rules={ph.rules} skills={skills} onChange={(r) => updatePhase(i, { rules: r })} />
            </div>
          )}
        </div>
      ))}
      <button onClick={() => save({ phases: [...phases, { hp_percent: 50, name: "", text: "", cleanse: true, heal_percent: 0 }] })} className="text-violet-700 underline dark:text-violet-300">
        ＋ フェーズを足す
      </button>
      {phases.length > 0 && (
        <p className="opacity-60">HP がその割合以下になったとき（倒れたときは起きない）、その場で 1 回だけ起きます。入れ替えたあとの「ターンで」の決まりも、戦闘の最初からのターン数で数えます。</p>
      )}
    </div>
  );
}

/** 決まりの一覧（上から順に見る） */
function RulesEditor({ rules, skills, onChange }: { rules: AreaBossRule[]; skills: SkillOpt[]; onChange: (r: AreaBossRule[]) => void }) {
  const update = (i: number, patch: Partial<AreaBossRule>) => onChange(rules.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  const active = skills.filter((k) => !k.passive);
  return (
    <>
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
            <button onClick={() => i > 0 && onChange(rules.map((x, j) => (j === i - 1 ? rules[i] : j === i ? rules[i - 1] : x)))} disabled={i === 0} className="px-1 disabled:opacity-30" aria-label="上へ">
              ↑
            </button>
            <button onClick={() => onChange(rules.filter((_, j) => j !== i))} className="ml-auto text-red-600 underline">
              削除
            </button>
          </div>
          {!r.skill_id && <p className="text-red-600">特技を選んでください（選ばないと使われません）</p>}
          <input value={r.text ?? ""} onChange={(e) => update(i, { text: e.target.value })} placeholder={r.charge ? "溜めるときのセリフ（なくてもよい）" : "使うときのセリフ（なくてもよい）"} className={`${box} w-full`} />
        </div>
      ))}
      <button onClick={() => onChange([...rules, { when: "turn", from: 1, every: 3, skill_id: null, charge: false, text: "" }])} className="text-emerald-700 underline dark:text-emerald-400">
        ＋ 決まりを足す
      </button>
      {rules.length > 0 && <p className="opacity-60">上にある決まりほど先に見ます。溜めている間は、次の行動で必ずその特技を放ちます（封印・混乱で放てないと溜めは消えます）。</p>}
    </>
  );
}
