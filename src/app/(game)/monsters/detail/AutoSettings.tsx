"use client";

import { useState } from "react";
import { TACTICS, type Tactic } from "@/lib/game/battle";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 作戦（自動で行動するときの方針）の説明 */
const TACTIC_HELP: Record<Tactic, string> = {
  balanced: "状況に応じて、使える特技すべてから考える",
  aggressive: "ダメージを与える攻撃を優先する",
  careful: "味方の HP が 7 割を下回ったら回復を優先する",
  support: "味方のステータスを上げる特技を優先する",
  weaken: "敵のステータスを下げる特技を優先する",
  no_skills: "特技を使わない（「戦う」だけ）",
  no_mp: "MP を使う特技を使わない",
};

/**
 * オートの設定（モンスターごと）: 作戦と、特技ごとのオートスイッチ（自動で行動するときに使うか）。
 * 戦闘のオート「作戦どおり」・複数回行動の 2 回目から・登録パーティとの対戦で相手として戦うときに使う
 */
export function AutoSettings({
  monsterId,
  initialTactic,
  initialOff,
  skills,
}: {
  monsterId: string;
  initialTactic: Tactic;
  initialOff: number[];
  /** 使う特技（パッシブ以外） */
  skills: { id: number; name: string }[];
}) {
  const [tactic, setTactic] = useState<Tactic>(initialTactic);
  const [off, setOff] = useState<number[]>(initialOff);
  const [error, setError] = useState<string | null>(null);

  const save = async (nextTactic: Tactic, nextOff: number[]) => {
    const prev = { tactic, off };
    // すぐに切り替え、保存に失敗したら元に戻す
    setTactic(nextTactic);
    setOff(nextOff);
    setError(null);
    const { error } = await createClient().rpc("set_monster_auto", {
      p_monster_id: monsterId,
      p_tactic: nextTactic,
      p_auto_off_skills: nextOff,
    });
    if (error) {
      setTactic(prev.tactic);
      setOff(prev.off);
      setError(error.message);
      return;
    }
    notifyChanged();
  };

  return (
    <section>
      <h2 className="mb-2 font-bold">オート</h2>
      {error && <p className="mb-2 rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">作戦</span>
        <select
          value={tactic}
          onChange={(e) => save(e.target.value as Tactic, off)}
          className="rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
        >
          {(Object.keys(TACTICS) as Tactic[]).map((k) => (
            <option key={k} value={k}>
              {TACTICS[k]}
            </option>
          ))}
        </select>
        <span className="text-xs opacity-70">{TACTIC_HELP[tactic]}</span>
      </label>
      {skills.length > 0 && (
        <div className="mt-2 text-sm">
          <p className="mb-1 font-semibold">
            オートスイッチ <span className="text-xs font-normal opacity-70">（切った特技は、自動で行動するときに使わない）</span>
          </p>
          <ul className="flex flex-wrap gap-2">
            {skills.map((k) => {
              const on = !off.includes(k.id);
              return (
                <li key={k.id}>
                  <label
                    className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-1 ${
                      on ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950" : "border-black/20 opacity-60 dark:border-white/20"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => save(tactic, e.target.checked ? off.filter((x) => x !== k.id) : [...off, k.id])}
                    />
                    {k.name}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="mt-1 text-xs opacity-60">戦闘のオート「作戦どおり」、複数回行動の 2 回目から、登録パーティとして挑戦されたときに使います。</p>
    </section>
  );
}
