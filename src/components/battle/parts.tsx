"use client";

import { useCardLayouts } from "@/components/card/CardLayouts";
import { MonsterCardView } from "@/components/card/MonsterCardView";
import { cardSize } from "@/lib/ui/types";
import type { Fighter } from "@/lib/game/battle";
import { FLASH_CLASS, POPUP_CLASS, type CardFx } from "./fx";

/** 戦闘画面の部品（ゲーム画面と UI エディタのプレビューで共通） */

/** 戦闘のモンスターのカード（デザインは UI エディタの「カード: 戦闘のモンスター」）。fx で演出を重ねる */
export function FighterCard({
  f,
  active,
  onClick,
  selectable,
  fx,
  spotlight,
  note,
  shield,
  limit,
}: {
  f: Fighter;
  active?: boolean;
  onClick?: () => void;
  selectable?: boolean;
  fx?: CardFx;
  /** セリフを話している（枠を光らせる） */
  spotlight?: boolean;
  /** カードの右下に小さく出す文字（仲間になる確率など） */
  note?: string;
  /** 核に守られている（残っている核の数） */
  shield?: number;
  /** ボスのターン制限（あと何ターンか。0 以下なら時間切れ） */
  limit?: number | null;
}) {
  const { battle } = useCardLayouts();
  // サイズ 2 以上は、枠（カード）いくつぶんかの幅に伸ばす（並びの間隔 gap-2 = 8px 込み）
  const stretch = (Math.max(1, f.size ?? 1) - 1) * (cardSize(battle).width + 8);
  return (
    <div data-fighter={f.key} className={`relative rounded-lg ${fx?.acting ? "fx-act" : ""}`}>
      <div key={fx?.shakeId ?? 0} className={fx?.shakeId ? "fx-shake" : ""}>
        <button
          type="button"
          disabled={!selectable}
          onClick={onClick}
          className={`relative block rounded-lg text-left transition-opacity duration-500 ${f.fainted ? "opacity-40 grayscale" : ""} ${
            active ? "ring-2 ring-emerald-500" : selectable ? "ring-2 ring-sky-500 hover:brightness-95" : ""
          }`}
        >
          <MonsterCardView
            layout={battle}
            stretch={stretch}
            data={{
              name: f.name,
              speciesName: f.name.replace(/^野生の/, ""),
              imagePath: f.imagePath ?? null,
              level: f.level,
              rank: f.rank,
              hp: f.hp,
              maxHp: f.stats.hp,
              mp: f.mp,
              maxMp: f.stats.mp,
              showNumbers: f.side === "ally",
              downs: f.downs,
              ups: Object.fromEntries(Object.entries(f.ups ?? {}).map(([k, v]) => [k, v?.stages ?? 0])),
              upTurns: Object.fromEntries(Object.entries(f.ups ?? {}).map(([k, v]) => [k, v?.turns ?? 0])),
              buffs: f.buffs as Record<string, { percent: number; turns: number }> | undefined,
              ailments: Object.values(f.ailments ?? {}).map((a) => ({ name: a.name ?? "状態異常", turns: a.turns, stages: a.stages })),
            }}
          />
          {fx?.flash && (
            <span key={fx.flash.id} className={`fx-flash pointer-events-none absolute inset-0 rounded-lg ${FLASH_CLASS[fx.flash.tone]}`} />
          )}
        </button>
      </div>
      {note && (
        <span className="pointer-events-none absolute bottom-1 right-1 z-10 rounded bg-neutral-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          {note}
        </span>
      )}
      {!!shield && !f.fainted && (
        // 核に守られている: 青い膜
        <span className="pointer-events-none absolute inset-0 z-10 rounded-lg shadow-[inset_0_0_18px_4px_rgba(56,189,248,0.6)] ring-2 ring-inset ring-sky-400" />
      )}
      {!f.fainted && (!!f.charging || (limit != null && limit <= 1)) && (
        // 溜め・ターン制限の残りわずか: カードの枠を赤く光らせる（中身はカードの上の「ボスの状態」に出す）
        <span className="pointer-events-none absolute inset-0 z-10 animate-pulse rounded-lg ring-2 ring-inset ring-red-500" />
      )}
      {spotlight && (
        // セリフを話している: 枠を光らせる（並びの横スクロールで切れないよう、カードの内側に描く）
        <span className="pointer-events-none absolute inset-0 z-10 animate-pulse rounded-lg shadow-[inset_0_0_22px_6px_rgba(253,224,71,0.75)] ring-4 ring-inset ring-yellow-300" />
      )}
      {fx?.banner && (
        <span
          key={fx.banner.id}
          className="fx-banner rounded-full bg-neutral-900/85 px-3 py-1 text-sm font-bold text-white shadow-lg"
        >
          {fx.banner.text}
        </span>
      )}
      {fx?.popups.map((p, i) => (
        <span key={p.id} className={`fx-pop ${POPUP_CLASS[p.tone]}`} style={{ top: `calc(30% + ${i * 4}px)` }}>
          {p.text}
        </span>
      ))}
    </div>
  );
}

export function CommandButton({ children, onClick, disabled }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="rounded-md bg-emerald-600 px-3 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

/** 戦闘のログ（ターンごと） */
export function BattleLogList({ log, endRef }: { log: string[][]; endRef?: React.Ref<HTMLLIElement> }) {
  return (
    <ol className="space-y-1 text-sm">
      {log.length === 0 && <li className="opacity-60">モンスターが現れた！</li>}
      {log.map((turn, i) => (
        <li key={i}>
          <div className="text-xs opacity-50">ターン {i + 1}</div>
          {turn.map((m, j) => (
            <div key={j}>{m}</div>
          ))}
        </li>
      ))}
      <li ref={endRef} />
    </ol>
  );
}

/** 敵（横に並べる） */
export function EnemyRow({ enemies, children }: { enemies: Fighter[]; children: (f: Fighter) => React.ReactNode }) {
  // いつも横一列（入りきらなければ横にスクロール）
  return <div className="flex flex-nowrap gap-2 overflow-x-auto [&>*]:shrink-0">{enemies.map(children)}</div>;
}

/** 味方（横に並べる） */
export function AllyRow({ allies, children }: { allies: Fighter[]; children: (f: Fighter) => React.ReactNode }) {
  // いつも横一列（入りきらなければ横にスクロール）
  return <div className="flex flex-nowrap gap-2 overflow-x-auto [&>*]:shrink-0">{allies.map(children)}</div>;
}

/** ボスの怒り: 怒った回数と、まだ怒れるうちでいちばん近い怒りまでの回数（怒りがなければ null） */
export function rageOf(f: Fighter): { times: number; left: number } | null {
  const rages = f.pattern?.rages ?? [];
  if (!rages.length) return null;
  const left = Math.min(
    ...rages.map((r, i) => (r.max && (f.rageTimes?.[i] ?? 0) >= r.max ? Infinity : Math.max(1, r.count) - (f.rageHits?.[i] ?? 0))),
  );
  return { times: (f.rageTimes ?? []).reduce((n, x) => n + (x ?? 0), 0), left: Number.isFinite(left) ? left : 0 };
}

/**
 * ボスの状態（溜め・怒り・核の守り・ターン制限）。カードの中だと状態異常などと重なるので、敵の並びの上に帯で出す。
 * shield: 残っている核の数 / limit: ターン制限の残り（null ならなし）
 */
export function BossStatusBar({ bosses }: { bosses: { f: Fighter; shield: number; limit: number | null }[] }) {
  const rows = bosses
    .filter(({ f }) => !f.fainted)
    .map(({ f, shield, limit }) => ({ f, shield, limit, rage: rageOf(f) }))
    .filter(({ f, shield, limit, rage }) => f.charging || shield || limit != null || rage);
  if (rows.length === 0) return null;
  const chip = "rounded px-1.5 py-0.5 text-white shadow";
  return (
    <div className="mb-2 space-y-1 text-xs font-bold">
      {rows.map(({ f, shield, limit, rage }) => (
        <div key={f.key} className="flex flex-wrap items-center gap-1 rounded-lg border border-red-400/60 bg-red-50 px-2 py-1 text-red-950 dark:bg-red-950/70 dark:text-red-100">
          <span className="mr-1">{f.name}</span>
          {f.charging && <span className={`${chip} animate-pulse bg-red-600`}>⚡溜め: {f.charging.name}</span>}
          {rage && (
            <span title="決まった攻撃を受けると怒る" className={`${chip} ${rage.left === 1 ? "animate-pulse bg-red-700" : "bg-rose-600"}`}>
              💢{rage.times > 0 ? ` 怒り×${rage.times}` : " 怒り"}
              {rage.left > 0 ? `（あと ${rage.left} 回で怒る）` : "（もう怒らない）"}
            </span>
          )}
          {!!shield && <span className={`${chip} bg-sky-600`}>🛡 核に守られている（あと {shield} 体）</span>}
          {limit != null && (
            <span className={`${chip} ${limit <= 1 ? "animate-pulse bg-red-700" : "bg-amber-600"}`}>{limit > 0 ? `⏳ あと ${limit} ターン` : "⏳ 時間切れ"}</span>
          )}
        </div>
      ))}
    </div>
  );
}
