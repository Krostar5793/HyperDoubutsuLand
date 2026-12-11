"use client";

import { useState, useTransition } from "react";
import { baseDamage, levelDamageRate } from "@/lib/game/battle";
import { statsAt } from "@/lib/game/growth";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Level = { code: string; name: string; effect: string; multiplier: number };
type LevelDamage = { start: number; end: number; rate: number };

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** 耐性の段階ごとの説明（倍率をどこにかけるか） */
const HELP: Record<string, string> = {
  damage: "ダメージにかける倍率（状態異常は付与率にかける）",
  absorb: "ダメージのこの倍率ぶん HP を回復する",
  reflect: "この倍率をかけて、使い手に跳ね返す",
};

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
/** 目安: 図鑑の値が HP 650・攻撃 340・防御 340（全ランクの平均くらい）のモンスターどうしで、威力 100 の特技 */
const SAMPLE = { rank: "C", hp: 650, mp: 100, atk: 340, def: 340, int: 300, spd: 300 };
const SAMPLE_LEVELS = [10, 30, 40, 50, 70, 99];

export function BattleSettingsEditor({ levels, levelDamage }: { levels: Level[]; levelDamage: LevelDamage }) {
  // 入力中の文字（空にしたり「1.」と打ったりできるように）
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(levels.map((l) => [l.code, String(l.multiplier)])));
  const [ld, setLd] = useState<Record<keyof LevelDamage, string>>({
    start: String(levelDamage.start),
    end: String(levelDamage.end),
    rate: String(levelDamage.rate),
  });
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const validLevel = (code: string) => Number.isFinite(num(text[code] ?? "")) && num(text[code]) >= 0;
  const current: LevelDamage = { start: Math.floor(num(ld.start)), end: Math.floor(num(ld.end)), rate: num(ld.rate) };
  const ldError =
    !Number.isFinite(current.start) || !Number.isFinite(current.end) || current.start < 1 || current.end > 999
      ? "レベルは 1〜999 にしてください"
      : current.end < current.start
        ? "「ここまでで」のレベルは、「ここから」以上にしてください"
        : !(current.rate > 0 && current.rate <= 10)
          ? "倍率は 0 より大きく 10 以下にしてください"
          : null;

  const save = () => {
    setMessage(null);
    const bad = levels.filter((l) => !validLevel(l.code)).map((l) => l.name);
    if (bad.length) return setMessage({ text: `${bad.join("・")} の倍率は 0 以上の数字にしてください`, error: true });
    if (ldError) return setMessage({ text: ldError, error: true });
    startTransition(async () => {
      const { error } = await createClient().rpc("save_battle_settings", {
        p_levels: Object.fromEntries(levels.map((l) => [l.code, num(text[l.code])])),
        p_settings: { level_damage_start: current.start, level_damage_end: current.end, level_damage_rate: current.rate },
      });
      if (error) return setMessage({ text: error.message, error: true });
      notifyChanged();
      setMessage({ text: "保存しました（次に始まる戦闘から使われます）" });
    });
  };

  return (
    <div className="max-w-3xl space-y-6 p-4">
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}

      <section className="space-y-2 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-semibold">耐性ごとの倍率</h2>
        <p className="text-xs opacity-70">属性・特技のタイプ・状態異常への耐性で共通です。</p>
        <table className="text-sm">
          <tbody>
            {levels.map((l) => (
              <tr key={l.code} className="border-t border-black/10 dark:border-white/10">
                <td className="px-2 py-1 font-bold">{l.name}</td>
                <td className="px-2 py-1">
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={text[l.code] ?? ""}
                    onChange={(e) => setText((t) => ({ ...t, [l.code]: e.target.value }))}
                    className={`${box} w-24 ${validLevel(l.code) ? "" : "border-red-500"}`}
                  />{" "}
                  倍
                </td>
                <td className="px-2 py-1 text-xs opacity-60">{HELP[l.effect] ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="space-y-3 rounded-xl bg-white p-4 dark:bg-neutral-950">
        <h2 className="font-semibold">レベルによるダメージの倍率</h2>
        <p className="text-xs opacity-70">
          使い手のレベルが上がると、攻撃の特技・「戦う」のダメージと、回復の特技の回復量をこの倍率まで下げます（そのあいだはまっすぐ変わる）。
          区間（ステータスごとのダメージ）を決めた特技と、アイテムの回復には、かけません。
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Lv</span>
          <input type="number" min={1} max={999} value={ld.start} onChange={(e) => setLd({ ...ld, start: e.target.value })} className={`${box} w-20`} />
          <span>までは 1 倍、Lv</span>
          <input type="number" min={1} max={999} value={ld.end} onChange={(e) => setLd({ ...ld, end: e.target.value })} className={`${box} w-20`} />
          <span>からは</span>
          <input type="number" min={0.05} max={10} step={0.05} value={ld.rate} onChange={(e) => setLd({ ...ld, rate: e.target.value })} className={`${box} w-20`} />
          <span>倍</span>
        </div>
        {ldError ? (
          <p className="text-xs text-red-600">{ldError}</p>
        ) : (
          <table className="text-xs">
            <thead>
              <tr className="text-left opacity-70">
                <th className="px-2 py-1">レベル</th>
                <th className="px-2 py-1">倍率</th>
                <th className="px-2 py-1">ダメージの目安</th>
                <th className="px-2 py-1">何回で倒れるか</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_LEVELS.map((lv) => {
                const st = statsAt(SAMPLE, { level: lv, ...NO_ALLOC });
                const rate = levelDamageRate(current, lv);
                const dmg = Math.max(1, Math.floor(baseDamage(st.atk, st.def, 100) * rate));
                return (
                  <tr key={lv} className="border-t border-black/10 tabular-nums dark:border-white/10">
                    <td className="px-2 py-1">Lv{lv}</td>
                    <td className="px-2 py-1">{Math.round(rate * 100) / 100} 倍</td>
                    <td className="px-2 py-1">{dmg}（HP {st.hp}）</td>
                    <td className="px-2 py-1">{Math.ceil(st.hp / dmg)} 回</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="text-xs opacity-60">目安は、図鑑の値が HP 650・攻撃 340・防御 340 のモンスターどうしで、威力 100 の特技（LP・装備・耐性なし）。</p>
      </section>

      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
