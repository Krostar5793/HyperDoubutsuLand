"use client";

import { useState } from "react";
import { TACTICS, type Tactic } from "@/lib/game/battle";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 作戦（自動で行動するときの方針）の説明 */
const TACTIC_HELP: Record<Tactic, string> = {
  balanced: "状況に応じて、使える特技すべてから考える",
  aggressive: "ダメージを与える攻撃を優先する",
  careful: "味方の HP が 8 割を下回ったら回復を優先する",
  support: "味方のステータスを上げる特技を優先する",
  weaken: "敵のステータスを下げる特技を優先する",
  no_skills: "特技を使わない（「戦う」だけ）",
  no_mp: "MP を使う特技を使わない",
};

/** オートスイッチ: 特技ごとに 使わない / 使う / よく使う */
type Switch = "off" | "on" | "favor";
const SWITCHES: { value: Switch; label: string; active: string }[] = [
  { value: "off", label: "使わない", active: "border-neutral-500 bg-neutral-200 dark:bg-neutral-700" },
  { value: "on", label: "使う", active: "border-emerald-500 bg-emerald-50 dark:bg-emerald-950" },
  { value: "favor", label: "よく使う", active: "border-amber-500 bg-amber-50 dark:bg-amber-950" },
];

/**
 * オートの設定（モンスターごと）: 作戦と、特技ごとのオートスイッチ（自動で行動するときに 使わない / 使う / よく使う）。
 * 戦闘のオート「作戦どおり」・複数回行動の 2 回目から・登録パーティとの対戦で相手として戦うときに使う
 */
export function AutoSettings({
  monsterId,
  initialTactic,
  initialOff,
  initialFavor,
  skills,
}: {
  monsterId: string;
  initialTactic: Tactic;
  initialOff: number[];
  initialFavor: number[];
  /** 使う特技（パッシブ以外） */
  skills: { id: number; name: string }[];
}) {
  const [tactic, setTactic] = useState<Tactic>(initialTactic);
  const [off, setOff] = useState<number[]>(initialOff);
  const [favor, setFavor] = useState<number[]>(initialFavor);
  const [error, setError] = useState<string | null>(null);

  const save = async (nextTactic: Tactic, nextOff: number[], nextFavor: number[]) => {
    const prev = { tactic, off, favor };
    // すぐに切り替え、保存に失敗したら元に戻す
    setTactic(nextTactic);
    setOff(nextOff);
    setFavor(nextFavor);
    setError(null);
    const { error } = await createClient().rpc("set_monster_auto", {
      p_monster_id: monsterId,
      p_tactic: nextTactic,
      p_auto_off_skills: nextOff,
      p_auto_favor_skills: nextFavor,
    });
    if (error) {
      setTactic(prev.tactic);
      setOff(prev.off);
      setFavor(prev.favor);
      setError(error.message);
      return;
    }
    notifyChanged();
  };

  const switchOf = (id: number): Switch => (off.includes(id) ? "off" : favor.includes(id) ? "favor" : "on");
  const setSwitch = (id: number, v: Switch) =>
    save(
      tactic,
      v === "off" ? [...off.filter((x) => x !== id), id] : off.filter((x) => x !== id),
      v === "favor" ? [...favor.filter((x) => x !== id), id] : favor.filter((x) => x !== id),
    );

  return (
    <section>
      <h2 className="mb-2 font-bold">オート</h2>
      {error && <p className="mb-2 rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">作戦</span>
        <select
          value={tactic}
          onChange={(e) => save(e.target.value as Tactic, off, favor)}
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
            オートスイッチ{" "}
            <span className="text-xs font-normal opacity-70">
              （自動で行動するとき。使わない: 選ばない / よく使う: 「使う」の倍くらい選びやすい）
            </span>
          </p>
          <ul className="space-y-1">
            {skills.map((k) => {
              const cur = switchOf(k.id);
              return (
                <li key={k.id} className="flex flex-wrap items-center gap-2">
                  <span className={`min-w-32 ${cur === "off" ? "opacity-50" : ""}`}>{k.name}</span>
                  <span className="inline-flex overflow-hidden rounded border border-black/20 dark:border-white/20" role="radiogroup" aria-label={`${k.name} のオートスイッチ`}>
                    {SWITCHES.map((sw) => (
                      <button
                        key={sw.value}
                        type="button"
                        role="radio"
                        aria-checked={cur === sw.value}
                        onClick={() => cur !== sw.value && setSwitch(k.id, sw.value)}
                        className={`border-l px-2 py-0.5 text-xs first:border-l-0 ${
                          cur === sw.value ? `${sw.active} font-bold` : "border-black/10 opacity-60 hover:opacity-100 dark:border-white/10"
                        }`}
                      >
                        {sw.label}
                      </button>
                    ))}
                  </span>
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
