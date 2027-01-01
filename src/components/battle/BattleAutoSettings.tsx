"use client";

import { useState } from "react";
import { FIGHT, TACTICS, type Tactic } from "@/lib/game/battle";

/** オート: しない / ラッシュ（全員「戦う」）/ 作戦どおり（モンスターごとの作戦とオートスイッチで選ぶ） */
export type AutoMode = "off" | "rush" | "tactics";
/** まとめて切り替える作戦（individual ならモンスターごとの作戦） */
export type TeamTactic = "individual" | Tactic;

// この端末（ブラウザ）に覚えておく。戦闘画面・編成画面・探索のポーズで同じものを使う
export function loadAuto(): AutoMode {
  try {
    const v = localStorage.getItem("battleAuto");
    return v === "rush" || v === "tactics" ? v : "off";
  } catch {
    return "off";
  }
}
export function saveAuto(v: AutoMode) {
  try {
    localStorage.setItem("battleAuto", v);
  } catch {
    // 保存できなくても続ける
  }
}
export function loadTeamTactic(): TeamTactic {
  try {
    const v = localStorage.getItem("battleTactic");
    return v && v in TACTICS ? (v as Tactic) : "individual";
  } catch {
    return "individual";
  }
}
export function saveTeamTactic(v: TeamTactic) {
  try {
    localStorage.setItem("battleTactic", v);
  } catch {
    // 保存できなくても続ける
  }
}

const box = "rounded border border-black/20 bg-transparent px-1 py-0.5 dark:border-white/20";

/** 戦闘のオートと作戦（次の戦闘から。編成画面・探索のポーズで変える） */
export function BattleAutoSettings() {
  const [auto, setAuto] = useState<AutoMode>(loadAuto);
  const [tactic, setTactic] = useState<TeamTactic>(loadTeamTactic);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
      <span className="font-semibold">戦闘のオート</span>
      <label className="flex items-center gap-2">
        オート
        <select
          value={auto}
          onChange={(e) => {
            const v = e.target.value as AutoMode;
            setAuto(v);
            saveAuto(v);
          }}
          className={box}
        >
          <option value="off">しない</option>
          <option value="rush">ラッシュ（全員「{FIGHT.name}」）</option>
          <option value="tactics">作戦どおり</option>
        </select>
      </label>
      <label className="flex items-center gap-2">
        作戦
        <select
          value={tactic}
          onChange={(e) => {
            const v = e.target.value as TeamTactic;
            setTactic(v);
            saveTeamTactic(v);
          }}
          className={box}
          title="オート「作戦どおり」と、複数回行動の 2 回目からの自動の行動に使います"
        >
          <option value="individual">それぞれの作戦</option>
          {(Object.keys(TACTICS) as Tactic[]).map((k) => (
            <option key={k} value={k}>
              みんな{TACTICS[k]}
            </option>
          ))}
        </select>
      </label>
      <span className="w-full text-xs opacity-70">次の戦闘から使います（戦闘中も戦闘画面で変えられます）。この端末に覚えておきます。</span>
    </div>
  );
}
