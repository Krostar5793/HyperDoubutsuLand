"use client";

import { StartButton } from "../StartButton";
import Link from "next/link";
import type { SkipResult } from "@/lib/game/expedition";
import { SkipButton } from "../SkipButton";
import { ClearedChests } from "./ClearedChests";

type Names = {
  species: Record<number, string>;
  items: Record<number, string>;
  currencies: Record<string, string>;
};

/** 何周かぶんのリザルトを 1 つにまとめる（経験値はモンスターごと、戦利品・クリア報酬は種類ごとに合計） */
function mergeResults(results: (SkipResult | null)[]): SkipResult & { clears: { currency_code: string; amount: number }[] } {
  const out = { battles: 0, exp: [] as SkipResult["exp"], recruited: [] as SkipResult["recruited"], loot: [] as SkipResult["loot"], clear: null, clears: [] as { currency_code: string; amount: number }[] };
  for (const r of results) {
    if (!r) continue;
    out.battles += r.battles;
    for (const e of r.exp) {
      const row = out.exp.find((x) => x.monster_id === e.monster_id);
      if (row) {
        row.amount += e.amount;
        row.levels += e.levels;
      } else out.exp.push({ ...e });
    }
    out.recruited.push(...r.recruited);
    for (const l of r.loot) {
      const row = out.loot.find((x) => ("item_id" in l ? "item_id" in x && x.item_id === l.item_id : "currency_code" in x && x.currency_code === l.currency_code));
      if (row) row.quantity += l.quantity;
      else out.loot.push({ ...l });
    }
    if (r.clear && r.clear.amount > 0) {
      const row = out.clears.find((c) => c.currency_code === r.clear!.currency_code);
      if (row) row.amount += r.clear.amount;
      else out.clears.push({ ...r.clear });
    }
  }
  return out;
}

/** 探索スキップのリザルト画面（まとめて周回したときは合計）: 勝った戦闘の数・獲得経験値・仲間になったモンスター・戦利品・クリア報酬・宝箱（ここで開けられる） */
export function SkipResultView({
  runs,
  areaId,
  areaName,
  areaKind,
  names,
  tickets,
}: {
  /** 周回した探索（順番どおり）。status が exploring のものは途中で止まっている */
  runs: { id: string; status: string; result: SkipResult | null }[];
  areaId: number;
  areaName: string;
  areaKind: "story" | "event";
  names: Names;
  /** 持っている探索スキップチケットの枚数（もう一度スキップする用） */
  tickets: number;
}) {
  const r = mergeResults(runs.map((x) => x.result));
  const unfinished = runs.some((x) => x.status === "exploring");
  const cleared = runs.filter((x) => x.status === "cleared");
  const currency = (code: string) => names.currencies[code] ?? code;
  const loot = [
    ...r.clears.map((c) => ({ label: `${c.amount.toLocaleString()} ${currency(c.currency_code)}`, note: "クリア報酬" as string | null })),
    ...r.loot.map((l) => ({
      label: "item_id" in l ? `${names.items[l.item_id] ?? "アイテム"} ×${l.quantity.toLocaleString()}` : `${l.quantity.toLocaleString()} ${currency(l.currency_code)}`,
      note: null as string | null,
    })),
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border-2 border-violet-500 bg-violet-50 p-4 dark:bg-violet-950/60">
        <span className="rounded-full bg-violet-600 px-2 py-0.5 text-xs font-semibold text-white">SKIP</span>
        <h1 className="mt-1 text-2xl font-bold">{areaName}</h1>
        <p className="mt-1 text-lg font-bold">
          {unfinished ? "スキップが途中で止まっています" : runs.length > 1 ? `${runs.length} 周のスキップ完了！` : "スキップ完了！"}
        </p>
        <p className="text-sm opacity-80">
          {r.battles > 0 ? `${r.battles} 回の戦闘にすべて勝利しました。` : "戦闘はありませんでした。"}
          {unfinished && " 「スキップを再開」で続きから進めます（チケットは使いません）。"}
        </p>
        {unfinished && (
          <div className="mt-2">
            <SkipButton areaId={areaId} areaName={areaName} tickets={tickets} resume />
          </div>
        )}
      </div>

      <section className="space-y-2">
        <h2 className="font-bold">獲得経験値</h2>
        {r.exp.length ? (
          <ul className="divide-y divide-black/10 rounded-xl border border-black/10 text-sm dark:divide-white/10 dark:border-white/15">
            {r.exp.map((e) => (
              <li key={e.monster_id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="font-medium">{e.name}</span>
                <span className="tabular-nums">
                  +{e.amount.toLocaleString()} EXP
                  {e.levels > 0 && <span className="ml-2 rounded bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white">Lv +{e.levels}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm opacity-60">なし</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">仲間になったモンスター</h2>
        {r.recruited.length ? (
          <ul className="space-y-1 text-sm">
            {r.recruited.map((m, i) => (
              <li key={i} className="rounded-lg bg-pink-50 px-3 py-2 font-medium text-pink-900 dark:bg-pink-950 dark:text-pink-100">
                {names.species[m.species_id] ?? "モンスター"} Lv{m.level}
                {m.in_storage && <span className="ml-2 text-xs opacity-70">（保管庫に送りました）</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm opacity-60">なし</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">戦利品</h2>
        {loot.length ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {loot.map((l, i) => (
              <li key={i} className="rounded-lg border border-black/10 px-3 py-1.5 dark:border-white/15">
                {l.note && <span className="mr-1 text-xs opacity-60">{l.note}</span>}
                {l.label}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm opacity-60">なし</p>
        )}
      </section>

      {cleared.length > 0 && <ClearedChests expeditionId={cleared.map((x) => x.id)} />}

      <div className="flex flex-wrap items-start gap-2">
        {!unfinished && <StartButton areaId={areaId} label="もう一度挑戦" />}
        <Link href={`/explore?kind=${areaKind}`} className="rounded-md bg-emerald-600 px-4 py-2 font-medium text-white">
          エリア一覧へ
        </Link>
        <Link href="/monsters" className="rounded-md border border-black/20 px-4 py-2 dark:border-white/20">
          モンスターへ
        </Link>
        {!unfinished && tickets > 0 && <SkipButton areaId={areaId} areaName={areaName} tickets={tickets} />}
      </div>
    </div>
  );
}
