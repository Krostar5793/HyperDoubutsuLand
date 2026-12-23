"use client";

import { NumberInput } from "@/components/NumberInput";
import { useEffect, useState } from "react";
import type { PassiveNames } from "@/lib/game/equipment";
import { formatMinutes } from "@/lib/game/items";
import { describePassive, type PassiveRow } from "@/lib/game/passives";
import { publicImageUrl } from "@/lib/game/storage";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import { Daycare } from "./Daycare";

export type HouseDish = {
  id: number;
  name: string;
  description: string | null;
  imagePath: string | null;
  recruitPercent: number;
  effects: PassiveRow[];
  ingredients: { itemId: number; quantity: number }[];
};
export type HouseSeed = { id: number; name: string; imagePath: string | null; cropId: number; minutes: number; min: number; max: number; returnMin: number; returnMax: number };
export type HousePlot = { slot: number; seedId: number | null; cropId: number; min: number; max: number; returnMin: number; returnMax: number; plantedAt: string; readyAt: string };
export type HouseData = {
  /** 探索に持っていく料理（セット中） */
  dishId: number | null;
  farmSlots: number;
  /** 区画ごとに最後に植えたタネ（区画番号 → タネの id） */
  lastSeeds: Record<number, number>;
  names: PassiveNames;
  items: Record<number, { name: string; imagePath: string | null }>;
  /** 持っているアイテムの数（item id → 数） */
  have: Record<number, number>;
  dishes: HouseDish[];
  seeds: HouseSeed[];
  plots: HousePlot[];
  daycareSlots: number;
  daycareMinutes: number;
  hatcherySlots: number;
  species: Record<number, { name: string; rank: string | null; imagePath: string | null }>;
  /** 持っているモンスター（inBox: 控えにいる） */
  monsters: { id: string; nickname: string | null; level: number; speciesId: number; inBox: boolean; inDaycare: boolean }[];
  daycare: { slot: number; speciesId: number | null; monsters: string[]; startedAt: string; readyAt: string }[];
  /** 預り所の枠ごとに、最後に預けた 2 体 */
  daycareLast: Record<number, [string, string]>;
  eggs: { id: number; name: string; imagePath: string | null; speciesId: number | null; rank: string | null; level: number; minutes: number }[];
  hatchery: { slot: number; eggId: number | null; eggName: string; speciesId: number | null; rank: string | null; level: number; startedAt: string; readyAt: string }[];
};

export const btn = "rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40";
export const subBtn = "rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-300 dark:hover:bg-emerald-950";

/** アイテムの画像（なければ名前の 1 文字目） */
export function ItemThumb({ path, name, size = 40 }: { path: string | null; name: string; size?: number }) {
  const url = publicImageUrl(path);
  if (url)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="shrink-0 rounded object-contain" style={{ width: size, height: size }} />;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded bg-amber-100 font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-100"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {name.slice(0, 1) || "?"}
    </span>
  );
}

/** 料理の効果の説明（仲間になる確率と、味方全員にかかる効果） */
export function describeDish(dish: Pick<HouseDish, "recruitPercent" | "effects">, names: PassiveNames): string[] {
  return [...(dish.recruitPercent > 0 ? [`敵が仲間になる確率 +${dish.recruitPercent}%（ボス以外）`] : []), ...dish.effects.map((e) => describePassive(e, names))];
}

/** 残り時間（秒まで） */
export function remaining(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d}日 ${h}時間`;
  if (h) return `${h}時間 ${m}分`;
  if (m) return `${m}分 ${sec}秒`;
  return `${sec}秒`;
}

export function MyHouse({ data }: { data: HouseData }) {
  const [tab, setTab] = useState<"cook" | "farm" | "daycare">("cook");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const supabase = createClient();

  /** DB 関数を呼んで、成功したら読み直す */
  const run = async <T,>(fn: () => PromiseLike<{ data: T; error: { message: string } | null }>, ok: (d: T) => string) => {
    setBusy(true);
    setMessage(null);
    const { data: result, error } = await fn();
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    setMessage({ text: ok(result) });
    notifyChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-bold">マイハウス</h1>
        <div className="flex gap-1">
          {(
            [
              ["cook", "料理"],
              ["farm", "農園"],
              ["daycare", "預り所"],
            ] as const
          ).map(([k, v]) => (
            <button
              key={k}
              onClick={() => {
                setTab(k);
                setMessage(null);
              }}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-emerald-600 text-white" : "bg-black/5 dark:bg-white/10"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {message && (
        <p
          className={`rounded-lg p-3 text-sm ${
            message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
          }`}
        >
          {message.text}
        </p>
      )}
      {tab === "cook" ? (
        <Kitchen data={data} busy={busy} run={run} supabase={supabase} />
      ) : tab === "farm" ? (
        <Farm data={data} busy={busy} run={run} supabase={supabase} />
      ) : (
        <Daycare data={data} busy={busy} run={run} supabase={supabase} />
      )}
    </div>
  );
}

export type Run = <T>(fn: () => PromiseLike<{ data: T; error: { message: string } | null }>, ok: (d: T) => string) => Promise<void>;
export type PanelProps = { data: HouseData; busy: boolean; run: Run; supabase: ReturnType<typeof createClient> };

/** 料理: 材料から作る。作った料理は、ここか編成画面でセットすると探索に持っていける */
function Kitchen({ data, busy, run, supabase }: PanelProps) {
  const [counts, setCounts] = useState<Record<number, number>>({});
  const have = (id: number) => data.have[id] ?? 0;
  const name = (id: number) => data.items[id]?.name ?? `#${id}`;
  // 作り方のある料理と、作り方はないが持っている料理
  const list = data.dishes.filter((d) => d.ingredients.length > 0 || have(d.id) > 0);
  const current = data.dishes.find((d) => d.id === data.dishId);

  return (
    <div className="space-y-3">
      <p className="text-sm">
        探索に持っていく料理:{" "}
        {current ? (
          <>
            <span className="font-bold">{current.name}</span>（所持 {have(current.id)}）
            {have(current.id) === 0 && <span className="ml-1 text-red-600">持っていないので、作るまで持っていけません</span>}
          </>
        ) : (
          <span className="opacity-60">なし</span>
        )}
        <span className="ml-2 text-xs opacity-60">（探索を始めるときに 1 個使い、その探索の間ずっと効きます。編成画面でも選べます）</span>
      </p>
      {list.length === 0 && <p className="text-sm opacity-60">まだ作れる料理がありません。</p>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {list.map((d) => {
          const makeable = d.ingredients.length ? Math.min(99, ...d.ingredients.map((x) => Math.floor(have(x.itemId) / x.quantity))) : 0;
          const n = Math.max(1, Math.min(counts[d.id] ?? 1, Math.max(1, makeable)));
          const set = data.dishId === d.id;
          return (
            <li key={d.id} className={`space-y-2 rounded-xl border p-3 ${set ? "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40" : "border-black/10 dark:border-white/15"}`}>
              <div className="flex items-start gap-3">
                <ItemThumb path={d.imagePath} name={d.name} size={48} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {d.name}
                    <span className="ml-2 text-xs font-normal opacity-70">所持 {have(d.id)}</span>
                    {set && <span className="ml-2 rounded bg-emerald-600 px-1.5 py-0.5 text-xs text-white">持っていく</span>}
                  </p>
                  {d.description && <p className="text-xs opacity-80">{d.description}</p>}
                  <ul className="mt-1 text-xs text-violet-700 dark:text-violet-300">
                    {describeDish(d, data.names).map((line, i) => (
                      <li key={i}>・{line}</li>
                    ))}
                    {d.recruitPercent <= 0 && d.effects.length === 0 && <li className="opacity-60">効果なし</li>}
                  </ul>
                </div>
              </div>
              {d.ingredients.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="opacity-70">材料（1 個ぶん）:</span>
                  {d.ingredients.map((x) => (
                    <span key={x.itemId} className={have(x.itemId) >= x.quantity * n ? "" : "font-semibold text-red-600"}>
                      {name(x.itemId)} {have(x.itemId)}/{x.quantity * n}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {d.ingredients.length > 0 && (
                  <>
                    <NumberInput
                      min={1}
                      max={Math.max(1, makeable)}
                      value={n}
                      onChange={(e) => setCounts((c) => ({ ...c, [d.id]: Math.max(1, Math.trunc(Number(e.target.value) || 1)) }))}
                      className="w-16 rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900"
                      aria-label={`${d.name}を作る数`}
                    />
                    <button
                      disabled={busy || makeable < n}
                      onClick={() => run(() => supabase.rpc("cook_dish", { p_item_id: d.id, p_count: n }), () => `${d.name} を ${n} 個作りました！`)}
                      className={btn}
                    >
                      作る
                    </button>
                  </>
                )}
                <button
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => supabase.rpc("set_dish", { p_item_id: (set ? null : d.id) as number }),
                      () => (set ? `${d.name} を外しました` : `${d.name} を探索に持っていきます`),
                    )
                  }
                  className={`${subBtn} ml-auto`}
                >
                  {set ? "外す" : "探索に持っていく"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 農園: タネを植えて、育ったら収穫する（タネ 1 個で区画を 1 つ使う） */
function Farm({ data, busy, run, supabase }: PanelProps) {
  const [now, setNow] = useState(() => Date.now());
  const [choice, setChoice] = useState<Record<number, number>>({});
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const name = (id: number) => data.items[id]?.name ?? `#${id}`;
  const ownedSeeds = data.seeds.filter((s) => (data.have[s.id] ?? 0) > 0);
  const plotOf = new Map(data.plots.map((p) => [p.slot, p]));
  const ready = data.plots.filter((p) => new Date(p.readyAt).getTime() <= now);
  // 収穫のメッセージ（植えたタネが戻ってきたら、その数も）
  const harvested = (p: { cropId: number; seedId: number | null }) => (r: unknown) => {
    const { quantity, seeds } = r as { quantity: number; seeds: number };
    const back = seeds > 0 && p.seedId !== null ? ` ${name(p.seedId)} も ${seeds} 個戻ってきました。` : "";
    return `${name(p.cropId)} を ${quantity} 個収穫しました！${back}`;
  };

  const harvestAll = async () => {
    for (const p of ready) {
      await run(() => supabase.rpc("harvest_plot", { p_slot: p.slot }), harvested(p));
    }
  };

  // 空いている区画に植えるタネ: 選び直したもの → 前に植えたタネ（持っていれば） → 持っているタネの先頭
  const seedFor = (slot: number) => {
    const picked = choice[slot] ?? data.lastSeeds[slot];
    return ownedSeeds.find((s) => s.id === picked)?.id ?? ownedSeeds[0]?.id;
  };
  // 前と同じタネをまとめて植える（空いていて、前に植えたタネを持っている区画。持っている数まで）
  const replantable = (() => {
    const left = new Map(ownedSeeds.map((s) => [s.id, data.have[s.id] ?? 0]));
    const list: { slot: number; seedId: number }[] = [];
    for (let slot = 1; slot <= data.farmSlots; slot++) {
      const id = data.lastSeeds[slot];
      if (plotOf.has(slot) || id === undefined || !(left.get(id) ?? 0)) continue;
      left.set(id, left.get(id)! - 1);
      list.push({ slot, seedId: id });
    }
    return list;
  })();
  const replantAll = async () => {
    for (const r of replantable) {
      await run(() => supabase.rpc("plant_seed", { p_slot: r.slot, p_seed_item_id: r.seedId }), () => `空いている区画に前と同じタネを植えました（${replantable.length} 区画）`);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>
          区画 <span className="font-bold">{data.plots.length}</span> / {data.farmSlots} 使用中
        </span>
        <span className="text-xs opacity-60">（区画は「農園の拡張チケット」をアイテム画面で使うと増えます）</span>
        <span className="ml-auto flex gap-2">
          {replantable.length > 1 && (
            <button disabled={busy} onClick={replantAll} className={subBtn}>
              前と同じタネをまとめて植える（{replantable.length}）
            </button>
          )}
          {ready.length > 1 && (
            <button disabled={busy} onClick={harvestAll} className={btn}>
              まとめて収穫（{ready.length}）
            </button>
          )}
        </span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: data.farmSlots }, (_, i) => i + 1).map((slot) => {
          const p = plotOf.get(slot);
          if (p) {
            const start = new Date(p.plantedAt).getTime();
            const end = new Date(p.readyAt).getTime();
            const done = end <= now;
            const rate = done ? 1 : Math.min(1, Math.max(0, (now - start) / Math.max(1, end - start)));
            return (
              <li key={slot} className={`space-y-2 rounded-xl border p-3 ${done ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40" : "border-black/10 dark:border-white/15"}`}>
                <p className="text-xs opacity-60">区画 {slot}</p>
                <div className="flex items-center gap-2">
                  <ItemThumb path={data.items[p.cropId]?.imagePath ?? null} name={name(p.cropId)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{name(p.cropId)}</p>
                    <p className="text-xs opacity-70">{p.min === p.max ? `${p.min} 個` : `${p.min}〜${p.max} 個`}収穫できる</p>
                    {p.returnMax > 0 && p.seedId !== null && (
                      <p className="text-xs opacity-60">
                        タネも {p.returnMin === p.returnMax ? p.returnMin : `${p.returnMin}〜${p.returnMax}`} 個戻る
                      </p>
                    )}
                  </div>
                </div>
                <div className="h-2 overflow-hidden rounded bg-black/10 dark:bg-white/10">
                  <div className={`h-full ${done ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${rate * 100}%` }} />
                </div>
                {done ? (
                  <button
                    disabled={busy}
                    onClick={() => run(() => supabase.rpc("harvest_plot", { p_slot: slot }), harvested(p))}
                    className={`${btn} w-full`}
                  >
                    収穫する
                  </button>
                ) : (
                  <p className="text-center text-sm">あと {remaining(end - now)}</p>
                )}
              </li>
            );
          }
          const seedId = seedFor(slot);
          const seed = data.seeds.find((s) => s.id === seedId);
          return (
            <li key={slot} className="space-y-2 rounded-xl border border-dashed border-black/20 p-3 dark:border-white/20">
              <p className="text-xs opacity-60">
                区画 {slot}（空き）
                {data.lastSeeds[slot] !== undefined && (
                  <span className="ml-1">
                    前回: {name(data.lastSeeds[slot])}
                    {!(data.have[data.lastSeeds[slot]] ?? 0) && "（持っていません）"}
                  </span>
                )}
              </p>
              {ownedSeeds.length === 0 ? (
                <p className="text-sm opacity-60">植えられるタネを持っていません</p>
              ) : (
                <>
                  <select
                    value={seedId}
                    onChange={(e) => setChoice((c) => ({ ...c, [slot]: Number(e.target.value) }))}
                    className="w-full rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900"
                    aria-label={`区画 ${slot} に植えるタネ`}
                  >
                    {ownedSeeds.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}（所持 {data.have[s.id]}）
                      </option>
                    ))}
                  </select>
                  {seed && (
                    <p className="text-xs opacity-70">
                      {formatMinutes(seed.minutes)}で {name(seed.cropId)} が {seed.min === seed.max ? seed.min : `${seed.min}〜${seed.max}`} 個
                      {seed.returnMax > 0 && `（タネも ${seed.returnMin === seed.returnMax ? seed.returnMin : `${seed.returnMin}〜${seed.returnMax}`} 個戻る）`}
                    </p>
                  )}
                  <button
                    disabled={busy || !seed}
                    onClick={() => seed && run(() => supabase.rpc("plant_seed", { p_slot: slot, p_seed_item_id: seed.id }), () => `区画 ${slot} に ${seed.name} を植えました`)}
                    className={`${btn} w-full`}
                  >
                    植える
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
