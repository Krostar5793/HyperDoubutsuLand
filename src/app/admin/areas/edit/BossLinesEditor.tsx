"use client";

import { NumberInput } from "@/components/NumberInput";
import type { AreaBossLine } from "@/lib/game/explore";

const box = "rounded border border-black/20 bg-white px-1 py-0.5 dark:border-white/20 dark:bg-neutral-900";

const TRIGGERS: Record<AreaBossLine["trigger"], string> = {
  start: "戦闘の最初",
  hp: "HP が % 以下",
  won: "最後（プレイヤーの勝ち）",
  lost: "最後（プレイヤーの負け）",
};

/**
 * ボスのセリフ。出るときは、そのボスのカードだけ光らせてテキストボックスを出し、閉じるまで戦闘を止める。
 * 同じきっかけのセリフは並び順に続けて出る
 */
export function BossLinesEditor({ lines, onChange }: { lines: AreaBossLine[]; onChange: (l: AreaBossLine[]) => void }) {
  const update = (i: number, patch: Partial<AreaBossLine>) => onChange(lines.map((l, j) => (i === j ? { ...l, ...patch } : l)));
  return (
    <div className="max-w-md space-y-1 text-xs">
      <div className="font-semibold">セリフ</div>
      {lines.map((l, i) => (
        <div key={i} className="space-y-0.5 rounded bg-black/5 p-1 dark:bg-white/10">
          <div className="flex flex-wrap items-center gap-1">
            <select
              value={l.trigger}
              onChange={(e) => {
                const trigger = e.target.value as AreaBossLine["trigger"];
                update(i, { trigger, hp_percent: trigger === "hp" ? (l.hp_percent ?? 50) : null });
              }}
              className={box}
            >
              {Object.entries(TRIGGERS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            {l.trigger === "hp" && (
              <>
                <NumberInput
                  min={1}
                  max={99}
                  value={l.hp_percent ?? 50}
                  onChange={(e) => update(i, { hp_percent: Math.min(99, Math.max(1, Math.trunc(Number(e.target.value) || 1))) })}
                  className={`${box} w-14`}
                />
                <span>% 以下</span>
              </>
            )}
            <button onClick={() => i > 0 && onChange(lines.map((x, j) => (j === i - 1 ? lines[i] : j === i ? lines[i - 1] : x)))} disabled={i === 0} className="px-1 disabled:opacity-30" aria-label="上へ">
              ↑
            </button>
            <button onClick={() => onChange(lines.filter((_, j) => j !== i))} className="ml-auto text-red-600 underline">
              削除
            </button>
          </div>
          <textarea value={l.text} onChange={(e) => update(i, { text: e.target.value })} rows={2} placeholder="セリフ" className={`${box} w-full`} />
        </div>
      ))}
      <button onClick={() => onChange([...lines, { trigger: "start", hp_percent: null, text: "" }])} className="text-emerald-700 underline dark:text-emerald-400">
        ＋ セリフを足す
      </button>
      {lines.length > 0 && (
        <p className="opacity-60">HP のセリフは 1 回の戦闘で 1 回（その攻撃で倒れたときは出ない）。同じきっかけのセリフは上から順に続けて出ます。</p>
      )}
    </div>
  );
}
