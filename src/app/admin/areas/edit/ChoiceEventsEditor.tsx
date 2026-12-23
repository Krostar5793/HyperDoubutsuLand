"use client";

import { NumberInput } from "@/components/NumberInput";
import { MonsterImage } from "@/components/MonsterImage";
import { ROUTE_EVENT_KINDS, type RouteEventKind } from "@/lib/game/explore";
import { PARTY_SIZE_LIMIT, sizeOf } from "@/lib/game/size";
import type { ChoiceLoot, ChoicePayload } from "../actions";
import { FISH_DIFFICULTY_NAMES } from "@/lib/game/fishing";

type Species = { id: number; name: string; rank: string | null; image_path: string | null; size: number | null };
type LootKind = ChoiceLoot["kind"];
type Currency = { code: string; name: string; short_name: string };

export const ROUTE_EVENT_NAMES: Record<RouteEventKind, string> = {
  special_chest: "特別な宝箱",
  monster_house: "モンスターハウス",
  fishing: "釣り",
  gathering: "採取",
};

/** 道ごとの候補（釣り・採取） */
const ROUTE_LOOT: { kind: "fishing" | "gathering"; title: string }[] = [
  { kind: "fishing", title: "この道で釣れるもの（何がかかるかは出やすさで決まり、ミニゲームで釣り上げると手に入ります）" },
  { kind: "gathering", title: "この道で採取できるもの" },
];

const pct = (w: number, total: number) => (total > 0 ? `${Math.round((w / total) * 1000) / 10}%` : "-");

/** 選択イベントの設定に足りないもの（保存できない理由） */
export function choiceProblems(choice: ChoicePayload, hasChoiceSquares: boolean): string[] {
  const problems: string[] = [];
  const usable = choice.routes.filter((r) => r.events.length > 0);
  if (hasChoiceSquares && usable.length === 0) problems.push("選択イベントのマスがありますが、イベント候補のある道がありません");
  if (choice.routes.some((r) => !r.name.trim())) problems.push("選択イベント: 名前のない道があります");
  const used = new Set(choice.routes.flatMap((r) => r.events.map((e) => e.kind)));
  if (used.has("monster_house") && choice.encounters.length === 0) problems.push("選択イベント: モンスターハウスの敵が登録されていません");
  if ((used.has("special_chest") || used.has("monster_house")) && choice.loot.length === 0) problems.push("選択イベント: 特別な宝箱の中身の候補がありません");
  for (const r of choice.routes) {
    for (const { kind, label } of [
      { kind: "fishing", label: "釣れるもの" },
      { kind: "gathering", label: "採取できるもの" },
    ] as const) {
      if (r.events.some((e) => e.kind === kind) && !r.loot.some((l) => l.kind === kind)) problems.push(`選択イベント: 道「${r.name}」の${label}がありません`);
    }
  }
  if (choice.encounters.some((e) => e.min_level > e.max_level)) problems.push("モンスターハウス: レベルの最小が最大より大きいものがあります");
  const allLoot = [...choice.loot, ...choice.routes.flatMap((r) => r.loot)];
  if (allLoot.some((l) => l.min_quantity > l.max_quantity)) problems.push("選択イベント: 個数の最小が最大より大きい候補があります");
  if (allLoot.some((l) => !l.item_id && !l.currency_code)) problems.push("選択イベント: 中身が選ばれていない候補があります");
  return problems;
}

/** 選択イベント（分かれ道）の設定: 道とイベント候補・モンスターハウスの敵・特別な宝箱 / 釣り / 採取の中身 */
export function ChoiceEventsEditor({
  value,
  onChange,
  species,
  items,
  currencies,
}: {
  value: ChoicePayload;
  onChange: (fn: (c: ChoicePayload) => ChoicePayload) => void;
  species: Species[];
  items: { id: number; name: string }[];
  currencies: { code: string; name: string; short_name: string }[];
}) {
  const input = "rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20";
  const num = (v: number, set: (n: number) => void, w = "w-20", min = 0) => (
    <NumberInput min={min} value={v} onChange={(e) => set(Number(e.target.value) || 0)} className={`${input} ${w}`} />
  );
  const speciesById = new Map(species.map((s) => [s.id, s]));
  const setRoute = (i: number, patch: Partial<ChoicePayload["routes"][number]>) =>
    onChange((c) => ({ ...c, routes: c.routes.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const moveRoute = (i: number, d: number) =>
    onChange((c) => {
      const next = [...c.routes];
      const j = i + d;
      if (j < 0 || j >= next.length) return c;
      [next[i], next[j]] = [next[j], next[i]];
      return { ...c, routes: next };
    });
  const encWeight = value.encounters.reduce((s, e) => s + e.weight, 0);
  const minHouseSize = value.encounters.length ? Math.min(...value.encounters.map((e) => sizeOf(speciesById.get(e.species_id) ?? {}))) : 0;

  return (
    <section className="space-y-4 rounded-xl border-2 border-violet-300 bg-white p-4 dark:border-violet-800 dark:bg-neutral-950">
      <div>
        <h2 className="font-bold">選択イベント（分かれ道）</h2>
        <p className="text-xs opacity-70">
          選択イベントのマスに着くと、下の道から「一度に見せる道の数」だけ選んで見せます。プレイヤーが選んだ道の「イベント候補」から、出やすさの比率でイベントが 1 つ決まります。探索スキップでは、見せた道からランダムに選びます。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          一度に見せる道の数
          <select
            value={value.settings.route_choices}
            onChange={(e) => onChange((c) => ({ ...c, settings: { ...c.settings, route_choices: Number(e.target.value) } }))}
            className={input}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} 本
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          採取で何も取れない確率
          {num(value.settings.gathering_miss_rate, (v) => onChange((c) => ({ ...c, settings: { ...c.settings, gathering_miss_rate: Math.min(100, Math.max(0, v)) } })), "w-16")}%
        </label>
      </div>

      {/* ---------------- 道 ---------------- */}
      <div className="space-y-2">
        <h3 className="font-semibold">道</h3>
        {value.routes.length === 0 && <p className="text-xs opacity-60">まだ道がありません。選択イベントのマスは「何も起きない」になります。</p>}
        {value.routes.map((r, i) => {
          const total = r.events.reduce((s, e) => s + e.weight, 0);
          return (
            <div key={i} className="space-y-2 rounded-lg border border-black/10 p-3 dark:border-white/15">
              <div className="flex flex-wrap items-center gap-2">
                <input value={r.name} placeholder="道の名前（例: 川沿いの道）" onChange={(e) => setRoute(i, { name: e.target.value })} className={`${input} w-56 font-semibold`} />
                <input value={r.description} placeholder="説明（選ぶときに出る。なくてもよい）" onChange={(e) => setRoute(i, { description: e.target.value })} className={`${input} min-w-0 flex-1`} />
                <button onClick={() => moveRoute(i, -1)} disabled={i === 0} className="rounded border px-2 py-1 disabled:opacity-30">↑</button>
                <button onClick={() => moveRoute(i, 1)} disabled={i === value.routes.length - 1} className="rounded border px-2 py-1 disabled:opacity-30">↓</button>
                <button onClick={() => onChange((c) => ({ ...c, routes: c.routes.filter((_, j) => j !== i) }))} className="text-red-600 underline">
                  削除
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs opacity-70">イベント候補:</span>
                {r.events.map((e, k) => (
                  <span key={k} className="flex items-center gap-1 rounded bg-violet-50 px-2 py-1 dark:bg-violet-950/50">
                    <select
                      value={e.kind}
                      onChange={(ev) => setRoute(i, { events: r.events.map((x, j) => (j === k ? { ...x, kind: ev.target.value as RouteEventKind } : x)) })}
                      className={input}
                    >
                      {ROUTE_EVENT_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {ROUTE_EVENT_NAMES[kind]}
                        </option>
                      ))}
                    </select>
                    {num(e.weight, (v) => setRoute(i, { events: r.events.map((x, j) => (j === k ? { ...x, weight: Math.max(0.1, v) } : x)) }), "w-16")}
                    <span className="w-12 text-xs tabular-nums">{pct(e.weight, total)}</span>
                    <button onClick={() => setRoute(i, { events: r.events.filter((_, j) => j !== k) })} className="text-red-600" aria-label="候補を削除">
                      ×
                    </button>
                  </span>
                ))}
                <button
                  onClick={() => setRoute(i, { events: [...r.events, { kind: ROUTE_EVENT_KINDS.find((k) => !r.events.some((e) => e.kind === k)) ?? "gathering", weight: 1 }] })}
                  className="rounded border px-2 py-1 text-xs"
                >
                  ＋ 候補
                </button>
              </div>
              {ROUTE_LOOT.filter(({ kind }) => r.events.some((e) => e.kind === kind)).map(({ kind, title }) => (
                <div key={kind} className="rounded bg-black/[0.03] p-2 dark:bg-white/5">
                  <p className="text-xs font-semibold">{title}</p>
                  <LootTable
                    kind={kind}
                    list={r.loot}
                    setList={(fn) => setRoute(i, { loot: fn(r.loot) })}
                    items={items}
                    currencies={currencies}
                  />
                </div>
              ))}
              {r.loot.some((l) => !r.events.some((e) => e.kind === l.kind)) && (
                <p className="text-xs text-amber-700 dark:text-amber-400">イベント候補にない釣り・採取の候補は使われません（保存すると消えます）</p>
              )}
            </div>
          );
        })}
        <button
          onClick={() => onChange((c) => ({ ...c, routes: [...c.routes, { name: `道 ${c.routes.length + 1}`, description: "", events: [{ kind: "gathering", weight: 1 }], loot: [] }] }))}
          className="rounded border px-3 py-1"
        >
          ＋ 道を追加
        </button>
      </div>

      {/* ---------------- モンスターハウスの敵 ---------------- */}
      <div className="space-y-2">
        <h3 className="font-semibold">モンスターハウスの敵</h3>
        <p className="text-xs opacity-70">
          サイズの合計が {PARTY_SIZE_LIMIT} になるまで（最大 {PARTY_SIZE_LIMIT} 体）、出やすさの比率で選んで詰めます。勝つと特別な宝箱が手に入ります（仲間になる判定・経験値はふつうの戦闘と同じ）。
          {minHouseSize > 1 && ` いちばん小さいモンスターのサイズが ${minHouseSize} なので、敵は ${Math.floor(PARTY_SIZE_LIMIT / minHouseSize)} 体以下になります。`}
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
            {value.encounters.map((e, i) => {
              const sp = speciesById.get(e.species_id);
              const set = (patch: Partial<typeof e>) => onChange((c) => ({ ...c, encounters: c.encounters.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
              return (
                <tr key={i} className="border-t border-black/5 dark:border-white/10">
                  <td className="py-1">
                    <div className="flex items-center gap-2">
                      <MonsterImage imagePath={sp?.image_path ?? null} name={sp?.name ?? "?"} size={32} />
                      <select value={e.species_id} onChange={(ev) => set({ species_id: Number(ev.target.value) })} className={input}>
                        {species.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}（{s.rank ?? "-"}
                            {sizeOf(s) > 1 ? ` / サイズ${sizeOf(s)}` : ""}）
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
                    <button onClick={() => onChange((c) => ({ ...c, encounters: c.encounters.filter((_, j) => j !== i) }))} className="text-red-600 underline">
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
          onClick={() => onChange((c) => ({ ...c, encounters: [...c.encounters, { species_id: species[0].id, weight: 1, min_level: 1, max_level: 1 }] }))}
          className="rounded border px-3 py-1"
        >
          ＋ モンスターを追加
        </button>
      </div>

      {/* ---------------- 特別な宝箱の中身 ---------------- */}
      <div className="space-y-2">
        <h3 className="font-semibold">特別な宝箱の中身の候補</h3>
        <p className="text-xs opacity-70">
          「特別な宝箱」と、モンスターハウスに勝ったときの宝箱の中身（エリアで共通）。ふつうの宝箱と同じく、クリアしたときだけ受け取れます。釣り・採取の候補は、それぞれの道で設定します
        </p>
        <LootTable kind="special_chest" list={value.loot} setList={(fn) => onChange((c) => ({ ...c, loot: fn(c.loot) }))} items={items} currencies={currencies} />
      </div>
    </section>
  );
}

/** 中身の候補の表（list のうち kind のものを編集する） */
function LootTable({
  kind,
  list,
  setList,
  items,
  currencies,
}: {
  kind: LootKind;
  list: ChoiceLoot[];
  setList: (fn: (l: ChoiceLoot[]) => ChoiceLoot[]) => void;
  items: { id: number; name: string }[];
  currencies: Currency[];
}) {
  const input = "rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20";
  const num = (v: number, set: (n: number) => void, w = "w-20", min = 0) => (
    <NumberInput min={min} value={v} onChange={(e) => set(Number(e.target.value) || 0)} className={`${input} ${w}`} />
  );
  const rows = list.map((l, i) => ({ l, i })).filter(({ l }) => l.kind === kind);
  const total = rows.reduce((s, { l }) => s + l.weight, 0);
  const setLoot = (i: number, patch: Partial<ChoiceLoot>) => setList((ls) => ls.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-1">
      {rows.length > 0 && (
        <table className="w-full">
          <thead className="text-left text-xs opacity-70">
            <tr>
              <th className="py-1">中身</th>
              <th>出やすさ（比率）</th>
              <th>確率</th>
              <th>個数・額</th>
              {kind === "fishing" && <th title="3 以上はアタリのあとにファイトがあります">難しさ</th>}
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
                      const [k, v] = ev.target.value.split(":");
                      setLoot(i, k === "item" ? { item_id: Number(v), currency_code: null } : { item_id: null, currency_code: v });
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
                {kind === "fishing" && (
                  <td>
                    <select value={l.difficulty ?? 1} onChange={(ev) => setLoot(i, { difficulty: Number(ev.target.value) })} className={input}>
                      {([1, 2, 3, 4, 5] as const).map((d) => (
                        <option key={d} value={d}>
                          {FISH_DIFFICULTY_NAMES[d]}
                        </option>
                      ))}
                    </select>
                  </td>
                )}
                <td className="text-right">
                  <button onClick={() => setList((ls) => ls.filter((_, j) => j !== i))} className="text-red-600 underline">
                    削除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button
        onClick={() => setList((ls) => [...ls, { kind, item_id: items[0]?.id ?? null, currency_code: items[0] ? null : "perica", weight: 1, min_quantity: 1, max_quantity: 1, ...(kind === "fishing" ? { difficulty: 1 } : {}) }])}
        className="rounded border px-3 py-1 text-xs"
      >
        ＋ 候補を追加
      </button>
    </div>
  );
}
