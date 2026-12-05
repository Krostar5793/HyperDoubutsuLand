"use client";

import { createContext, useContext, useRef, useState } from "react";
import { publicImageUrl } from "@/lib/game/storage";
import { iconKey, type StatusIconMap } from "@/lib/ui/status-icons";

/** ステータスの上下のアイコン画像を、画面のどこからでも使えるようにする */
const Ctx = createContext<StatusIconMap>({});

export function StatusIconProvider({ value, children }: { value: StatusIconMap; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 登録されているアイコン（key → Storage のパス） */
export const useStatusIcons = () => useContext(Ctx);

const STAT_NAME: Record<string, string> = { atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };
const STAT_SHORT: Record<string, string> = { atk: "攻", def: "防", int: "賢", spd: "速" };

/** アイコン 1 つ（画像がなければ仮のアイコン: 色付きの四角に「攻↓」など） */
export function StatusIcon({ stat, dir, size, imagePath }: { stat: string; dir: "up" | "down"; size: number; imagePath?: string | null }) {
  const url = publicImageUrl(imagePath);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="block object-contain" style={{ width: size, height: size }} draggable={false} />;
  }
  return (
    <span
      className={`flex items-center justify-center rounded font-bold leading-none text-white ${dir === "down" ? "bg-rose-500" : "bg-sky-500"}`}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.floor(size * 0.42)) }}
    >
      {STAT_SHORT[stat] ?? stat}
      {dir === "down" ? "↓" : "↑"}
    </span>
  );
}

type Badge = { stat: string; dir: "up" | "down"; stages: number; turns?: number; buff?: { percent: number; turns: number }; label: string | null };

/**
 * カードに出すステータスの上下（アイコン＋段階の数字）。アップとダウンは差し引きで 1 つにまとめる。
 * カーソルを合わせる（スマホは長押し）と「攻撃 2 段階ダウン」のように詳しく出る
 */
export function StatusBadges({
  downs,
  ups,
  upTurns,
  buffs,
  ailments,
  size,
}: {
  downs?: Record<string, number>;
  ups?: Record<string, number>;
  upTurns?: Record<string, number>;
  /** 特技のステータスアップ（%）。あれば数字は「+30%」のように % で出す（段階 1 = 20% として差し引き） */
  buffs?: Record<string, { percent: number; turns: number }>;
  /** 状態異常（混乱・毒など）。名前の札で出す */
  ailments?: { name: string; turns: number | null; stages?: number }[];
  size: number;
}) {
  const icons = useContext(Ctx);
  const [open, setOpen] = useState<string | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  const net: Record<string, number> = {};
  for (const [k, v] of Object.entries(downs ?? {})) net[k] = (net[k] ?? 0) - v;
  for (const [k, v] of Object.entries(ups ?? {})) net[k] = (net[k] ?? 0) + v;
  const stats = [...new Set([...Object.keys(net), ...Object.keys(buffs ?? {})])];
  const badges: Badge[] = stats.flatMap((stat): Badge[] => {
    const v = net[stat] ?? 0;
    const buff = buffs?.[stat];
    if (!buff || buff.percent === 0) {
      if (v === 0) return [];
      return [{ stat, dir: v > 0 ? "up" : "down", stages: Math.abs(v), turns: v > 0 ? upTurns?.[stat] : undefined, label: Math.abs(v) > 1 ? String(Math.abs(v)) : null }];
    }
    // 段階（1 段階 = 20%）と特技のアップ（%）を差し引きして、% で出す
    const percent = v * 20 + buff.percent;
    if (percent === 0) return [];
    return [{ stat, dir: percent > 0 ? "up" : "down", stages: Math.abs(v), turns: v > 0 ? upTurns?.[stat] : undefined, buff, label: `${Math.abs(percent)}%` }];
  });
  if (badges.length === 0 && !ailments?.length) return null;

  const detail = (b: Badge) => {
    const name = STAT_NAME[b.stat] ?? b.stat;
    const v = net[b.stat] ?? 0;
    const parts = [
      v !== 0 ? `${Math.abs(v)} 段階${v < 0 ? "ダウン" : "アップ"}${v > 0 && b.turns ? `（あと ${b.turns} ターン）` : ""}` : "",
      b.buff ? `+${b.buff.percent}%（あと ${b.buff.turns} ターン）` : "",
    ].filter(Boolean);
    return `${name} ${parts.join(" / ")}`;
  };

  return (
    <span className="flex flex-wrap items-center gap-1">
      {ailments?.map((a) => (
        <span
          key={a.name}
          title={`${a.name}${a.stages ? `（${a.stages} 段階）` : ""}${a.turns != null ? `（あと ${a.turns} ターン）` : ""}`}
          className="rounded bg-purple-600 px-1 font-bold leading-tight text-white"
          style={{ fontSize: Math.max(9, Math.floor(size * 0.5)) }}
        >
          {a.name}
          {a.stages ? `${a.stages}` : ""}
          {a.turns != null ? <span className="ml-0.5 opacity-80">{a.turns}</span> : null}
        </span>
      ))}
      {badges.map((b) => {
        const key = iconKey(b.stat, b.dir);
        return (
          <span
            key={key}
            className="relative inline-block"
            title={detail(b)}
            onMouseEnter={() => setOpen(key)}
            onMouseLeave={() => setOpen(null)}
            onTouchStart={() => {
              longPressed.current = false;
              pressTimer.current = setTimeout(() => {
                longPressed.current = true;
                setOpen(key);
              }, 450);
            }}
            onTouchEnd={() => {
              if (pressTimer.current) clearTimeout(pressTimer.current);
              setTimeout(() => setOpen(null), 1500);
            }}
            // 長押しのあとは、カードを押したことにしない（戦闘で対象を選んでしまわないように）
            onClickCapture={(e) => {
              if (longPressed.current) {
                e.stopPropagation();
                e.preventDefault();
                longPressed.current = false;
              }
            }}
          >
            <StatusIcon stat={b.stat} dir={b.dir} size={size} imagePath={icons[key]} />
            {b.label && (
              <span
                className="absolute -bottom-1 -right-1 rounded-full bg-black/75 px-1 font-bold leading-tight text-white"
                style={{ fontSize: Math.max(8, Math.floor(size * 0.45)) }}
              >
                {b.label}
              </span>
            )}
            {open === key && (
              <span className="pointer-events-none absolute bottom-full left-0 z-50 mb-1 whitespace-nowrap rounded bg-black/85 px-2 py-0.5 text-[11px] font-normal text-white">
                {detail(b)}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
