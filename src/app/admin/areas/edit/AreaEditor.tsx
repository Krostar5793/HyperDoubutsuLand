"use client";

import { NumberInput } from "@/components/NumberInput";
import { useRouter } from "next/navigation";
import type { AreaBossPattern } from "@/lib/game/explore";
import { BossLinesEditor } from "./BossLinesEditor";
import { BossPatternEditor } from "./BossPatternEditor";
import { ChoiceEventsEditor, choiceProblems } from "./ChoiceEventsEditor";
import { useState } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { MonsterImage } from "@/components/MonsterImage";
import { AREA_SCENE_TIMINGS, type AreaSceneTiming } from "@/lib/game/scenes";
import { PARTY_SIZE_LIMIT, sizeOf } from "@/lib/game/size";
import { WEEKDAY_NAMES, formatWeekdays } from "@/lib/game/weekdays";
import { deleteAreaAction, resetChallengeAction, saveAreaAction, type AreaPayload } from "../actions";

type Square = AreaPayload["squares"][number];
type Loot = AreaPayload["loot"][number];
type Species = { id: number; name: string; rank: string | null; image_path: string | null; size: number | null };

const EVENTS = [
  { key: "monster_rate", label: "モンスター", color: "#ef4444" },
  { key: "item_rate", label: "落とし物", color: "#f59e0b" },
  { key: "chest_rate", label: "宝箱", color: "#a16207" },
  { key: "choice_rate", label: "選択イベント", color: "#8b5cf6" },
] as const;
const NOTHING_COLOR = "#d4d4d4";

const rest = (s: Square) => Math.max(0, 100 - s.monster_rate - s.item_rate - s.chest_rate - s.choice_rate);
const pct = (w: number, total: number) => (total > 0 ? `${Math.round((w / total) * 1000) / 10}%` : "-");

/** マス 1 つ分の色の帯（上から モンスター・落とし物・宝箱・選択・何もなし） */
function SquareBar({ s }: { s: Square }) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded">
      {EVENTS.map((e) => (
        <div key={e.key} style={{ flexGrow: s[e.key], backgroundColor: e.color }} />
      ))}
      <div style={{ flexGrow: rest(s), backgroundColor: NOTHING_COLOR }} />
    </div>
  );
}

export function AreaEditor({
  areaId,
  initial,
  species,
  items,
  currencies,
  playingCount,
  scenes,
  skills,
  speciesSkills,
  chapters,
  elements,
  types,
}: {
  areaId: number;
  initial: AreaPayload;
  species: Species[];
  items: { id: number; name: string }[];
  currencies: { code: string; name: string; short_name: string }[];
  playingCount: number;
  /** 選べるシーン（管理画面「シーン」で作る） */
  scenes: { id: number; name: string }[];
  /** ボスに設定できる特技 */
  skills: { id: number; name: string; passive: boolean }[];
  /** 図鑑の特技（ボスの特技の初期値・「図鑑のまま」の表示用） */
  speciesSkills: { species_id: number; slot: number; skill_id: number }[];
  /** ストーリーの章（管理画面「エリア」の一覧で作る） */
  chapters: { id: number; title: string }[];
  /** ボスの怒りで数える攻撃の属性・特技のタイプ */
  elements: { id: number; name: string }[];
  types: { id: number; name: string }[];
}) {
  const router = useRouter();
  const [data, setData] = useState<AreaPayload>(initial);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<number | null>(initial.squares.length ? 0 : null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const edit = (fn: (d: AreaPayload) => AreaPayload) => {
    setData((d) => fn(d));
    setDirty(true);
    setMessage(null);
  };
  const setArea = (patch: Partial<AreaPayload["area"]>) => edit((d) => ({ ...d, area: { ...d.area, ...patch } }));
  const setSquares = (fn: (s: Square[]) => Square[]) => edit((d) => ({ ...d, squares: fn(d.squares) }));
  const speciesById = new Map(species.map((s) => [s.id, s]));

  // ---------------------------------------------------------------- マス
  const sq = selected !== null ? data.squares[selected] : null;
  const setRate = (key: (typeof EVENTS)[number]["key"], value: number) => {
    if (selected === null) return;
    setSquares((list) =>
      list.map((s, i) => {
        if (i !== selected) return s;
        const others = EVENTS.filter((e) => e.key !== key).reduce((sum, e) => sum + s[e.key], 0);
        return { ...s, [key]: Math.max(0, Math.min(100 - others, Math.round(value))) };
      }),
    );
  };
  const addSquare = () => {
    const last = data.squares[data.squares.length - 1] ?? { monster_rate: 50, item_rate: 20, chest_rate: 10, choice_rate: 0 };
    setSquares((list) => [...list, { ...last }]);
    setSelected(data.squares.length);
  };
  const duplicateSquare = () => {
    if (selected === null) return;
    setSquares((list) => [...list.slice(0, selected + 1), { ...list[selected] }, ...list.slice(selected + 1)]);
    setSelected(selected + 1);
  };
  const removeSquare = () => {
    if (selected === null) return;
    setSquares((list) => list.filter((_, i) => i !== selected));
    setSelected(data.squares.length > 1 ? Math.max(0, selected - 1) : null);
  };
  const moveSquare = (from: number, to: number) => {
    if (from === to) return;
    setSquares((list) => {
      const next = [...list];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
    setSelected(to);
  };
  const applyToAll = () => {
    if (!sq || !confirm("このマスの確率を、すべてのマスに当てはめますか？")) return;
    setSquares((list) => list.map(() => ({ ...sq })));
  };

  // ---------------------------------------------------------------- 集計
  const expected = (key: (typeof EVENTS)[number]["key"]) => data.squares.reduce((sum, s) => sum + s[key], 0) / 100;
  const encWeight = data.encounters.reduce((sum, e) => sum + e.weight, 0);
  const lootWeight = (source: Loot["source"]) => data.loot.filter((l) => l.source === source).reduce((s, l) => s + l.weight, 0);

  // ---------------------------------------------------------------- 検証と保存
  const problems: string[] = [];
  if (!data.area.name.trim()) problems.push("エリアの名前を入れてください");
  if (data.area.min_enemies > data.area.max_enemies) problems.push("敵の数: 最小が最大より大きくなっています");
  // ダメージチャレンジは、マスなしでいきなりボス戦にしてもよい
  const challenge = data.area.kind === "event" && data.area.challenge_turns != null;
  if (data.squares.length === 0 && !challenge) problems.push("マスが 1 つもありません");
  if (challenge && data.bosses.length === 0) problems.push("ダメージチャレンジ: ボス（的）を登録してください");
  if (data.squares.some((s) => s.monster_rate > 0) && data.encounters.length === 0) problems.push("モンスターが出るマスがありますが、出現するモンスターが登録されていません");
  if (data.encounters.some((e) => e.min_level > e.max_level)) problems.push("出現モンスター: レベルの最小が最大より大きいものがあります");
  const bossSize = data.bosses.reduce((sum, b) => sum + sizeOf(speciesById.get(b.species_id) ?? {}), 0);
  if (bossSize > PARTY_SIZE_LIMIT) problems.push(`ボス: サイズの合計が ${bossSize} です（プレイヤーと同じく ${PARTY_SIZE_LIMIT} まで）`);
  if (data.loot.some((l) => l.min_quantity > l.max_quantity)) problems.push("落とし物・宝箱: 個数の最小が最大より大きいものがあります");
  if (data.loot.some((l) => !l.item_id && !l.currency_code)) problems.push("落とし物・宝箱: 中身が選ばれていないものがあります");
  if (data.squares.some((s) => s.item_rate > 0) && lootWeight("field") === 0) problems.push("落とし物のマスがありますが、落とし物の候補がありません");
  if (data.squares.some((s) => s.chest_rate > 0) && lootWeight("chest") === 0) problems.push("宝箱のマスがありますが、宝箱の中身の候補がありません");
  if (data.choice) problems.push(...choiceProblems(data.choice, data.squares.some((s) => s.choice_rate > 0)));

  const save = async () => {
    setBusy(true);
    const res = await saveAreaAction(areaId, data);
    setBusy(false);
    if (res.error) setMessage({ text: res.error, error: true });
    else {
      setDirty(false);
      setMessage({ text: "保存しました" });
    }
  };

  const remove = async () => {
    if (!confirm(`「${data.area.name}」を削除します。元に戻せません。よろしいですか？`)) return;
    const res = await deleteAreaAction(areaId);
    if (res.error) setMessage({ text: res.error, error: true });
    else router.replace("/admin/areas");
  };

  const input = "rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20";
  const num = (value: number, onChange: (v: number) => void, w = "w-20", min = 0) => (
    <NumberInput min={min} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} className={`${input} ${w}`} />
  );

  return (
    <div className="min-h-screen bg-neutral-100 text-sm text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="areas" />
        <span className="mx-2 h-6 w-px bg-black/10 dark:bg-white/15" />
        <h1 className="text-base font-bold">{data.area.name || "（名前なし）"}</h1>
        {dirty && <span className="text-xs text-amber-600">● 未保存</span>}
        <div className="ml-auto flex items-center gap-2">
          {message && <span className={message.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}>{message.text}</span>}
          <button onClick={remove} className="rounded border border-red-500 px-3 py-1 text-red-600">
            削除
          </button>
          <button
            disabled={busy || !dirty || problems.length > 0}
            onClick={save}
            className="rounded bg-emerald-600 px-4 py-1 font-semibold text-white disabled:opacity-40"
          >
            保存
          </button>
        </div>
      </header>

      <div className="grid grid-cols-[300px_1fr] gap-4 p-4">
        {/* ---------------- エリアの設定 ---------------- */}
        <aside className="space-y-3 self-start rounded-xl bg-white p-4 dark:bg-neutral-950">
          <h2 className="font-bold">エリアの設定</h2>
          <label className="block space-y-1">
            <span className="text-xs opacity-70">名前</span>
            <input value={data.area.name} onChange={(e) => setArea({ name: e.target.value })} className={`${input} w-full`} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs opacity-70">説明</span>
            <textarea rows={3} value={data.area.description} onChange={(e) => setArea({ description: e.target.value })} className={`${input} w-full`} />
          </label>
          <div className="space-y-1">
            <span className="text-xs opacity-70">通常戦闘の敵の数</span>
            <div className="flex items-center gap-2">
              {num(data.area.min_enemies, (v) => setArea({ min_enemies: Math.min(4, Math.max(1, v)) }), "w-16", 1)}〜
              {num(data.area.max_enemies, (v) => setArea({ max_enemies: Math.min(4, Math.max(1, v)) }), "w-16", 1)}体
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs opacity-70">クリア報酬</span>
            <div className="flex items-center gap-2">
              {num(data.area.clear_amount, (v) => setArea({ clear_amount: v }), "w-28")}
              <select value={data.area.clear_currency_code} onChange={(e) => setArea({ clear_currency_code: e.target.value })} className={input}>
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}（{c.short_name}）
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs opacity-70">探索の種類（探索の画面で、どちらを選んだときに出すか。カードの色も変わる）</span>
            <select
              value={data.area.kind}
              onChange={(e) => setArea({ kind: e.target.value === "event" ? "event" : "story" })}
              className="w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
            >
              <option value="story">ストーリー探索（青）</option>
              <option value="event">イベント探索（オレンジ）</option>
            </select>
          </label>
          {data.area.kind === "story" ? (
            <label className="block space-y-1">
              <span className="text-xs opacity-70">章（探索の画面で、章ごとにまとめて表示する。章はエリアの一覧で作る）</span>
              <select
                value={data.area.chapter_id ?? ""}
                onChange={(e) => setArea({ chapter_id: e.target.value ? Number(e.target.value) : null })}
                className="w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
              >
                <option value="">章なし</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="space-y-1">
              <span className="text-xs opacity-70">挑戦できる曜日（曜日クエスト。日本時間の朝 6 時に切り替わる。どれも選ばなければ毎日）</span>
              <div className="flex flex-wrap gap-1">
                {WEEKDAY_NAMES.map((name, d) => {
                  const on = data.area.weekdays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setArea({ weekdays: on ? data.area.weekdays.filter((x) => x !== d) : [...data.area.weekdays, d].sort((a, b) => a - b) })}
                      className={`h-8 w-8 rounded-full border text-sm ${on ? "border-violet-600 bg-violet-600 font-bold text-white" : `border-black/20 dark:border-white/20 ${d === 0 ? "text-red-600" : d === 6 ? "text-blue-600" : ""}`}`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs opacity-70">
                {data.area.weekdays.length === 0 ? "毎日挑戦できます" : `${formatWeekdays(data.area.weekdays)}曜日だけ挑戦できます（途中の探索は日付が変わっても続けられます）`}
              </p>
              <ChallengeSettings areaId={areaId} turns={data.area.challenge_turns} onChange={(v) => setArea({ challenge_turns: v })} />
            </div>
          )}
          <label className="block space-y-1">
            <span className="text-xs opacity-70">一覧の並び順（小さいほど上）</span>
            {num(data.area.sort_order, (v) => setArea({ sort_order: v }))}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={data.area.is_active} onChange={(e) => setArea({ is_active: e.target.checked })} />
            探索できる（エリア一覧に出す）
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={data.area.is_tutorial} onChange={(e) => setArea({ is_tutorial: e.target.checked })} />
            チュートリアル用のエリア（1 つだけ）
          </label>
          {playingCount > 0 && (
            <p className="rounded bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              今このエリアを探索中のプレイヤーが {playingCount} 人います。マスを減らすと、その探索ではすぐにボス戦になることがあります。
            </p>
          )}

          <div className="space-y-1 border-t border-black/10 pt-3 dark:border-white/15">
            <h3 className="font-bold">1 回の探索の目安</h3>
            <div>マス: {data.squares.length} ＋ ボス{data.bosses.length ? "" : "なし"}</div>
            {EVENTS.map((e) => (
              <div key={e.key} className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: e.color }} />
                {e.label}: 約 {expected(e.key).toFixed(1)} 回
              </div>
            ))}
          </div>

          {problems.length > 0 && (
            <ul className="space-y-1 rounded bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
              {problems.map((p) => (
                <li key={p}>・{p}</li>
              ))}
            </ul>
          )}
        </aside>

        <main className="min-w-0 space-y-4">
          {/* ---------------- マス ---------------- */}
          <section className="rounded-xl bg-white p-4 dark:bg-neutral-950">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <h2 className="font-bold">マス</h2>
              <span className="text-xs opacity-70">クリックで選択、ドラッグで並べ替え。色の帯は、そのマスで起こることの確率です。</span>
              <span className="ml-auto flex flex-wrap gap-2 text-xs">
                {[...EVENTS, { key: "nothing", label: "何もなし", color: NOTHING_COLOR }].map((e) => (
                  <span key={e.key} className="flex items-center gap-1">
                    <span className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: e.color }} />
                    {e.label}
                  </span>
                ))}
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {data.squares.map((s, i) => (
                <button
                  key={i}
                  draggable
                  onDragStart={() => setDragFrom(i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragFrom !== null) moveSquare(dragFrom, i);
                    setDragFrom(null);
                  }}
                  onClick={() => setSelected(i)}
                  className={`flex w-16 shrink-0 cursor-grab flex-col items-center gap-1 rounded-lg p-1 ${
                    selected === i ? "bg-emerald-100 ring-2 ring-emerald-500 dark:bg-emerald-950" : "hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                  title={`${i + 1} マス目`}
                >
                  <span className="text-xs font-semibold">{i + 1}</span>
                  <div className="h-20 w-10">
                    <SquareBar s={s} />
                  </div>
                </button>
              ))}
              <button onClick={addSquare} className="flex w-16 shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-black/20 text-xs dark:border-white/20">
                ＋<br />追加
              </button>
              <div className="flex w-20 shrink-0 flex-col items-center justify-center rounded-lg bg-neutral-800 p-1 text-xs text-white">
                <span className="font-bold">ボス</span>
                <span>{data.bosses.length ? `${data.bosses.length} 体` : "なし"}</span>
              </div>
            </div>

            {sq && selected !== null && (
              <div className="mt-3 grid grid-cols-[1fr_auto] gap-4 rounded-lg bg-black/[0.03] p-3 dark:bg-white/5">
                <div className="space-y-2">
                  <div className="font-semibold">{selected + 1} マス目の確率</div>
                  {EVENTS.map((e) => (
                    <label key={e.key} className="flex items-center gap-3">
                      <span className="w-24 shrink-0">
                        <span className="mr-1 inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: e.color }} />
                        {e.label}
                      </span>
                      <input type="range" min={0} max={100} value={sq[e.key]} onChange={(ev) => setRate(e.key, Number(ev.target.value))} className="flex-1" />
                      {num(sq[e.key], (v) => setRate(e.key, v), "w-16")}%
                    </label>
                  ))}
                  <div className="flex items-center gap-3 opacity-70">
                    <span className="w-24 shrink-0">
                      <span className="mr-1 inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: NOTHING_COLOR }} />
                      何もなし
                    </span>
                    <span>{rest(sq)}%（残り）</span>
                  </div>
                  {sq.choice_rate > 0 && <p className="text-xs text-violet-700 dark:text-violet-300">※ 選択イベントは内容が決まるまで「何も起きない」扱いです。</p>}
                </div>
                <div className="flex flex-col gap-2">
                  <button onClick={() => selected > 0 && moveSquare(selected, selected - 1)} className="rounded border px-3 py-1">
                    ← 前へ
                  </button>
                  <button onClick={() => selected < data.squares.length - 1 && moveSquare(selected, selected + 1)} className="rounded border px-3 py-1">
                    後ろへ →
                  </button>
                  <button onClick={duplicateSquare} className="rounded border px-3 py-1">
                    複製
                  </button>
                  <button onClick={applyToAll} className="rounded border px-3 py-1">
                    全マスに適用
                  </button>
                  <button onClick={removeSquare} className="rounded border border-red-500 px-3 py-1 text-red-600">
                    削除
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* ---------------- 出現するモンスター ---------------- */}
          <section className="rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="mb-2 font-bold">出現するモンスター</h2>
            <p className="mb-2 text-xs opacity-70">
              敵のサイズの合計は、プレイヤーのバトルメンバーと同じく {PARTY_SIZE_LIMIT} までです。合計が {PARTY_SIZE_LIMIT} を超えるモンスターは選ばれず、収まるモンスターがなければ敵の数はそこまでになります。
            </p>
            <table className="w-full">
              <thead className="text-left text-xs opacity-70">
                <tr>
                  <th className="py-1">モンスター</th>
                  <th>出やすさ（比率）</th>
                  <th>確率</th>
                  <th>レベル</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.encounters.map((e, i) => {
                  const sp = speciesById.get(e.species_id);
                  const set = (patch: Partial<typeof e>) =>
                    edit((d) => ({ ...d, encounters: d.encounters.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
                  return (
                    <tr key={i} className="border-t border-black/5 dark:border-white/10">
                      <td className="py-1">
                        <div className="flex items-center gap-2">
                          <MonsterImage imagePath={sp?.image_path ?? null} name={sp?.name ?? "?"} size={32} />
                          <select value={e.species_id} onChange={(ev) => set({ species_id: Number(ev.target.value) })} className={input}>
                            {species.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}（{s.rank ?? "-"}{sizeOf(s) > 1 ? ` / サイズ${sizeOf(s)}` : ""}）
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td>{num(e.weight, (v) => set({ weight: Math.max(0.1, v) }))}</td>
                      <td className="tabular-nums">{pct(e.weight, encWeight)}</td>
                      <td>
                        {num(e.min_level, (v) => set({ min_level: Math.max(1, Math.min(99, v)) }), "w-16", 1)}〜
                        {num(e.max_level, (v) => set({ max_level: Math.max(1, Math.min(99, v)) }), "w-16", 1)}
                      </td>
                      <td className="text-right">
                        <button onClick={() => edit((d) => ({ ...d, encounters: d.encounters.filter((_, j) => j !== i) }))} className="text-red-600 underline">
                          削除
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button
              disabled={species.length === 0}
              onClick={() => edit((d) => ({ ...d, encounters: [...d.encounters, { species_id: species[0].id, weight: 1, min_level: 1, max_level: 1 }] }))}
              className="mt-2 rounded border px-3 py-1"
            >
              ＋ モンスターを追加
            </button>
          </section>

          {/* ---------------- 落とし物・宝箱 ---------------- */}
          {(["field", "chest"] as const).map((source) => {
            const rows = data.loot.map((l, i) => ({ l, i })).filter(({ l }) => l.source === source);
            const total = lootWeight(source);
            const setLoot = (i: number, patch: Partial<Loot>) =>
              edit((d) => ({ ...d, loot: d.loot.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
            return (
              <section key={source} className="rounded-xl bg-white p-4 dark:bg-neutral-950">
                <h2 className="mb-2 font-bold">{source === "field" ? "落とし物の候補" : "宝箱の中身の候補"}</h2>
                <table className="w-full">
                  <thead className="text-left text-xs opacity-70">
                    <tr>
                      <th className="py-1">中身</th>
                      <th>出やすさ（比率）</th>
                      <th>確率</th>
                      <th>個数・額</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ l, i }) => (
                      <tr key={i} className="border-t border-black/5 dark:border-white/10">
                        <td className="py-1">
                          <select
                            value={l.item_id ? `item:${l.item_id}` : l.currency_code ? `cur:${l.currency_code}` : ""}
                            onChange={(ev) => {
                              const [kind, v] = ev.target.value.split(":");
                              setLoot(i, kind === "item" ? { item_id: Number(v), currency_code: null } : { item_id: null, currency_code: v });
                            }}
                            className={input}
                          >
                            <option value="">選んでください</option>
                            <optgroup label="アイテム">
                              {items.map((it) => (
                                <option key={it.id} value={`item:${it.id}`}>
                                  {it.name}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="通貨">
                              {currencies.map((c) => (
                                <option key={c.code} value={`cur:${c.code}`}>
                                  {c.name}（{c.short_name}）
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </td>
                        <td>{num(l.weight, (v) => setLoot(i, { weight: Math.max(0.1, v) }))}</td>
                        <td className="tabular-nums">{pct(l.weight, total)}</td>
                        <td>
                          {num(l.min_quantity, (v) => setLoot(i, { min_quantity: Math.max(1, v) }), "w-20", 1)}〜
                          {num(l.max_quantity, (v) => setLoot(i, { max_quantity: Math.max(1, v) }), "w-20", 1)}
                        </td>
                        <td className="text-right">
                          <button onClick={() => edit((d) => ({ ...d, loot: d.loot.filter((_, j) => j !== i) }))} className="text-red-600 underline">
                            削除
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button
                  onClick={() =>
                    edit((d) => ({
                      ...d,
                      loot: [...d.loot, { source, item_id: items[0]?.id ?? null, currency_code: items[0] ? null : "perica", weight: 1, min_quantity: 1, max_quantity: 1 }],
                    }))
                  }
                  className="mt-2 rounded border px-3 py-1"
                >
                  ＋ 候補を追加
                </button>
              </section>
            );
          })}

          {/* ---------------- 選択イベント ---------------- */}
          {data.choice && (
            <ChoiceEventsEditor
              value={data.choice}
              onChange={(fn) => edit((d) => ({ ...d, choice: fn(d.choice!) }))}
              species={species}
              items={items}
              currencies={currencies}
            />
          )}

          {/* ---------------- シーン ---------------- */}
          <section className="rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="mb-1 font-bold">シーン（テキストと立ち絵）</h2>
            <p className="mb-2 text-xs opacity-70">
              探索の途中で会話を出します。シーンは管理画面の「シーン」で作ります。「マスに着いたとき」はそのマスのできごとの前に出ます。同じ探索の中では 1 回だけ出ます。
            </p>
            {scenes.length === 0 ? (
              <p className="text-sm opacity-60">まだシーンがありません（「シーン」の画面で作れます）</p>
            ) : (
              <>
                <ul className="space-y-1 text-sm">
                  {(data.scenes ?? []).map((x, i) => {
                    const set = (patch: Partial<typeof x>) =>
                      edit((d) => ({ ...d, scenes: (d.scenes ?? []).map((y, j) => (j === i ? { ...y, ...patch } : y)) }));
                    return (
                      <li key={i} className="flex flex-wrap items-center gap-2">
                        <select
                          value={x.timing}
                          onChange={(ev) => {
                            const timing = ev.target.value as AreaSceneTiming;
                            set({ timing, position: timing === "square" ? (x.position ?? 1) : null });
                          }}
                          className={input}
                        >
                          {Object.entries(AREA_SCENE_TIMINGS).map(([k, v]) => (
                            <option key={k} value={k}>{v}</option>
                          ))}
                        </select>
                        {x.timing === "square" && (
                          <span className="flex items-center gap-1">
                            {num(x.position ?? 1, (v) => set({ position: Math.max(1, Math.min(data.squares.length || 1, v)) }), "w-16", 1)}
                            マス目
                          </span>
                        )}
                        <select value={x.scene_id} onChange={(ev) => set({ scene_id: Number(ev.target.value) })} className={`${input} min-w-0 flex-1`}>
                          {scenes.map((sc) => (
                            <option key={sc.id} value={sc.id}>{sc.name}</option>
                          ))}
                        </select>
                        <label className="flex items-center gap-1">
                          <input type="checkbox" checked={x.once} onChange={(ev) => set({ once: ev.target.checked })} />
                          最初の 1 回だけ
                        </label>
                        <button onClick={() => edit((d) => ({ ...d, scenes: (d.scenes ?? []).filter((_, j) => j !== i) }))} className="text-red-600 underline">
                          削除
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <button
                  onClick={() => edit((d) => ({ ...d, scenes: [...(d.scenes ?? []), { timing: "start", position: null, scene_id: scenes[0].id, once: true }] }))}
                  className="mt-2 rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
                >
                  ＋ シーンを足す
                </button>
              </>
            )}
          </section>

          {/* ---------------- ボス ---------------- */}
          <section className="rounded-xl bg-white p-4 dark:bg-neutral-950">
            <h2 className="mb-2 font-bold">
              ボス（最大 4 体。仲間にはならない）
              <span className={`ml-2 text-xs font-normal ${bossSize > PARTY_SIZE_LIMIT ? "text-red-600" : "opacity-70"}`}>
                サイズ {bossSize} / {PARTY_SIZE_LIMIT}
              </span>
            </h2>
            <p className="mb-2 text-xs opacity-70">「特技をボス専用にする」と、図鑑の特技の代わりにここで選んだ特技（パッシブ特技も。使用枠の制限なし）を使います。</p>
            <div className="flex flex-wrap gap-3">
              {data.bosses.map((b, i) => {
                const sp = speciesById.get(b.species_id);
                const set = (patch: Partial<typeof b>) => edit((d) => ({ ...d, bosses: d.bosses.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
                return (
                  <div key={i} className="flex items-center gap-2 rounded-lg border border-black/10 p-2 dark:border-white/15">
                    <MonsterImage imagePath={sp?.image_path ?? null} name={sp?.name ?? "?"} size={48} />
                    <div className="space-y-1">
                      <select value={b.species_id} onChange={(ev) => set({ species_id: Number(ev.target.value) })} className={input}>
                        {species.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}（{s.rank ?? "-"}{sizeOf(s) > 1 ? ` / サイズ${sizeOf(s)}` : ""}）
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1">
                        Lv {num(b.level, (v) => set({ level: Math.max(1, Math.min(99, v)) }), "w-16", 1)}
                        <button onClick={() => edit((d) => ({ ...d, bosses: removeBoss(d.bosses, i) }))} className="ml-2 text-red-600 underline">
                          削除
                        </button>
                      </div>
                      {/* ボスの特技（空なら図鑑の特技） */}
                      <div className="max-w-xs space-y-1 text-xs">
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={!!b.skill_ids}
                            onChange={(ev) =>
                              set({
                                skill_ids: ev.target.checked
                                  ? speciesSkills.filter((x) => x.species_id === b.species_id).map((x) => x.skill_id)
                                  : null,
                              })
                            }
                          />
                          特技をボス専用にする
                        </label>
                        {b.skill_ids ? (
                          <>
                            <ul className="flex flex-wrap gap-1">
                              {b.skill_ids.map((id, k) => {
                                const sk = skills.find((x) => x.id === id);
                                return (
                                  <li key={`${id}-${k}`} className="flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                                    {sk?.passive && <span className="text-violet-600 dark:text-violet-300">P</span>}
                                    {sk?.name ?? `#${id}`}
                                    <button onClick={() => set({ skill_ids: b.skill_ids!.filter((_, j) => j !== k) })} className="text-red-600" aria-label="外す">
                                      ×
                                    </button>
                                  </li>
                                );
                              })}
                              {b.skill_ids.length === 0 && <li className="opacity-60">特技なし（「戦う」だけ）</li>}
                            </ul>
                            <select
                              value=""
                              onChange={(ev) => ev.target.value && set({ skill_ids: [...b.skill_ids!, Number(ev.target.value)] })}
                              className={input}
                            >
                              <option value="">＋ 特技を足す</option>
                              {skills
                                .filter((k) => !b.skill_ids!.includes(k.id))
                                .map((k) => (
                                  <option key={k.id} value={k.id}>
                                    {k.passive ? "（パッシブ）" : ""}
                                    {k.name}
                                  </option>
                                ))}
                            </select>
                          </>
                        ) : (
                          <p className="opacity-60">
                            図鑑の特技:{" "}
                            {speciesSkills
                              .filter((x) => x.species_id === b.species_id)
                              .map((x) => skills.find((k) => k.id === x.skill_id)?.name ?? `#${x.skill_id}`)
                              .join("・") || "なし"}
                          </p>
                        )}
                      </div>
                      <BossLinesEditor lines={b.lines ?? []} onChange={(lines) => set({ lines })} />
                      <BossPatternEditor
                        pattern={b.pattern}
                        skills={skills}
                        elements={elements}
                        types={types}
                        others={data.bosses.flatMap((o, j) => (j === i ? [] : [{ slot: j + 1, name: speciesById.get(o.species_id)?.name ?? "?" }]))}
                        onChange={(pattern) => set({ pattern })}
                      />
                    </div>
                  </div>
                );
              })}
              {data.bosses.length < 4 && (
                <button
                  disabled={species.length === 0}
                  onClick={() => edit((d) => ({ ...d, bosses: [...d.bosses, { species_id: species[0].id, level: 5 }] }))}
                  className="rounded-lg border-2 border-dashed border-black/20 px-4 py-2 dark:border-white/20"
                >
                  ＋ ボスを追加
                </button>
              )}
            </div>
            {data.bosses.length === 0 && <p className="mt-2 text-xs opacity-70">ボスがいなければ、最後のマスを進んだところでクリアになります。</p>}
          </section>
        </main>
      </div>
    </div>
  );
}

/** ダメージチャレンジの設定（イベント探索だけ）: ターン数と、ランキングのリセット */
function ChallengeSettings({ areaId, turns, onChange }: { areaId: number; turns: number | null; onChange: (v: number | null) => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const reset = async () => {
    if (!confirm("このエリアのランキング（全員の記録）を消します。元に戻せません。よろしいですか？")) return;
    const res = await resetChallengeAction(areaId);
    setMessage(res.error ?? `${res.count ?? 0} 件の記録を消しました`);
  };
  return (
    <div className="mt-2 space-y-1 rounded border border-rose-300 p-2 dark:border-rose-800">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={turns != null} onChange={(e) => onChange(e.target.checked ? 10 : null)} />
        <span className="font-semibold">ダメージチャレンジにする</span>
      </label>
      {turns != null && (
        <>
          <label className="flex items-center gap-2">
            <span className="text-xs opacity-70">ターン数（1〜99）</span>
            <NumberInput
              min={1}
              max={99}
              value={turns}
              onChange={(e) => onChange(Math.min(99, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
              className="w-20 rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
            />
          </label>
          <p className="text-xs opacity-70">
            ボス戦が、HP の減らない的に {turns} ターンでどれだけダメージを与えられるかの勝負になります。ターンが終わるとクリア（全滅すると失敗）で、どちらでも与えたダメージを記録し、ランキングに載ります（各プレイヤーの最高記録）。探索スキップはできません。
          </p>
        </>
      )}
      <div className="flex items-center gap-2">
        <a href={`/explore/ranking?area=${areaId}`} target="_blank" rel="noreferrer" className="text-xs underline">
          ランキングを見る
        </a>
        <button type="button" onClick={reset} className="rounded border border-red-500 px-2 py-0.5 text-xs text-red-600">
          ランキングを消す
        </button>
        {message && <span className="text-xs">{message}</span>}
      </div>
    </div>
  );
}

/** ボスを外す。核の守りで選んでいる枠も、並びが詰まるのに合わせて直す（外したボスは核から外す） */
function removeBoss<B extends { pattern?: AreaBossPattern | null }>(bosses: B[], i: number): B[] {
  const removed = i + 1;
  return bosses
    .filter((_, j) => j !== i)
    .map((b) => {
      const sh = b.pattern?.shield;
      if (!sh) return b;
      const slots = sh.slots.filter((n) => n !== removed).map((n) => (n > removed ? n - 1 : n));
      return { ...b, pattern: { ...b.pattern, shield: { ...sh, slots } } };
    });
}
