import type { Fighter } from "@/lib/game/battle";
import { STAT_LABELS } from "@/lib/game/names";

/** 戦闘画面の部品（ゲーム画面と UI エディタのプレビューで共通） */

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="h-2 overflow-hidden rounded-full bg-black/15 dark:bg-white/15">
      <div className={`h-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
    </div>
  );
}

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
  const downs = Object.entries(f.downs).filter(([, v]) => v > 0);
  return (
    <button
      type="button"
      disabled={!selectable}
      onClick={onClick}
      className={`w-full rounded-lg border bg-white/70 p-2 text-left text-sm dark:bg-neutral-900/70 ${
        f.fainted ? "opacity-40" : ""
      } ${active ? "border-emerald-500 ring-2 ring-emerald-500" : selectable ? "border-sky-500 hover:bg-sky-500/10" : "border-black/10 dark:border-white/15"}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold">{f.name}</span>
        <span className="shrink-0 text-xs opacity-70">Lv{f.level}</span>
      </div>
      <div className="mt-1 space-y-1">
        <div className="flex items-center gap-2 text-xs">
          <span className="w-6">HP</span>
          <div className="flex-1">
            <Bar value={f.hp} max={f.stats.hp} color="bg-emerald-500" />
          </div>
          {f.side === "ally" && <span className="w-16 text-right tabular-nums">{f.hp}/{f.stats.hp}</span>}
        </div>
        {f.side === "ally" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="w-6">MP</span>
            <div className="flex-1">
              <Bar value={f.mp} max={f.stats.mp} color="bg-sky-500" />
            </div>
            <span className="w-16 text-right tabular-nums">{f.mp}/{f.stats.mp}</span>
          </div>
        )}
      </div>
      {downs.length > 0 && (
        <div className="mt-1 text-xs text-red-600 dark:text-red-400">
          {downs.map(([k, v]) => `${STAT_LABELS[k as keyof typeof STAT_LABELS]}↓${v}`).join(" ")}
        </div>
      )}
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
  return <div className="grid grid-cols-3 gap-2">{enemies.map(children)}</div>;
}

/** 味方（横に並べる） */
export function AllyRow({ allies, children }: { allies: Fighter[]; children: (f: Fighter) => React.ReactNode }) {
  return <div className="grid grid-cols-4 gap-2">{allies.map(children)}</div>;
}
