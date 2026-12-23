"use client";

import { NumberInput } from "@/components/NumberInput";
import { statCurveValue, type StatCurve } from "@/lib/game/battle";

const box = "w-20 rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const num = (v: string) => (v === "" || Number.isNaN(Number(v)) ? 0 : Number(v));

/**
 * ステータスの値に応じた基礎ダメージ（回復量）の区間。
 * 区間の中はまっすぐ変わり、外は端の値で止まる。攻撃では相手の防御を引かない
 */
export function StatCurveEditor({
  curve,
  statLabel,
  heal,
  onChange,
}: {
  curve: StatCurve;
  statLabel: string;
  heal: boolean;
  onChange: (c: StatCurve) => void;
}) {
  const what = heal ? "回復量" : "基礎ダメージ";
  const update = (i: number, patch: Partial<StatCurve[number]>) => onChange(curve.map((c, j) => (i === j ? { ...c, ...patch } : c)));
  const add = () => {
    const last = curve[curve.length - 1];
    onChange([...curve, last ? { from: last.to, to: last.to + 100, min: last.max, max: last.max + 50 } : { from: 0, to: 100, min: 10, max: 50 }]);
  };
  const valid = curve.filter((c) => c.to > c.from);
  const samples = valid.length
    ? Array.from(new Set([Math.min(...valid.map((c) => c.from)), ...valid.map((c) => c.to), ...valid.map((c) => (c.from + c.to) / 2)])).sort((a, b) => a - b)
    : [];

  return (
    <div className="col-span-2 space-y-1">
      <span className="font-semibold">{what}の区間（空なら威力で計算）</span>
      <p className="text-xs opacity-70">
        {statLabel}が「から〜まで」の間のとき、{what}が「最小〜最大」の間でまっすぐ変わります。一番下の区間より低ければその最小、区間のすき間や一番上より高ければ手前の区間の最大で止まります。
        {heal ? "" : "相手の防御は引きません（揺れ・会心・耐性・威力の変化・防御コマンドはかかります）。"}
      </p>
      {curve.map((c, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1 text-sm">
          <span>{statLabel}</span>
          <NumberInput value={c.from} onChange={(e) => update(i, { from: num(e.target.value) })} className={box} />
          <span>〜</span>
          <NumberInput value={c.to} onChange={(e) => update(i, { to: num(e.target.value) })} className={box} />
          <span>のとき {what}</span>
          <NumberInput min={0} value={c.min} onChange={(e) => update(i, { min: Math.max(0, num(e.target.value)) })} className={box} />
          <span>〜</span>
          <NumberInput min={0} value={c.max} onChange={(e) => update(i, { max: Math.max(0, num(e.target.value)) })} className={box} />
          <button type="button" onClick={() => onChange(curve.filter((_, j) => j !== i))} className="rounded px-2 py-1 text-xs hover:bg-black/10 dark:hover:bg-white/10">
            削除
          </button>
          {!(c.to > c.from) && <span className="text-xs text-red-600">「〜まで」を大きくしてください</span>}
        </div>
      ))}
      <button type="button" onClick={add} className="rounded border border-black/20 px-2 py-1 text-xs hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10">
        区間を追加
      </button>
      {samples.length > 0 && (
        <p className="text-xs opacity-70">
          目安: {samples.map((v) => `${statLabel} ${Math.round(v)} → ${Math.round(statCurveValue(valid, v))}`).join(" / ")}
        </p>
      )}
    </div>
  );
}
