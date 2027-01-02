import type { CounterDef, StatusTrigger } from "./battle";
import { damageTakenTargetText, type CountSpec, type SkillMod } from "./passives";

/**
 * 戦闘で使う形になったパッシブ特技・装備の効果（Fighter の skillMods・multiAction など）を、画面に出す文にする。
 * 闘技場の公開パーティの詳細（「その他の効果」）で使う。ステータス・耐性・消費 MP はほかの欄に出すので、ここには出さない
 */
export type FighterEffects = {
  skillMods?: SkillMod[];
  multiAction?: CountSpec | null;
  evasion?: number;
  actionSpeed?: number;
  /** 受けるダメージの倍率（1 なら変化なし） */
  damageTaken?: number;
  /** 属性・特技のタイプを指定した被ダメージ減少 */
  damageTakenBy?: { elementId: number | null; typeId: number | null; rate: number }[];
  endure?: number | null;
  statusTriggers?: StatusTrigger[];
  counters?: CounterDef[];
};

export type EffectNames = {
  skills?: Record<string | number, string>;
  elements?: Record<string | number, string>;
  statusEffects?: Record<string | number, string>;
  skillTypes?: Record<string | number, string>;
};

const CATEGORY: Record<string, string> = { attack: "攻撃の特技", heal: "回復の特技", support: "補助の特技" };
const signed = (v: number) => (v >= 0 ? `+${v}` : `${v}`);
const round = (v: number) => Math.round(v * 100) / 100;

/**
 * 強化がかかる特技（「火属性の特技」「戦う」など）。withFight: 複数回ヒット・会心率・命中率・状態異常の相手へのダメージは、
 * すべて・攻撃のときに「戦う」も含む（passives.ts の matchesWithFight）
 */
function targetOf(m: SkillMod, n: EffectNames, withFight = false): string {
  if (m.category === "fight") return "「戦う」";
  if (m.skillId !== undefined) return `「${n.skills?.[m.skillId] ?? "？"}」`;
  if (m.elementId !== undefined) return `${n.elements?.[m.elementId] ?? "？"}属性の特技`;
  if (m.typeId !== undefined) return `${n.skillTypes?.[m.typeId] ?? "？"}タイプの特技`;
  const fight = withFight && (m.category === undefined || m.category === "attack") ? "と「戦う」" : "";
  if (m.category !== undefined) return `${CATEGORY[m.category] ?? "特技"}${fight}`;
  return `すべての特技${fight}`;
}

/** タイプで絞る効果の対象（null ならすべての攻撃） */
const attackBy = (typeId: number | null, n: EffectNames) =>
  typeId != null ? `${n.skillTypes?.[typeId] ?? "？"}タイプの特技` : "攻撃（「戦う」も含む）";

function describeMod(m: SkillMod, n: EffectNames): string | null {
  const t = targetOf(m, n, m.kind === "hits" || m.kind === "crit" || m.kind === "accuracy" || m.kind === "status");
  const unit = m.mode === "fixed" ? "" : "%";
  switch (m.kind) {
    // 消費 MP は特技の欄に反映して出す
    case "mp":
      return null;
    case "power":
      return `${t}の威力 ${signed(m.value)}%`;
    case "chance":
      return `${t}の状態異常の付与率 ${signed(m.value)}%`;
    case "crit":
      return `${t}の会心率 ${signed(m.value)}${unit}`;
    case "accuracy":
      return `${t}の命中率 ${signed(m.value)}`;
    case "hits": {
      const min = m.min ?? 1;
      const max = Math.max(min, m.max ?? min);
      return `${t}が ${min === max ? `${min}` : `${min}〜${max}`} 回ヒット${min === max ? "" : `（追加の確率 ${m.value}%）`}`;
    }
    case "status":
      return `${n.statusEffects?.[m.statusId ?? ""] ?? "？"}の相手への${t}のダメージ ${signed(m.value)}%`;
  }
  return null;
}

export function describeFighterEffects(f: FighterEffects, n: EffectNames = {}): string[] {
  const lines: string[] = [];
  for (const m of f.skillMods ?? []) {
    const line = describeMod(m, n);
    if (line) lines.push(line);
  }
  const ma = f.multiAction;
  if (ma && ma.max > 1) {
    lines.push(`1 ターンに ${ma.min === ma.max ? `${ma.min}` : `${ma.min}〜${ma.max}`} 回行動${ma.min === ma.max ? "" : `（追加の確率 ${ma.chance}%）`}`);
  }
  if (f.evasion) lines.push(`回避率 ${signed(f.evasion)}`);
  if (f.actionSpeed) lines.push(`行動の素早さ ${signed(f.actionSpeed)}%`);
  if (f.damageTaken !== undefined && f.damageTaken !== 1) {
    const pct = round((1 - f.damageTaken) * 100);
    lines.push(pct >= 0 ? `受けるダメージ ${pct}% 減` : `受けるダメージ ${-pct}% 増`);
  }
  for (const d of f.damageTakenBy ?? []) {
    const pct = round((1 - d.rate) * 100);
    const by = damageTakenTargetText(d.elementId, d.typeId, n as { elements?: Record<string, string>; skillTypes?: Record<string, string> });
    lines.push(pct >= 0 ? `${by}受けるダメージ ${pct}% 減` : `${by}受けるダメージ ${-pct}% 増`);
  }
  if (f.endure != null) {
    lines.push(`死に至るダメージを受けても HP 1 で生き残る（${n.statusEffects?.[f.endure] ?? "？"}。戦闘ごとに 1 回）`);
  }
  for (const t of f.statusTriggers ?? []) {
    const status = n.statusEffects?.[t.statusId] ?? "？";
    lines.push(
      t.when === "attack"
        ? `${attackBy(t.typeId, n)}が当たると、相手を ${t.chance}% で${status}にする`
        : `${attackBy(t.typeId, n)}で攻撃されると、攻撃してきた相手を ${t.chance}% で${status}にする`,
    );
  }
  for (const c of f.counters ?? []) {
    const power =
      c.mode === "mirror" ? "相手の攻撃と同じ威力" : c.mode === "range" ? `威力 ${c.min}〜${c.max}（ランダム）` : `威力 ${c.power}`;
    const rate = c.chance !== undefined && c.chance < 100 ? `${c.chance}% の確率で` : "";
    lines.push(`${attackBy(c.typeId, n)}を受けたら、${rate}攻撃してきた相手に反撃（${power}）`);
  }
  return lines;
}
