"use client";

import { NumberInput } from "@/components/NumberInput";
import { useMemo, useState, useTransition } from "react";
import { baseDamage } from "@/lib/game/battle";
import { statsAt, type Stats } from "@/lib/game/growth";
import type { RankTable } from "@/lib/game/ranks";
import { applySizeRates, type SizeRule } from "@/lib/game/size";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Level = { code: string; name: string; effect: string; multiplier: number };
/** 目安の計算に使う図鑑の値 */
export type SimSpecies = { id: number; name: string; rank: string | null; size: number | null } & Record<"hp" | "mp" | "atk" | "def" | "int" | "spd", number | null>;

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

/** 耐性の段階ごとの説明（倍率をどこにかけるか） */
const HELP: Record<string, string> = {
  damage: "ダメージにかける倍率（状態異常は付与率にかける）",
  absorb: "ダメージのこの倍率ぶん HP を回復する",
  reflect: "この倍率をかけて、使い手に跳ね返す",
};

const NO_ALLOC = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
const SIM_LEVELS = [10, 30, 50, 70, 99];

/** 並べた値の中央値・下から 25% */
const quantile = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor((s.length - 1) * p)] : 0;
};

/**
 * 図鑑のすべてのモンスターどうし（同じレベル・LP なし・ランクの成長倍率とサイズの倍率込み）で、
 * 何回で倒れるか（倍率 1 のとき）。中央値と、早く倒れる側 25%
 */
function simulate(species: SimSpecies[], ranks: RankTable, sizes: SizeRule[], powers: { atk: number; int: number }) {
  return SIM_LEVELS.map((level) => {
    const list: Stats[] = species.map((s) => applySizeRates(statsAt(s, { level, ...NO_ALLOC }, ranks), s.size ?? 1, sizes));
    const hits = (stat: "atk" | "int", power: number) => {
      const out: number[] = [];
      for (const a of list) for (const d of list) if (a !== d) out.push(d.hp / Math.max(1, baseDamage(a[stat], d.def, power)));
      return out;
    };
    const dmg: number[] = [];
    for (const a of list) for (const d of list) if (a !== d) dmg.push(baseDamage(a.atk, d.def, powers.atk));
    return {
      level,
      hp: quantile(list.map((s) => s.hp), 0.5),
      atk: quantile(list.map((s) => s.atk), 0.5),
      fight: hits("atk", 100),
      physical: hits("atk", powers.atk),
      magic: hits("int", powers.int),
      dmg: quantile(dmg, 0.5),
    };
  });
}

export function BattleSettingsEditor({
  levels,
  damageRate,
  species,
  ranks,
  sizes,
  powers,
}: {
  levels: Level[];
  damageRate: number;
  species: SimSpecies[];
  ranks: RankTable;
  sizes: SizeRule[];
  powers: { atk: number; int: number };
}) {
  // 入力中の文字（空にしたり「1.」と打ったりできるように）
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(levels.map((l) => [l.code, String(l.multiplier)])));
  const [rateText, setRateText] = useState(String(damageRate));
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const validLevel = (code: string) => Number.isFinite(num(text[code] ?? "")) && num(text[code]) >= 0;
  const rate = num(rateText);
  const rateError = !(rate > 0 && rate <= 10) ? "倍率は 0 より大きく 10 以下にしてください" : null;
  // 倍率 1 のときの目安（倍率は、ダメージに比例するので回数を割るだけ）
  const sim = useMemo(() => simulate(species, ranks, sizes, powers), [species, ranks, sizes, powers]);

  const save = () => {
    setMessage(null);
    const bad = levels.filter((l) => !validLevel(l.code)).map((l) => l.name);
    if (bad.length) return setMessage({ text: `${bad.join("・")} の倍率は 0 以上の数字にしてください`, error: true });
    if (rateError) return setMessage({ text: rateError, error: true });
    startTransition(async () => {
      const { error } = await createClient().rpc("save_battle_settings", {
        p_levels: Object.fromEntries(levels.map((l) => [l.code, num(text[l.code])])),
        p_settings: { damage_rate: rate },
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
                  <NumberInput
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
        <h2 className="font-semibold">全体のダメージの倍率</h2>
        <p className="text-xs opacity-70">
          攻撃の特技・「戦う」のダメージと、回復の特技の回復量にかけます（どのレベルでも同じ）。
          区間（ステータスごとのダメージ）を決めた特技と、アイテムの回復には、かけません。
        </p>
        <label className="flex items-center gap-2 text-sm">
          <NumberInput min={0.05} max={10} step={0.05} value={rateText} onChange={(e) => setRateText(e.target.value)} className={`${box} w-24 ${rateError ? "border-red-500" : ""}`} />
          <span>倍</span>
        </label>
        {rateError ? (
          <p className="text-xs text-red-600">{rateError}</p>
        ) : (
          <table className="text-xs">
            <thead>
              <tr className="text-left opacity-70">
                <th className="px-2 py-1">レベル</th>
                <th className="px-2 py-1">HP / 攻撃（中央値）</th>
                <th className="px-2 py-1">ダメージ（物理）</th>
                <th className="px-2 py-1">戦う</th>
                <th className="px-2 py-1">物理の特技（威力 {powers.atk}）</th>
                <th className="px-2 py-1">魔法の特技（威力 {powers.int}）</th>
              </tr>
            </thead>
            <tbody>
              {sim.map((r) => {
                // 何回で倒れるか（中央値・早く倒れる側 25%）
                const cell = (a: number[]) => `${(quantile(a, 0.5) / rate).toFixed(1)} 回（${(quantile(a, 0.25) / rate).toFixed(1)}）`;
                return (
                  <tr key={r.level} className="border-t border-black/10 tabular-nums dark:border-white/10">
                    <td className="px-2 py-1">Lv{r.level}</td>
                    <td className="px-2 py-1">{r.hp} / {r.atk}</td>
                    <td className="px-2 py-1">{Math.floor(r.dmg * rate)}</td>
                    <td className="px-2 py-1">{cell(r.fight)}</td>
                    <td className="px-2 py-1">{cell(r.physical)}</td>
                    <td className="px-2 py-1">{cell(r.magic)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="text-xs opacity-60">
          目安は、図鑑の全モンスターどうしを同じレベルで戦わせたときに何回で倒れるか（中央値。かっこは早く倒れる側 25%）。
          ランクの成長倍率・サイズの倍率込みで、LP・合成のボーナス・パッシブ・装備・耐性・会心は入れていません。威力は、区間のない攻撃の特技の平均です。
        </p>
      </section>

      <button onClick={save} disabled={pending} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
        {pending ? "保存中…" : "保存"}
      </button>
    </div>
  );
}
