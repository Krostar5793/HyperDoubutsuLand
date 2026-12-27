"use client";

import { useEffect, useRef, useState } from "react";
import { useStatusIcons } from "@/components/card/StatusIcons";
import { useText } from "@/components/GameTexts";
import type { AdvanceResult } from "@/lib/game/expedition";
import type { StepEvent } from "@/lib/game/explore";
import {
  FIGHT_TICK,
  FISH_LEVELS,
  TENSION_MAX,
  THRASH_WARN_MS,
  holdingAt,
  startFight,
  stepFight,
  thrashTimes,
  type FightInput,
  type FightState,
} from "@/lib/game/fishing";
import { publicImageUrl } from "@/lib/game/storage";
import { fishFightAction, fishHookAction } from "../actions";

/** 仮のウキの絵（画像が設定されていないとき） */
function DefaultBobber() {
  return (
    <svg width="28" height="44" viewBox="0 0 28 44" aria-hidden className="-translate-y-1/2">
      <line x1="14" y1="0" x2="14" y2="10" stroke="#334155" strokeWidth="1.5" />
      <ellipse cx="14" cy="20" rx="9" ry="11" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.5" />
      <rect x="5" y="20" width="18" height="11" fill="#f8fafc" />
      <ellipse cx="14" cy="20" rx="9" ry="11" fill="none" stroke="#7f1d1d" strokeWidth="1.5" />
    </svg>
  );
}

/** 釣りの画面の画像（管理画面の「釣りの画像」。なければ仮の絵） */
export function FishingScene({
  icons,
  sunk,
  bite,
  shaking = false,
  children,
}: {
  icons: Record<string, string | null>;
  /** ウキが沈んでいる（アタリ・ファイト中） */
  sunk: boolean;
  /** 「！」を出す */
  bite: boolean;
  shaking?: boolean;
  children?: React.ReactNode;
}) {
  const water = publicImageUrl(icons.fishing_water ?? null);
  const bobber = publicImageUrl(icons.fishing_bobber ?? null);
  const bobberBite = publicImageUrl(icons.fishing_bobber_bite ?? null);
  const mark = publicImageUrl(icons.fishing_mark ?? null);
  // 沈んだウキの画像があれば差し替え（そのときは下にずらさない）。なければふだんのウキを沈める
  const swapped = sunk && !!bobberBite;
  const bobberUrl = swapped ? bobberBite : bobber;
  return (
    <div
      className={`relative h-36 overflow-hidden rounded-lg ${water ? "bg-cover bg-center" : "bg-gradient-to-b from-sky-200 to-sky-500 dark:from-sky-800 dark:to-sky-950"}`}
      style={water ? { backgroundImage: `url(${water})` } : undefined}
    >
      {!water && <div className="absolute inset-x-0 top-[55%] h-px bg-white/60" />}
      <div
        className={`absolute left-1/2 top-[55%] -translate-x-1/2 transition-transform duration-150 ${sunk ? (swapped ? "" : "translate-y-3") : "fishing-bob"} ${shaking ? "fishing-shake" : ""}`}
      >
        {bobberUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bobberUrl} alt="" className="pointer-events-none h-14 w-14 -translate-y-1/2 object-contain" />
        ) : (
          <DefaultBobber />
        )}
      </div>
      {bite &&
        (mark ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mark} alt="！" className="fx-pop-in pointer-events-none absolute left-1/2 top-1 h-14 w-14 -translate-x-1/2 object-contain" />
        ) : (
          <p className="fx-pop-in absolute left-1/2 top-2 -translate-x-1/2 text-5xl font-black text-red-600 drop-shadow">！</p>
        ))}
      {children}
    </div>
  );
}

type FishingEvent = Extract<StepEvent, { type: "fishing" }>;
type Phase = "wait" | "bite" | "sending" | "fight" | "done";

/** テンションがこれ以上だと危ない（赤いゾーン） */
const DANGER = 80;

/**
 * 釣りのミニゲーム: 待つ → ウキが沈んだら「合わせる」→（難しさ 3 以上）ファイト。
 * 結果はサーバーが決める（合わせの時刻・ファイトの記録を確かめる）。終わったら onDone にサーバーの結果を渡す
 */
export function FishingGame({
  expeditionId,
  event,
  describe,
  onDone,
  onError,
}: {
  expeditionId: string;
  event: FishingEvent;
  /** 結果の文章（探索の記録と同じ） */
  describe: (e: StepEvent) => string;
  onDone: (result: AdvanceResult) => void;
  onError: (message: string) => void;
}) {
  const t = useText();
  const icons = useStatusIcons();
  const level = FISH_LEVELS[event.difficulty];
  const [phase, setPhase] = useState<Phase>("wait");
  const [message, setMessage] = useState<string | null>(null);
  const biteAt = useRef(0);
  const sent = useRef(false);

  // ---------------------------------------------------------------- 待ち → アタリ
  useEffect(() => {
    if (phase !== "wait") return;
    const timer = setTimeout(() => {
      biteAt.current = performance.now();
      setPhase("bite");
    }, Math.max(0, event.waitMs));
    return () => clearTimeout(timer);
  }, [phase, event.waitMs]);

  // 受付を過ぎたら、遅すぎとして送る
  useEffect(() => {
    if (phase !== "bite") return;
    const timer = setTimeout(() => hook(), level.hookMs + 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const finish = (result: AdvanceResult) => {
    setPhase("done");
    setMessage(describe(result.event as StepEvent));
    setTimeout(() => onDone(result), 1600);
  };

  const hook = async () => {
    if (sent.current || (phase !== "wait" && phase !== "bite")) return;
    sent.current = true;
    const reaction = phase === "wait" ? -1 : Math.round(performance.now() - biteAt.current);
    setPhase("sending");
    const res = await fishHookAction(expeditionId, reaction);
    if (res.error || !res.result) return onError(res.error ?? "通信に失敗しました");
    if (res.result.fight) {
      // ゲージはボタンと同時に出す（あとから出るとボタンの位置がずれる）
      if (level.fight) setFight(startFight(level.fight));
      setPhase("fight");
    }
    else finish(res.result.result);
  };

  // ---------------------------------------------------------------- ファイト
  const spec = level.fight;
  const thrashes = useRef<number[]>(spec ? thrashTimes(spec, event.seed) : []);
  const [fight, setFight] = useState<FightState | null>(null);
  const inputs = useRef<FightInput[]>([]);
  const holding = useRef(false);
  const fightStart = useRef(0);

  useEffect(() => {
    if (phase !== "fight" || !spec) return;
    fightStart.current = performance.now();
    inputs.current = [];
    holding.current = false;
    let s = startFight(spec);
    setFight(s);
    let raf = 0;
    const loop = () => {
      const now = performance.now() - fightStart.current;
      // 画面とサーバーで同じ結果になるように、記録（inputs）からコマごとに計算する
      while (s.result === "ongoing" && (s.tick + 1) * FIGHT_TICK <= now) {
        s = stepFight(spec, thrashes.current, s, holdingAt(inputs.current, s.tick));
      }
      setFight(s);
      if (s.result === "ongoing") raf = requestAnimationFrame(loop);
      else void sendFight();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const setHold = (down: boolean) => {
    if (phase !== "fight" || holding.current === down) return;
    holding.current = down;
    inputs.current.push({ t: Math.round(performance.now() - fightStart.current), down });
  };

  const sendFight = async () => {
    setPhase("sending");
    // 通信が速すぎて「記録が早すぎる」と言われないよう、少し待ってから送る
    await new Promise((r) => setTimeout(r, 300));
    const res = await fishFightAction(expeditionId, inputs.current);
    if (res.error || !res.result) return onError(res.error ?? "通信に失敗しました");
    finish(res.result);
  };

  // キーボード（スペース / Enter）でも操作できる
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.code !== "Enter") return;
      e.preventDefault();
      if (phase === "fight") setHold(true);
      else if (!e.repeat) void hook();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") setHold(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });

  const now = fight ? fight.tick * FIGHT_TICK : 0;
  const warn = phase === "fight" && thrashes.current.some((x) => x > now && x - now <= THRASH_WARN_MS);
  const shaking = phase === "fight" && thrashes.current.some((x) => x <= now && now - x < 400);
  const tension = fight?.tension ?? 0;
  const staminaPct = fight && spec ? (fight.stamina / spec.stamina) * 100 : 100;
  const timeLeft = fight && spec ? Math.max(0, (spec.durationMs - now) / 1000) : 0;
  const sunk = phase === "bite" || phase === "fight";

  return (
    <div className="space-y-3 rounded-xl border-2 border-sky-400 bg-sky-50/70 p-3 dark:bg-sky-950/40">
      <div className="flex items-baseline justify-between">
        <p className="font-bold text-sky-900 dark:text-sky-200">{t("fishing.title", { route: event.route })}</p>
        <p className="text-xs opacity-70">難しさ {"★".repeat(event.difficulty)}{"☆".repeat(5 - event.difficulty)}</p>
      </div>

      {/* 水面とウキ */}
      <FishingScene icons={icons} sunk={sunk} bite={phase === "bite"} shaking={shaking}>
        {warn && <p className="absolute right-3 top-2 animate-pulse text-xl font-black text-red-600 drop-shadow">{t("fishing.warn")}</p>}
        {phase === "wait" && <p className="absolute bottom-2 left-3 text-sm text-white drop-shadow">{t("fishing.wait")}</p>}
        {message && (
          <p className="fx-pop-in absolute inset-x-3 bottom-2 rounded bg-black/60 px-3 py-2 text-center text-sm font-semibold text-white">{message}</p>
        )}
      </FishingScene>

      {/* ファイトのゲージ */}
      {spec && fight && (
        <div className="space-y-2 text-xs">
          <div>
            <div className="mb-0.5 flex justify-between">
              <span>{t("fishing.tension")}</span>
              <span className="tabular-nums">残り {timeLeft.toFixed(1)} 秒</span>
            </div>
            <div className="relative h-4 overflow-hidden rounded bg-black/10 dark:bg-white/15">
              <div className="absolute inset-y-0 bg-red-500/30" style={{ left: `${DANGER}%`, right: 0 }} />
              <div
                className={`h-full transition-[width] duration-75 ${tension >= DANGER ? "bg-red-600" : "bg-amber-500"}`}
                style={{ width: `${(tension / TENSION_MAX) * 100}%` }}
              />
            </div>
          </div>
          <div>
            <div className="mb-0.5">{t("fishing.stamina")}</div>
            <div className="h-3 overflow-hidden rounded bg-black/10 dark:bg-white/15">
              <div className="h-full bg-sky-600 transition-[width] duration-75" style={{ width: `${staminaPct}%` }} />
            </div>
          </div>
        </div>
      )}

      {phase === "fight" ? (
        <button
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setHold(true);
          }}
          onPointerUp={() => setHold(false)}
          onPointerCancel={() => setHold(false)}
          onContextMenu={(e) => e.preventDefault()}
          className="w-full touch-none select-none rounded-lg bg-sky-600 px-4 py-4 text-lg font-bold text-white active:bg-sky-800"
        >
          {t("fishing.reel")}
        </button>
      ) : (
        <button
          disabled={phase === "sending" || phase === "done"}
          onClick={() => void hook()}
          className={`w-full rounded-lg px-4 py-4 text-lg font-bold text-white disabled:opacity-50 ${phase === "bite" ? "animate-pulse bg-red-600" : "bg-sky-600"}`}
        >
          {t("fishing.hook")}
        </button>
      )}
      <p className="text-xs opacity-60">{t(spec ? "fishing.help_fight" : "fishing.help")}</p>
    </div>
  );
}
