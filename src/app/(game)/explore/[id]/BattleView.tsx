"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AllyRow, BattleLogList, CommandButton, EnemyRow, FighterCard } from "@/components/battle/parts";
import { ScreenRenderer } from "@/components/stage/ScreenRenderer";
import { StageOverlay } from "@/components/stage/StageOverlay";
import { fieldOf, FIGHT, reservesOf, type BattleState, type Command } from "@/lib/game/battle";
import type { ScreenLayout } from "@/lib/ui/types";
import { battleTurnAction } from "../actions";

export type BattleItem = { id: number; name: string; quantity: number };

type Step =
  | { kind: "menu" }
  | { kind: "skills" }
  | { kind: "items" }
  | { kind: "target"; side: "enemy" | "ally"; make: (target: string) => Command }
  | { kind: "switch" };

/**
 * 戦闘画面。場に出ている味方のコマンドを 1 体ずつ選び、全員分そろったらサーバーに送る。
 * 画面全体に重ねて、UI エディタの「戦闘」の配置（敵・ログ・味方・コマンド・結果）で表示する。
 */
export function BattleView({
  battleId,
  initial,
  items,
  layout,
  title,
  result,
  onFinished,
}: {
  battleId: string;
  initial: BattleState;
  items: BattleItem[];
  layout: ScreenLayout;
  /** コマンド欄の上に出す見出し（エリア名など） */
  title: string;
  /** 戦闘が終わったときに「結果」の領域に出す内容 */
  result: React.ReactNode;
  onFinished: (details: Record<string, unknown>, state: BattleState) => void;
}) {
  const [state, setState] = useState(initial);
  const [commands, setCommands] = useState<Command[]>([]);
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itemStock, setItemStock] = useState(items);
  const logEnd = useRef<HTMLLIElement>(null);

  const allies = state.fighters.filter((f) => f.side === "ally");
  const field = fieldOf(state, "ally").sort((a, b) => a.slot - b.slot);
  const enemies = state.fighters.filter((f) => f.side === "enemy");
  const current = field[commands.length] ?? null;
  const itemChosen = commands.some((c) => c.type === "item");
  const switching = new Set(commands.flatMap((c) => (c.type === "switch" ? [c.with] : [])));
  const reserves = reservesOf(state).filter((r) => !switching.has(r.key));

  const send = async (cmds: Command[]) => {
    setBusy(true);
    setError(null);
    const res = await battleTurnAction(battleId, cmds);
    setBusy(false);
    setCommands([]);
    setStep({ kind: "menu" });
    if (res.error || !res.result) {
      setError(res.error ?? "通信に失敗しました");
      setAuto(false);
      return;
    }
    const used = cmds.find((c) => c.type === "item");
    if (used && used.type === "item") {
      setItemStock((s) => s.map((i) => (i.id === used.itemId ? { ...i, quantity: i.quantity - 1 } : i)).filter((i) => i.quantity > 0));
    }
    setState(res.result.state);
    if (res.result.finished) {
      setAuto(false);
      onFinished(res.result.details, res.result.state);
    }
  };

  const choose = (c: Command) => {
    const next = [...commands, c];
    setStep({ kind: "menu" });
    if (next.length >= field.length) send(next);
    else setCommands(next);
  };

  // オート: 全員「戦う」（狙いはランダム）
  useEffect(() => {
    if (!auto || busy || state.result || error) return;
    const t = setTimeout(() => send(field.map((f) => ({ actor: f.key, type: "fight" as const }))), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, busy, state, error]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [state.log.length]);

  const skills = useMemo(
    () => (current ? current.skillIds.map((id) => state.skills[id]).filter(Boolean) : []),
    [current, state.skills],
  );

  const targetStep = step.kind === "target" ? step : null;

  const enemiesPanel = (
    <EnemyRow enemies={enemies}>
      {(e) => (
        <FighterCard
          key={e.key}
          f={e}
          selectable={targetStep?.side === "enemy" && !e.fainted}
          onClick={() => targetStep && choose(targetStep.make(e.key))}
        />
      )}
    </EnemyRow>
  );

  const alliesPanel = (
    <AllyRow allies={field}>
      {(a) => (
        <FighterCard
          key={a.key}
          f={a}
          active={a.key === current?.key && !state.result}
          selectable={targetStep?.side === "ally"}
          onClick={() => targetStep && choose(targetStep.make(a.key))}
        />
      )}
    </AllyRow>
  );

  const commandsPanel = (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <p className="text-sm font-semibold opacity-70">{title}</p>
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {state.result ? (
        <p className="font-bold">{state.result === "won" ? "勝利！" : "全滅…"}</p>
      ) : busy ? (
        <p className="opacity-70">行動中…</p>
      ) : current ? (
        <>
          <p className="font-bold">{current.name} はどうする？</p>
          {step.kind === "menu" && (
            <div className="grid grid-cols-2 gap-2">
              <CommandButton onClick={() => setStep({ kind: "target", side: "enemy", make: (t) => ({ actor: current.key, type: "fight", target: t }) })}>
                戦う
              </CommandButton>
              <CommandButton disabled={skills.length === 0} onClick={() => setStep({ kind: "skills" })}>
                特技
              </CommandButton>
              <CommandButton disabled={itemChosen || itemStock.length === 0 || state.boss} onClick={() => setStep({ kind: "items" })}>
                アイテム
              </CommandButton>
              <CommandButton onClick={() => choose({ actor: current.key, type: "defend" })}>防御</CommandButton>
              <CommandButton disabled={reserves.length === 0} onClick={() => setStep({ kind: "switch" })}>
                交代
              </CommandButton>
              {commands.length > 0 && <CommandButton onClick={() => setCommands(commands.slice(0, -1))}>ひとつ戻る</CommandButton>}
            </div>
          )}
          {step.kind === "skills" && (
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {skills.map((sk) => (
                <li key={sk.id}>
                  <button
                    disabled={sk.mp_cost > current.mp}
                    onClick={() => {
                      if (sk.target === "enemy" || sk.target === "ally") {
                        setStep({
                          kind: "target",
                          side: sk.target,
                          make: (t) => ({ actor: current.key, type: "skill", skillId: sk.id, target: t }),
                        });
                      } else {
                        choose({ actor: current.key, type: "skill", skillId: sk.id });
                      }
                    }}
                    className="flex w-full justify-between rounded border border-black/10 px-2 py-1.5 text-left text-sm hover:bg-black/5 disabled:opacity-40 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    <span>{sk.name}</span>
                    <span className="opacity-70">MP {sk.mp_cost}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {step.kind === "items" && (
            <ul className="space-y-1">
              {itemStock.map((it) => (
                <li key={it.id}>
                  <button
                    onClick={() =>
                      setStep({
                        kind: "target",
                        side: "enemy",
                        make: (t) => ({ actor: current.key, type: "item", itemId: it.id, itemName: it.name, multiplier: 1, target: t }),
                      })
                    }
                    className="flex w-full justify-between rounded border border-black/10 px-2 py-1.5 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    <span>{it.name}</span>
                    <span className="opacity-70">×{it.quantity}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {step.kind === "switch" && (
            <ul className="space-y-1">
              {reserves.map((r) => (
                <li key={r.key}>
                  <button
                    onClick={() => choose({ actor: current.key, type: "switch", with: r.key })}
                    className="flex w-full justify-between rounded border border-black/10 px-2 py-1.5 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    <span>{r.name}</span>
                    <span className="opacity-70">
                      HP {r.hp}/{r.stats.hp}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {targetStep && <p className="text-sm text-sky-700 dark:text-sky-300">対象を選んでください</p>}
          {step.kind !== "menu" && (
            <button onClick={() => setStep({ kind: "menu" })} className="text-sm underline">
              戻る
            </button>
          )}
        </>
      ) : null}

      <div className="mt-auto space-y-2 border-t border-black/10 pt-2 dark:border-white/15">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} disabled={!!state.result} />
          オート（全員「{FIGHT.name}」）
        </label>
        {allies.some((a) => !a.onField) && (
          <div className="text-xs opacity-70">
            控えの仲間:{" "}
            {allies
              .filter((a) => !a.onField)
              .map((a) => `${a.name}${a.fainted ? "（倒れている）" : ` HP${a.hp}`}`)
              .join("、")}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <StageOverlay>
      <div className="absolute inset-0 bg-[var(--stage-bg)] text-[var(--stage-fg)]">
        <ScreenRenderer
          layout={layout}
          widgets={{
            battle_enemies: enemiesPanel,
            battle_log: <BattleLogList log={state.log} endRef={logEnd} />,
            battle_allies: alliesPanel,
            battle_commands: commandsPanel,
            battle_result: result,
          }}
        />
      </div>
    </StageOverlay>
  );
}
