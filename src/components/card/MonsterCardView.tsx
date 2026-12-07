"use client";

import { MonsterImage } from "@/components/MonsterImage";
import { boxStyle, ElementBody } from "@/components/stage/ScreenRenderer";
import { StatusBadges } from "./StatusIcons";
import { cardSize, type ElementProps, type ScreenLayout, type UiElement } from "@/lib/ui/types";

/** カードに表示するモンスターの情報 */
export type CardData = {
  name: string;
  speciesName: string;
  imagePath: string | null;
  level: number;
  rank: string | null;
  /** HP・MP（戦闘のカードのみ） */
  hp?: number;
  maxHp?: number;
  mp?: number;
  maxMp?: number;
  /** HP・MP の数字を出すか（敵は出さない） */
  showNumbers?: boolean;
  /** ステータスダウン（例: { atk: 1 }） */
  downs?: Record<string, number>;
  /** 状態異常（混乱・毒など。名前と残りターン） */
  ailments?: { name: string; turns: number | null; stages?: number }[];
  /** ステータスアップ（段階） */
  ups?: Record<string, number>;
  /** ステータスアップの残りターン */
  upTurns?: Record<string, number>;
  /** 特技のステータスアップ（%）と残りのターン数 */
  buffs?: Record<string, { percent: number; turns: number }>;
};

function Bar({ label, value, max, color, showNumbers }: { label: string; value: number; max: number; color: string; showNumbers?: boolean }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="flex h-full w-full items-center gap-1.5">
      <span className="w-6 shrink-0">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/15 dark:bg-white/15">
        <div className={`h-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
      {showNumbers && (
        <span className="shrink-0 text-right tabular-nums">
          {value}/{max}
        </span>
      )}
    </div>
  );
}

const alignStyle = (p: ElementProps): React.CSSProperties => ({
  display: "flex",
  alignItems: "center",
  justifyContent: p.align === "right" ? "flex-end" : p.align === "center" ? "center" : "flex-start",
  whiteSpace: "nowrap",
  overflow: "hidden",
});

function part(e: UiElement, d: CardData): React.ReactNode {
  switch (e.props.widget) {
    case "card_icon":
      return <MonsterImage imagePath={d.imagePath} name={d.speciesName} size={Math.min(e.width, e.height)} />;
    case "card_name":
      return <span className="truncate">{d.name}</span>;
    case "card_level":
      return `Lv${d.level}`;
    case "card_rank":
      return d.rank ? `ランク ${d.rank}` : null;
    case "card_hp":
      return d.maxHp !== undefined ? (
        <Bar label="HP" value={d.hp ?? 0} max={d.maxHp} color="bg-emerald-500" showNumbers={d.showNumbers} />
      ) : null;
    case "card_mp":
      return d.maxMp !== undefined && d.showNumbers ? (
        <Bar label="MP" value={d.mp ?? 0} max={d.maxMp} color="bg-sky-500" showNumbers />
      ) : null;
    case "card_downs":
      // アイコンの大きさは、UI エディタで置いた枠の高さに合わせる
      return <StatusBadges downs={d.downs} ups={d.ups} upTurns={d.upTurns} buffs={d.buffs} ailments={d.ailments} size={Math.max(12, Math.min(e.height - 2, 40))} />;
    default:
      return null;
  }
}

/** カードの部品 1 つ（アイコン・名前・HP バーなど）。大きさは親に合わせる */
export function CardPart({ element, data }: { element: UiElement; data: CardData }) {
  return (
    <div
      className="h-full w-full"
      style={{
        fontSize: 12,
        ...boxStyle(element.props),
        ...alignStyle(element.props),
        // ステータスのアイコンは、段階の数字や説明が枠から少しはみ出してもよい
        ...(element.props.widget === "card_downs" ? { overflow: "visible" } : {}),
      }}
    >
      {part(element, data)}
    </div>
  );
}

/**
 * UI エディタで作ったデザインでモンスターのカードを描く（ゲーム画面とエディタで共通）。
 * カードの大きさは「カードの枠」の大きさ。
 * stretch（px）を指定すると、カードを右へそのぶん伸ばす（サイズ 2 以上のモンスターを、枠いくつぶんかの幅で見せるため）。
 *   ・カードの真ん中より右から始まる部品（レベルなど）は、そのぶん右へずらす
 *   ・真ん中をまたぐ部品（名前・HP / MP のゲージなど）は、そのぶん長くする
 *   ・左側だけにある部品（アイコンなど）はそのまま
 */
export function MonsterCardView({ layout, data, stretch = 0 }: { layout: ScreenLayout; data: CardData; stretch?: number }) {
  const size = cardSize(layout);
  const frame = layout.elements.find((e) => e.props.widget === "card_frame");
  const middle = size.width / 2;
  return (
    <div
      className="relative shrink-0 text-left"
      style={{ width: size.width + stretch, height: size.height, ...(frame ? boxStyle(frame.props) : {}) }}
    >
      {layout.elements
        .filter((e) => e.props.widget !== "card_frame")
        .map((e) => {
          const shift = stretch > 0 && e.x >= middle ? stretch : 0;
          const grow = stretch > 0 && e.x < middle && e.x + e.width > middle ? stretch : 0;
          const pos: React.CSSProperties = {
            position: "absolute",
            left: e.x + shift,
            top: e.y,
            width: e.width + grow,
            height: e.height,
            zIndex: e.z_index,
          };
          if (e.type === "widget") {
            return (
              <div key={e.id} style={pos}>
                <CardPart element={e} data={data} />
              </div>
            );
          }
          return (
            <div key={e.id} style={pos}>
              <ElementBody element={e} />
            </div>
          );
        })}
    </div>
  );
}
