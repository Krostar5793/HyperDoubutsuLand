"use client";

import { AllyRow, BattleLogList, CommandButton, EnemyRow, FighterCard } from "@/components/battle/parts";
import { CardPart, type CardData } from "@/components/card/MonsterCardView";
import { GuideWindowBody } from "@/components/GuideModal";
import type { Fighter } from "@/lib/game/battle";
import { WIDGETS, type UiElement, type WidgetKind } from "@/lib/ui/types";

/** UI エディタで、表示領域の中に見本を表示する（見た目の確認用。操作はできない） */

const fighter = (key: string, side: Fighter["side"], name: string, hp: number, max: number, o: Partial<Fighter> = {}): Fighter => ({
  key,
  side,
  name,
  speciesId: 1,
  monsterId: null,
  level: 12,
  rank: "C",
  expMultiplier: 1,
  isBoss: false,
  slot: 1,
  stats: { hp: max, mp: 40, atk: 50, def: 40, int: 30, spd: 30 },
  hp,
  mp: 28,
  onField: true,
  fainted: false,
  defending: false,
  downs: { atk: 0, def: 0, int: 0, spd: 0 },
  skillIds: [],
  elementResist: {},
  statusResist: {},
  ...o,
});

const ENEMIES = [
  fighter("e1", "enemy", "野生のぷにスライム A", 30, 60),
  fighter("e2", "enemy", "野生のぷにスライム B", 60, 60, { downs: { atk: 1, def: 0, int: 0, spd: 0 } }),
  fighter("e3", "enemy", "野生のはっぱリス", 45, 80),
];
const ALLIES = [
  fighter("a1", "ally", "ひのこウサギ", 120, 150),
  fighter("a2", "ally", "いわガメ", 200, 220),
  fighter("a3", "ally", "はっぱリス", 40, 130, { downs: { atk: 0, def: 2, int: 0, spd: 0 }, ups: { atk: { stages: 1, turns: 2 } } }),
  fighter("a4", "ally", "ぷにスライム", 0, 90, { fainted: true }),
];

/** カードのデザインの見本に使うモンスター（画像は、図鑑に画像のある種族があればそれを使う） */
export const sampleCard = (imagePath: string | null): CardData => ({
  name: "ひのこウサギ",
  speciesName: "ひのこウサギ",
  imagePath,
  level: 12,
  rank: "C",
  hp: 96,
  maxHp: 150,
  mp: 28,
  maxMp: 40,
  showNumbers: true,
  downs: { atk: 2, def: 0, int: 0, spd: 0 },
  ups: { spd: 1 },
  upTurns: { spd: 3 },
});

export function WidgetPreview({ element, sampleImage = null }: { element: UiElement; sampleImage?: string | null }) {
  const widget: WidgetKind | undefined = element.props.widget;
  if (widget?.startsWith("card_")) {
    return widget === "card_frame" ? null : <CardPart element={element} data={sampleCard(sampleImage)} />;
  }
  switch (widget) {
    case "battle_enemies":
      return <EnemyRow enemies={ENEMIES}>{(f) => <FighterCard key={f.key} f={f} />}</EnemyRow>;
    case "battle_allies":
      return <AllyRow allies={ALLIES}>{(f) => <FighterCard key={f.key} f={f} active={f.key === "a1"} />}</AllyRow>;
    case "battle_log":
      return (
        <BattleLogList
          log={[
            ["ひのこウサギ の ひのこ！", "野生のぷにスライム A に 30 のダメージ！"],
            ["野生のはっぱリス の攻撃！", "はっぱリス に 12 のダメージ！", "いわガメ は身を守っている。"],
          ]}
        />
      );
    case "battle_commands":
      return (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold opacity-70">はじまりの草原 — 戦闘</p>
          <p className="font-bold">ひのこウサギ はどうする？</p>
          <div className="grid grid-cols-2 gap-2">
            {["戦う", "特技", "アイテム", "防御", "交代"].map((c) => (
              <CommandButton key={c}>{c}</CommandButton>
            ))}
          </div>
        </div>
      );
    case "battle_result":
      return (
        <div className="flex h-full flex-col gap-2 text-sm">
          <p className="text-lg font-bold">戦闘に勝利した！</p>
          <p>ひのこウサギ +24 EXP（Lv が 1 上がった！）　いわガメ +24 EXP</p>
          <p className="font-semibold text-emerald-700">ぷにスライム Lv3 が仲間になった！</p>
          <div className="mt-auto">
            <span className="inline-block rounded-md bg-emerald-600 px-4 py-2 font-medium text-white">探索を続ける</span>
          </div>
        </div>
      );
    case "guide_window":
      return (
        <GuideWindowBody
          guide={{
            key: "sample",
            title: "ガイドの見出し",
            body: "ここにガイドの文章が入ります。文字の大きさや色、背景の画像は、右の「見た目」で変えられます。",
          }}
        />
      );
    default:
      return (
        <div className="flex h-full w-full items-center justify-center text-xl font-semibold opacity-60">
          {widget ? WIDGETS[widget] : "表示領域"}
        </div>
      );
  }
}
