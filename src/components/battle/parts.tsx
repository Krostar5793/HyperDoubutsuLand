"use client";

import { useCardLayouts } from "@/components/card/CardLayouts";
import { MonsterCardView } from "@/components/card/MonsterCardView";
import type { Fighter } from "@/lib/game/battle";

/** 戦闘画面の部品（ゲーム画面と UI エディタのプレビューで共通） */

/** 戦闘のモンスターのカード（デザインは UI エディタの「カード: 戦闘のモンスター」） */
export function FighterCard({
  f,
  active,
  onClick,
  selectable,
}: {
  f: Fighter;
  active?: boolean;
  onClick?: () => void;
  selectable?: boolean;
}) {
  const { battle } = useCardLayouts();
  return (
    <button
      type="button"
      disabled={!selectable}
      onClick={onClick}
      className={`block rounded-lg text-left ${f.fainted ? "opacity-40" : ""} ${
        active ? "ring-2 ring-emerald-500" : selectable ? "ring-2 ring-sky-500 hover:brightness-95" : ""
      }`}
    >
      <MonsterCardView
        layout={battle}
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
        }}
      />
    </button>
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
  return <div className="flex flex-wrap gap-2">{enemies.map(children)}</div>;
}

/** 味方（横に並べる） */
export function AllyRow({ allies, children }: { allies: Fighter[]; children: (f: Fighter) => React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{allies.map(children)}</div>;
}
