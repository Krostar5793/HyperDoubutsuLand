import type { BattleEffect } from "@/lib/game/battle";
import { STAT_LABELS } from "@/lib/game/names";

/** 戦闘の演出で、カードに重ねて出すもの */
export type Popup = { id: number; text: string; tone: PopupTone };
export type PopupTone = "damage" | "crit" | "heal" | "miss" | "down" | "info" | "good";
export type CardFx = {
  acting?: boolean;
  banner?: { id: number; text: string };
  shakeId?: number;
  flash?: { id: number; tone: "damage" | "heal" | "info" };
  popups: Popup[];
};

export const POPUP_CLASS: Record<PopupTone, string> = {
  damage: "text-3xl text-red-600",
  crit: "text-4xl text-amber-500",
  heal: "text-3xl text-emerald-600",
  miss: "text-2xl text-neutral-500",
  down: "text-xl text-violet-600",
  info: "text-xl text-sky-600",
  good: "text-xl text-orange-600",
};

export const FLASH_CLASS = { damage: "bg-red-500", heal: "bg-emerald-400", info: "bg-sky-400" } as const;

const LEVEL_TEXT: Record<string, string> = {
  weak: "弱点！",
  resist: "いまひとつ",
  adapt: "ほぼ効かない",
  immune: "無効",
};

/**
 * 1 つの効果から、どのカードに何を出すかを決める
 *   popups: [カードの key, 文字, 色]
 */
export function effectVisual(e: BattleEffect): {
  popups: [string, string, PopupTone][];
  shake?: string;
  flash?: [string, "damage" | "heal" | "info"];
} {
  switch (e.kind) {
    case "damage": {
      const popups: [string, string, PopupTone][] = [];
      if (e.via === "reflected") popups.push([e.target, "はね返された！", "info"]);
      if (e.via === "tobacchiri") popups.push([e.target, "とばっちり！", "info"]);
      if (e.level && LEVEL_TEXT[e.level]) popups.push([e.target, LEVEL_TEXT[e.level], e.level === "weak" ? "good" : "miss"]);
      popups.push([e.target, e.crit ? `会心！ ${e.amount}` : `${e.amount}`, e.crit ? "crit" : "damage"]);
      return { popups, shake: e.amount > 0 ? e.target : undefined, flash: [e.target, "damage"] };
    }
    case "heal":
      return { popups: [[e.target, `${e.absorb ? "吸収 " : ""}+${e.amount}`, "heal"]], flash: [e.target, "heal"] };
    case "miss":
      return { popups: [[e.target, "MISS", "miss"]] };
    case "down":
      return {
        popups: [[e.target, e.changed ? `${STAT_LABELS[e.stat]}↓` : `${STAT_LABELS[e.stat]}はもう下がらない`, e.changed ? "down" : "miss"]],
        flash: e.changed ? [e.target, "info"] : undefined,
      };
    case "resist":
      return { popups: [[e.target, "効かなかった", "miss"]] };
    case "faint":
      return { popups: [[e.target, "たおれた", "miss"]] };
    case "time_up":
      return { popups: [[e.target, "時間切れ！", "crit"]], flash: [e.target, "damage"], shake: e.target };
    case "shielded":
      return { popups: [[e.target, "守られている", "miss"]], flash: [e.target, "info"] };
    case "shield_break":
      return { popups: [[e.target, "守りが消えた！", "good"]], flash: [e.target, "damage"], shake: e.target };
    case "phase":
      return { popups: [[e.target, e.name, "crit"]], flash: [e.target, "info"], shake: e.target };
    case "rage":
      return { popups: [[e.target, "💢 怒った！", "crit"]], flash: [e.target, "damage"], shake: e.target };
    case "charge":
      return e.name ? { popups: [[e.target, "力を溜めている…！", "info"]], flash: [e.target, "info"] } : { popups: [] };
    case "revive":
      return { popups: [[e.target, "復活！", "heal"]], flash: [e.target, "heal"] };
    case "enter":
      return { popups: [[e.target, "参戦！", "info"]], flash: [e.target, "info"] };
    case "switch":
      return { popups: [[e.in, "交代！", "info"]], flash: [e.in, "info"] };
    case "lineup":
      return { popups: e.in.map((k): [string, string, PopupTone] => [k, "参戦！", "info"]), flash: e.in[0] ? [e.in[0], "info"] : undefined };
    case "defend":
      return { popups: [[e.target, "防御", "info"]] };
    case "item":
      return { popups: [[e.target, "仲間になりやすくなった", "good"]], flash: [e.target, "info"] };
    case "nomp":
      return { popups: [[e.target, "MPが足りない", "miss"]] };
    case "reflect":
      return { popups: [[e.target, "反射！", "info"]], flash: [e.target, "info"] };
    case "tobacchiri":
      return { popups: [] };
    case "barrier":
      // 結界は画面上部の表示で見せる（カードには出さない）
      return { popups: [] };
    case "gamble":
      // ダイスの出目・スロットの絵柄を、使ったモンスターのカードに出す
      return {
        popups: [[e.target, e.dice !== undefined ? `出目 ${e.dice}` : `${(e.symbols ?? []).join(" ")}${e.matched ? " 揃った！" : ""}`, e.matched ? "good" : "info"]],
        flash: [e.target, "info"],
      };
    case "dissipated":
      return { popups: [[e.target, "霧散した", "miss"]] };
    case "mp":
      return e.gain !== undefined ? { popups: [[e.target, `MP +${e.gain}`, "info"]], flash: [e.target, "heal"] } : { popups: [] };
    case "up":
      return { popups: [[e.target, `${STAT_LABELS[e.stat]}↑`, "good"]], flash: [e.target, "info"] };
    case "upend":
      return { popups: [[e.target, `${STAT_LABELS[e.stat]}↑ 切れた`, "miss"]] };
    case "cure":
      return { popups: [[e.target, "すっきり！", "heal"]], flash: [e.target, "heal"] };
    case "buff":
      return { popups: [[e.target, `${STAT_LABELS[e.stat]}↑ +${e.percent}%`, "good"]], flash: [e.target, "info"] };
    case "buffend":
      return { popups: [[e.target, `${STAT_LABELS[e.stat]}↑ 切れた`, "miss"]] };
    case "ailment":
      return e.tick ? { popups: [[e.target, `${e.name} ${e.turns}`, "down"]] } : { popups: [[e.target, e.name, "down"]], flash: [e.target, "info"] };
    case "ailment_end":
      return e.quiet ? { popups: [] } : { popups: [[e.target, "治った", "heal"]] };
    case "endure":
      return { popups: [[e.target, "踏みとどまった！", "good"]], flash: [e.target, "info"] };
    // セリフはテキストボックスで出す（BattleView）
    case "line":
      return { popups: [] };
    case "skip":
      return { popups: [[e.target, "動けない", "miss"]] };
  }
}
