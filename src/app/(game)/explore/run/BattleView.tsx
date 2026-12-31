"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { effectVisual, type CardFx, type Popup } from "@/components/battle/fx";
import { LineupPanel } from "@/components/battle/LineupPanel";
import { SlotMachine } from "@/components/battle/SlotMachine";
import { AllyRow, BattleLogList, BossStatusBar, CommandButton, EnemyRow, FighterCard } from "@/components/battle/parts";
import { ScreenRenderer } from "@/components/stage/ScreenRenderer";
import { StageOverlay } from "@/components/stage/StageOverlay";
import { autoCommand, canChoose, coresAlive, fallenOf, hasAilment, healAtFoes, typeSealOf, barrierText, startLines, TACTICS, type Tactic, fieldOf, fieldOrder, FIGHT, previewLineup, hitRange, itemTargetSide, mpCostOf, reservesOf, type BattleEffect, type BattleState, type Command, type Fighter, type ItemEffect, type LineupCell, type SkillDef } from "@/lib/game/battle";
import { recruitProbability } from "@/lib/game/recruit";
import type { RankTable } from "@/lib/game/ranks";
import type { ScreenLayout } from "@/lib/ui/types";
import { battleTurnAction, fleeAction } from "../actions";

/** 仲間になる確率を出すのに使う（ランクの表と、今持っている種族） */
export type RecruitView = { ranks: RankTable; owned: ReadonlySet<number> };

/** 1 ターンの結果（サーバーから返ってくるもの） */
export type BattleTurnResult = { state: BattleState; finished: boolean; details: Record<string, unknown> };

/**
 * 戦闘のやりとりの方法（探索の戦闘なら省略。闘技場は自分で用意する）
 *   submit: コマンドを送る。waiting なら相手を待つ（結果は poll で受け取る）
 *   flee  : 逃げる / 降参する
 *   poll  : 相手の行動・降参・時間切れでターンが進んでいないか、ときどき確かめる
 */
export type BattleTransport = {
  submit: (cmds: Command[], state: BattleState) => Promise<{ result?: BattleTurnResult; waiting?: boolean; error?: string }>;
  flee: (state: BattleState) => Promise<{ result?: BattleTurnResult; error?: string }>;
  poll?: () => Promise<BattleTurnResult | null>;
};

/** 戦闘で使えるアイテム（effect は表示と対象選びに使う。実際の効果はサーバーが DB から決める） */
export type BattleItem = { id: number; name: string; quantity: number; effect: ItemEffect; description: string };

/** 演出の速さ（ミリ秒）。off は演出なし */
const SPEEDS = {
  normal: { banner: 650, effect: 520, popup: 1100, label: "ふつう" },
  fast: { banner: 300, effect: 260, popup: 650, label: "はやい" },
  off: { banner: 0, effect: 0, popup: 0, label: "なし" },
} as const;
type Speed = keyof typeof SPEEDS;

type AutoMode = "off" | "rush" | "tactics";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let fxSeq = 1;

/** 演出のために、効果を表示用の状態に当てはめる */
function applyEffect(view: BattleState, e: BattleEffect) {
  const get = (k: string) => view.fighters.find((f) => f.key === k);
  switch (e.kind) {
    case "damage":
    case "heal": {
      const f = get(e.target);
      if (f) f.hp = e.hp;
      // ダメージチャレンジ: 的に入ったダメージを、演出に合わせて数える
      if (e.kind === "damage" && f?.side === "enemy" && view.challenge) view.challenge = { ...view.challenge, damage: view.challenge.damage + e.amount };
      break;
    }
    case "mp": {
      const f = get(e.target);
      if (f) f.mp = e.mp;
      break;
    }
    case "barrier":
      view.barrier = e.barrier;
      break;
    case "down": {
      const f = get(e.target);
      if (f) f.downs = { ...f.downs, [e.stat]: e.stages };
      break;
    }
    case "up": {
      const f = get(e.target);
      if (f) f.ups = { ...f.ups, [e.stat]: { stages: e.stages, turns: e.turns } };
      break;
    }
    case "upend": {
      const f = get(e.target);
      if (f?.ups) {
        const ups = { ...f.ups };
        delete ups[e.stat];
        f.ups = ups;
      }
      break;
    }
    case "cure": {
      const f = get(e.target);
      if (f) {
        const downs = { ...f.downs };
        for (const k of e.stats ?? (["atk", "def", "int", "spd"] as const)) downs[k] = 0;
        f.downs = downs;
        if (f.ailments) {
          const ailments = { ...f.ailments };
          for (const id of e.statuses ?? []) delete ailments[String(id)];
          f.ailments = ailments;
        }
      }
      break;
    }
    case "ailment": {
      const f = get(e.target);
      if (f) f.ailments = { ...f.ailments, [String(e.statusId)]: { name: e.name, turns: e.turns, ...(e.stages ? { stages: e.stages } : {}) } };
      break;
    }
    case "ailment_end": {
      const f = get(e.target);
      if (f?.ailments) {
        const ailments = { ...f.ailments };
        delete ailments[String(e.statusId)];
        f.ailments = ailments;
      }
      break;
    }
    case "buff": {
      const f = get(e.target);
      if (f) f.buffs = { ...f.buffs, [e.stat]: { percent: e.percent, turns: e.turns } };
      break;
    }
    case "buffend": {
      const f = get(e.target);
      if (f?.buffs) {
        const buffs = { ...f.buffs };
        delete buffs[e.stat];
        f.buffs = buffs;
      }
      break;
    }
    case "faint": {
      const f = get(e.target);
      if (f) {
        f.fainted = true;
        f.hp = 0;
      }
      break;
    }
    case "charge": {
      const f = get(e.target);
      if (f) f.charging = e.name ? { skillId: 0, name: e.name } : null;
      break;
    }
    case "revive": {
      const f = get(e.target);
      if (f) {
        f.fainted = false;
        f.hp = e.hp;
        f.downs = Object.fromEntries(Object.keys(f.downs).map((k) => [k, 0])) as typeof f.downs;
        delete f.ups;
        delete f.buffs;
        delete f.ailments;
      }
      break;
    }
    case "enter": {
      const f = get(e.target);
      if (f) f.onField = true;
      // 代わりに場から外れた、倒れたモンスター
      for (const k of e.replaces ?? []) {
        const g = get(k);
        if (g) g.onField = false;
      }
      break;
    }
    case "switch": {
      const out = get(e.out);
      const inn = get(e.in);
      if (out) out.onField = false;
      if (inn) inn.onField = true;
      if (out && inn && out.pos !== undefined) inn.pos = out.pos;
      break;
    }
    case "lineup": {
      const side = get(e.field[0]?.key ?? "")?.side;
      for (const f of view.fighters.filter((x) => x.side === side)) {
        const c = e.field.find((x) => x.key === f.key);
        f.onField = !!c;
        if (c) f.pos = c.pos;
        else delete f.pos;
      }
      break;
    }
  }
}

type Step =
  | { kind: "menu" }
  | { kind: "skills" }
  | { kind: "items" }
  /** スロットの目押し */
  | { kind: "slot"; skill: SkillDef }
  /** side: any は敵味方どちらも選べる（反転の結界のあいだの回復）。whole なら、選んだ側の全体に使う */
  | { kind: "target"; side: "enemy" | "ally" | "any"; make: (target: string) => Command; revive?: boolean; whole?: boolean };

/**
 * 戦闘画面。場に出ている味方のコマンドを 1 体ずつ選び、全員分そろったらサーバーに送る。
 * 画面全体に重ねて、UI エディタの「戦闘」の配置（敵・ログ・味方・コマンド・結果）で表示する。
 */
export function BattleView({
  battleId,
  initial,
  items,
  layout,
  title,
  result,
  canFlee = true,
  hold = false,
  onFinished,
  transport,
  fleeLabel = "逃げる",
  fleeConfirm = "逃げますか？\n探索をあきらめることになり、この探索で拾ったアイテムと通貨は失われます。",
  allowItems = true,
  deadline = null,
  resultText,
  recruit,
}: {
  battleId: string;
  initial: BattleState;
  items: BattleItem[];
  layout: ScreenLayout;
  /** コマンド欄の上に出す見出し（エリア名など） */
  title: string;
  /** 戦闘が終わったときに「結果」の領域に出す内容 */
  result: React.ReactNode;
  /** 「逃げる」を出すか（チュートリアルでは出さない） */
  canFlee?: boolean;
  /** シーンを見せている間など、オートで進めない */
  hold?: boolean;
  onFinished: (details: Record<string, unknown>, state: BattleState) => void;
  /** やりとりの方法（省略すると探索の戦闘） */
  transport?: BattleTransport;
  /** 「逃げる」ボタンの名前（闘技場では「降参」） */
  fleeLabel?: string;
  fleeConfirm?: string;
  /** アイテムを使えるか（闘技場では使えない） */
  allowItems?: boolean;
  /** このターンの締め切り（闘技場）。残り時間を出す */
  deadline?: string | null;
  /** 終わったときの見出し（省略すると 勝利！ / 全滅… / 逃げ出した…） */
  resultText?: (result: NonNullable<BattleState["result"]>) => string;
  /** 仲間になる確率を敵のカードに出す（探索の戦闘。ランクの表と、今持っている種族） */
  recruit?: RecruitView;
}) {
  const [state, setState] = useState(initial);
  // 画面に表示する状態（演出中は、ターンの途中の状態）
  const [view, setView] = useState(initial);
  const [fx, setFx] = useState<Record<string, CardFx>>({});
  const [playing, setPlaying] = useState(false);
  /** ボスのセリフ（出ているあいだは戦闘を止める。クリックで次へ） */
  const [speech, setSpeech] = useState<{ key: string; name: string; text: string } | null>(null);
  const speechDone = useRef<(() => void) | null>(null);
  const say = (key: string, text: string, from: BattleState) =>
    new Promise<void>((resolve) => {
      speechDone.current = resolve;
      setSpeech({ key, name: from.fighters.find((f) => f.key === key)?.name ?? "", text });
    });
  // 話しているカードの場所（画面の拡大縮小を戻した、この画面の中での位置）
  const rootRef = useRef<HTMLDivElement>(null);
  const [spotRect, setSpotRect] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const el = speech && root?.querySelector<HTMLElement>(`[data-fighter="${speech.key}"]`);
    if (!root || !el) return setSpotRect(null);
    const r = root.getBoundingClientRect();
    const c = el.getBoundingClientRect();
    const scale = r.width / (root.offsetWidth || 1);
    setSpotRect({ left: (c.left - r.left) / scale, top: (c.top - r.top) / scale });
  }, [speech]);
  const closeSpeech = () => {
    const done = speechDone.current;
    speechDone.current = null;
    setSpeech(null);
    done?.();
  };
  const [speed, setSpeedState] = useState<Speed>(() => {
    try {
      const v = localStorage.getItem("battleSpeed");
      return v === "fast" || v === "off" ? v : "normal";
    } catch {
      return "normal";
    }
  });
  const setSpeed = (v: Speed) => {
    setSpeedState(v);
    try {
      localStorage.setItem("battleSpeed", v);
    } catch {
      // 保存できなくても続ける
    }
  };
  const skipRef = useRef(false);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const [commands, setCommands] = useState<Command[]>([]);
  /** このターンのはじめに行う入れ替え（入れ替えたあとの場）。開いているあいだは lineupOpen */
  const [lineup, setLineup] = useState<LineupCell[] | null>(null);
  const [lineupOpen, setLineupOpen] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [busy, setBusy] = useState(false);
  /** オート: しない / ラッシュ（全員「戦う」）/ 作戦どおり（モンスターごとの作戦とオートスイッチで選ぶ） */
  // 最後に選んだオートで始める（周回のたびに選び直さなくていいように）。チュートリアル（逃げられない戦闘）では使わない
  const [auto, setAuto] = useState<AutoMode>(() => {
    if (!canFlee) return "off";
    try {
      const v = localStorage.getItem("battleAuto");
      return v === "rush" || v === "tactics" ? v : "off";
    } catch {
      return "off";
    }
  });
  /** 画面で選んだオートを、次の戦闘のためにも覚えておく（エラーなどで止めたときは覚え直さない） */
  const chooseAuto = (v: AutoMode) => {
    setAuto(v);
    try {
      localStorage.setItem("battleAuto", v);
    } catch {
      // 保存できなくても続ける
    }
  };
  /** 戦闘中にまとめて切り替えた作戦（individual ならモンスターごとの作戦）。次の戦闘でも同じにする */
  const [teamTactic, setTeamTacticState] = useState<"individual" | Tactic>(() => {
    try {
      const v = localStorage.getItem("battleTactic");
      return v && v in TACTICS ? (v as Tactic) : "individual";
    } catch {
      return "individual";
    }
  });
  const setTeamTactic = (v: "individual" | Tactic) => {
    setTeamTacticState(v);
    try {
      localStorage.setItem("battleTactic", v);
    } catch {
      // 保存できなくても続ける
    }
  };
  const [error, setError] = useState<string | null>(null);
  const [itemStock, setItemStock] = useState(items);
  const logEnd = useRef<HTMLLIElement>(null);

  // コマンドを選べる味方（麻痺・眠り・混乱は選べない。サーバーが自動で動かす）
  // 入れ替えを決めていれば、入れ替えたあとの場のモンスター（入ったモンスターも含む）のコマンドを選ぶ
  const cmdState = useMemo(() => (lineup ? previewLineup(state, lineup) : state), [state, lineup]);
  const allies = cmdState.fighters.filter((f) => f.side === "ally");
  const field = fieldOf(cmdState, "ally")
    .filter((f) => canChoose(cmdState, f))
    .sort((a, b) => fieldOrder(a) - fieldOrder(b));
  const sealed = (f: { ailments?: BattleState["fighters"][number]["ailments"] }) => hasAilment(cmdState, f, "seal");
  const current = field[commands.length] ?? null;
  const itemChosen = commands.some((c) => c.type === "item");
  // 入れ替えできるか（スタンバイがいるか、場に 2 体以上いて並べ替えられるか）
  const canLineup = reservesOf(state).length > 0 || fieldOf(state, "ally").length > 1;

  /** 倒れたばかりのモンスター（倒れたことが分かるように、少しの間だけカードを残す） */
  const [fading, setFading] = useState<Set<string>>(new Set());
  const fadeOut = (key: string) => {
    setFading((s) => new Set(s).add(key));
    setTimeout(
      () =>
        setFading((s) => {
          const next = new Set(s);
          next.delete(key);
          return next;
        }),
      Math.max(600, SPEEDS[speedRef.current].popup + 300),
    );
  };

  /** カードの演出を 1 つ足す（ポップアップは時間がたつと消える） */
  const addFx = (key: string, patch: (c: CardFx) => CardFx) =>
    setFx((all) => ({ ...all, [key]: patch(all[key] ?? { popups: [] }) }));
  const popup = (key: string, text: string, tone: Popup["tone"]) => {
    const id = fxSeq++;
    addFx(key, (c) => ({ ...c, popups: [...c.popups, { id, text, tone }] }));
    setTimeout(() => addFx(key, (c) => ({ ...c, popups: c.popups.filter((p) => p.id !== id) })), SPEEDS[speedRef.current].popup + 200);
  };

  /** ターンの結果を、行動ごと・効果ごとに順番に見せる */
  const play = async (prev: BattleState, next: BattleState) => {
    const groups = next.events?.[next.events.length - 1] ?? [];
    const lines = groups.flatMap((g) => g.effects).filter((e): e is Extract<BattleEffect, { kind: "line" }> => e.kind === "line");
    if (speedRef.current === "off" || groups.length === 0) {
      // 演出なしでも、セリフは出す（終わった状態のカードで）
      if (lines.length) {
        setPlaying(true);
        setView(next);
        for (const l of lines) await say(l.target, l.text, next);
        setPlaying(false);
      }
      return;
    }
    setPlaying(true);
    skipRef.current = false;
    let spoken = 0;
    const work: BattleState = structuredClone(prev);
    for (const g of groups) {
      if (skipRef.current) break;
      const t = SPEEDS[speedRef.current];
      if (g.actor) {
        const actor = g.actor;
        addFx(actor, (c) => ({ ...c, acting: true, banner: g.label ? { id: fxSeq++, text: g.label } : c.banner }));
        await sleep(t.banner);
      }
      for (const e of g.effects) {
        if (skipRef.current) break;
        applyEffect(work, e);
        if (e.kind === "faint") fadeOut(e.target);
        setView({ ...work, fighters: work.fighters.map((f) => ({ ...f })) });
        const v = effectVisual(e);
        for (const [key, text, tone] of v.popups) popup(key, text, tone);
        if (v.shake) addFx(v.shake, (c) => ({ ...c, shakeId: fxSeq++ }));
        if (v.flash) {
          const [key, tone] = v.flash;
          addFx(key, (c) => ({ ...c, flash: { id: fxSeq++, tone } }));
        }
        if (e.kind === "line") {
          spoken++;
          await say(e.target, e.text, work);
          continue;
        }
        if (e.kind !== "mp") await sleep(SPEEDS[speedRef.current].effect);
      }
      if (g.actor) {
        const actor = g.actor;
        addFx(actor, (c) => ({ ...c, acting: false }));
      }
    }
    // 演出をとばしても、まだ出していないセリフは出す
    if (spoken < lines.length) {
      setView(next);
      for (const l of lines.slice(spoken)) await say(l.target, l.text, next);
    }
    setPlaying(false);
  };

  // 戦闘の最初のセリフ（まだ 1 ターンも進んでいないとき。シーンを見せている間は待つ）
  const openingShown = useRef(false);
  useEffect(() => {
    if (hold || openingShown.current) return;
    const opening = startLines(state);
    openingShown.current = true;
    if (!opening.length) return;
    (async () => {
      setPlaying(true);
      for (const l of opening) await say(l.key, l.text, state);
      setPlaying(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hold]);

  /** 逃げる（探索をあきらめる）/ 降参する。選びかけのコマンドは捨てる */
  const flee = async () => {
    if (!confirm(fleeConfirm)) return;
    setBusy(true);
    setError(null);
    setAuto("off");
    const res = transport ? await transport.flee(state) : await fleeAction(battleId);
    setBusy(false);
    setCommands([]);
    setLineup(null);
    setStep({ kind: "menu" });
    if (res.error || !res.result) {
      setView(state);
      setError(res.error ?? "通信に失敗しました");
      return;
    }
    setState(res.result.state);
    setView(res.result.state);
    onFinished(res.result.details, res.result.state);
  };

  const send = async (picked: Command[], withLineup: LineupCell[] | null = lineup) => {
    // まとめて切り替えた作戦は、複数回行動の 2 回目からの自動の行動にも使うので、コマンドに付けて送る。入れ替えは先頭に
    const cmds: Command[] = [
      ...(withLineup ? [{ actor: "lineup", type: "lineup" as const, field: withLineup }] : []),
      ...(teamTactic === "individual" ? picked : picked.map((c) => ({ ...c, tactic: teamTactic }))),
    ];
    setBusy(true);
    setError(null);
    const res = transport ? await transport.submit(cmds, state) : await battleTurnAction(battleId, cmds);
    setBusy(false);
    setStep({ kind: "menu" });
    // 相手を待つ（結果は poll で受け取る）。選んだコマンドはそのまま見せておく
    if ("waiting" in res && res.waiting) {
      setWaiting(true);
      return;
    }
    setCommands([]);
    setLineup(null);
    if (res.error || !res.result) {
      setView(state);
      setError(res.error ?? "通信に失敗しました");
      setAuto("off");
      return;
    }
    const used = cmds.find((c) => c.type === "item");
    if (used && used.type === "item") {
      setItemStock((s) => s.map((i) => (i.id === used.itemId ? { ...i, quantity: i.quantity - 1 } : i)).filter((i) => i.quantity > 0));
    }
    const next = res.result.state;
    await play(state, next);
    setState(next);
    setView(next);
    if (res.result.finished) {
      setAuto("off");
      onFinished(res.result.details, next);
    }
  };

  // 闘技場: 相手の行動・降参・時間切れでターンが進んだら、それを見せる
  const [waiting, setWaiting] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pollingRef = useRef(false);
  useEffect(() => {
    if (!transport?.poll || playing || state.result) return;
    const poll = transport.poll;
    const timer = setInterval(async () => {
      if (pollingRef.current) return;
      pollingRef.current = true;
      try {
        const r = await poll();
        const prev = stateRef.current;
        if (!r || r.state.turn <= prev.turn) return;
        setWaiting(false);
        setCommands([]);
        setLineup(null);
        setStep({ kind: "menu" });
        await play(prev, r.state);
        setState(r.state);
        setView(r.state);
        if (r.finished) {
          setAuto("off");
          onFinished(r.details, r.state);
        }
      } finally {
        pollingRef.current = false;
      }
    }, 1500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transport, playing, state.result]);

  // 締め切りまでの残り秒数（1 秒ごとに数え直す）
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  const remaining = deadline ? Math.max(0, Math.ceil((new Date(deadline).getTime() - now) / 1000)) : null;

  /** 入れ替えを決めたとき: 選びかけのコマンドは選び直し。行動できるモンスターが残らなければ、そのままターンを進める */
  const confirmLineup = (next: LineupCell[] | null) => {
    setLineupOpen(false);
    setLineup(next);
    setCommands([]);
    setStep({ kind: "menu" });
    // 画面の場も、入れ替えたあとの並びで見せる（ターンを進めると、入れ替えから演出し直す）
    const after = next ? previewLineup(state, next) : state;
    setView(after);
    if (next && !fieldOf(after, "ally").some((f) => canChoose(after, f))) send([], next);
  };

  const choose = (c: Command) => {
    const next = [...commands, c];
    setStep({ kind: "menu" });
    if (next.length >= field.length) send(next);
    else setCommands(next);
  };

  // オート: ラッシュは全員「戦う」（狙いはランダム）。作戦どおりは、モンスターごとの作戦とオートスイッチで選ぶ
  useEffect(() => {
    if (auto === "off" || hold || busy || playing || waiting || state.result || error || speech) return;
    const t = setTimeout(
      () =>
        send(
          field.map((f): Command =>
            auto === "tactics"
              ? (autoCommand(cmdState, teamTactic === "individual" ? f : { ...f, tactic: teamTactic }) ?? { actor: f.key, type: "fight" })
              : { actor: f.key, type: "fight" },
          ),
        ),
      600,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, hold, teamTactic, busy, playing, waiting, state, error]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [state.log.length]);

  const skills = useMemo(
    () => (current ? current.skillIds.map((id) => state.skills[id]).filter(Boolean) : []),
    [current, state.skills],
  );

  const targetStep = step.kind === "target" ? step : null;

  // 場にいるものだけ見せる（スタンバイは見せない）。倒れたモンスターは、スタンバイと入れ替わるまで暗くして残す。
  // 入れ替わったものも、倒れたばかりのあいだは少しだけ残す
  const shown = (side: "ally" | "enemy") =>
    view.fighters.filter((f) => f.side === side && (f.onField || fading.has(f.key))).sort((a, b) => fieldOrder(a) - fieldOrder(b));
  const viewEnemies = shown("enemy");
  const speaker = speech ? view.fighters.find((f) => f.key === speech.key) : undefined;
  const viewAllies = shown("ally");

  /** 今の仲間になる確率（勝ったときに抽選する。ボス戦・ボスは出さない） */
  const recruitNote = (e: Fighter): string | undefined => {
    if (!recruit || view.boss || e.isBoss || !e.rank) return undefined;
    const p = recruitProbability(
      { id: e.key, speciesId: e.speciesId, rank: e.rank, level: e.level, itemMultipliers: view.itemBoosts[e.key] ?? [] },
      recruit.owned,
      recruit.ranks,
    );
    return `仲間 ${Number((p * 100).toPrecision(2))}%`;
  };

  const challengeBar = view.challenge && (
    <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border-2 border-amber-400 bg-amber-50 px-3 py-1 text-amber-950 dark:bg-amber-950/80 dark:text-amber-100">
      <span className="text-sm font-semibold">
        ダメージチャレンジ
        <span className="ml-2 text-xs opacity-80">
          {view.result ? "終了" : `${Math.min(view.turn, view.challenge.turns)} / ${view.challenge.turns} ターン`}
        </span>
      </span>
      <span className="text-2xl font-extrabold tabular-nums">{view.challenge.damage.toLocaleString()}</span>
    </div>
  );

  const barrierBar = view.barrier && (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 border-fuchsia-400 bg-fuchsia-50 px-3 py-1 text-sm text-fuchsia-950 dark:bg-fuchsia-950/80 dark:text-fuchsia-100">
      <span className="font-bold">◆ {view.barrier.name}</span>
      <span className="text-xs">{view.barrier.effects.map((e) => barrierText(e)).join("・")}</span>
      <span className="ml-auto text-xs opacity-80">あと {view.barrier.turns} ターン</span>
    </div>
  );

  const enemiesPanel = (
    <>
    {challengeBar}
    <EnemyRow enemies={viewEnemies}>
      {(e) => (
        <FighterCard
          key={e.key}
          f={e}
          fx={fx[e.key]}
          note={recruitNote(e)}
          shield={e.pattern?.shield?.percent ? coresAlive(view, e).length : 0}
          limit={e.pattern?.limit ? e.pattern.limit.turns - view.turn + 1 : null}
          selectable={(targetStep?.side === "enemy" || targetStep?.side === "any") && !e.fainted}
          onClick={() => targetStep && choose(targetStep.make(e.key))}
        />
      )}
    </EnemyRow>
    </>
  );

  const alliesPanel = (
    <AllyRow allies={viewAllies}>
      {(a) => (
        <FighterCard
          key={a.key}
          f={a}
          fx={fx[a.key]}
          active={!playing && a.key === current?.key && !state.result}
          selectable={(targetStep?.side === "ally" || targetStep?.side === "any") && (targetStep.revive ? a.fainted : !a.fainted)}
          onClick={() => targetStep && choose(targetStep.make(a.key))}
        />
      )}
    </AllyRow>
  );

  const commandsPanel = (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <p className="text-sm font-semibold opacity-70">
        {title}
        {remaining !== null && !state.result && (
          <span className={`ml-2 ${remaining <= 10 ? "text-red-600" : ""}`}>残り {remaining} 秒</span>
        )}
      </p>
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {playing ? (
        <div className="space-y-2">
          <p className="font-bold">行動中…</p>
          <button onClick={() => (skipRef.current = true)} className="rounded-md border border-black/20 px-3 py-1 text-sm dark:border-white/20">
            演出をとばす
          </button>
        </div>
      ) : state.result ? (
        <p className="font-bold">
          {resultText ? resultText(state.result) : state.challenge && state.result !== "fled" ? "チャレンジ終了！" : state.result === "won" ? "勝利！" : state.result === "fled" ? "逃げ出した…" : state.fighters.some((f) => f.side === "ally" && !f.fainted) ? "時間切れ…" : "全滅…"}
        </p>
      ) : busy ? (
        <p className="opacity-70">行動中…</p>
      ) : waiting ? (
        <div className="space-y-2">
          <p className="font-bold">相手の行動を待っています…</p>
          <p className="text-xs opacity-70">時間切れになると、相手のモンスターは「戦う」で動きます。</p>
          {canFlee && (
            <button onClick={flee} className="rounded-md border border-red-500 px-3 py-1 text-sm text-red-600">
              {fleeLabel}
            </button>
          )}
        </div>
      ) : current ? (
        <>
          {lineup && (
            <p className="flex flex-wrap items-center gap-2 rounded bg-emerald-50 p-2 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              入れ替えを決めました（ターンのはじめに行います）
              <button onClick={() => setLineupOpen(true)} className="underline">変える</button>
              <button onClick={() => confirmLineup(null)} className="underline">やめる</button>
            </p>
          )}
          <p className="font-bold">{current.name} はどうする？</p>
          {step.kind === "menu" && (
            <div className="grid grid-cols-2 gap-2">
              <CommandButton onClick={() => setStep({ kind: "target", side: "enemy", make: (t) => ({ actor: current.key, type: "fight", target: t }) })}>
                戦う
              </CommandButton>
              <CommandButton disabled={skills.length === 0 || sealed(current)} onClick={() => setStep({ kind: "skills" })}>
                {sealed(current) ? "特技（封印）" : "特技"}
              </CommandButton>
              {allowItems && (
                <CommandButton disabled={itemChosen || itemStock.length === 0} onClick={() => setStep({ kind: "items" })}>
                  アイテム
                </CommandButton>
              )}
              <CommandButton onClick={() => choose({ actor: current.key, type: "defend" })}>防御</CommandButton>
              <CommandButton disabled={!canLineup} onClick={() => setLineupOpen(true)}>
                入れ替え
              </CommandButton>
              {canFlee && <CommandButton onClick={flee}>{fleeLabel}</CommandButton>}
              {commands.length > 0 && <CommandButton onClick={() => setCommands(commands.slice(0, -1))}>ひとつ戻る</CommandButton>}
            </div>
          )}
          {step.kind === "skills" && (
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {skills.map((sk) => (
                <li key={sk.id}>
                  <button
                    disabled={mpCostOf(current, sk) > current.mp || !!typeSealOf(cmdState, current, sk) || (!!sk.revive && fallenOf(cmdState, "ally").length === 0)}
                    title={typeSealOf(cmdState, current, sk) ? `${typeSealOf(cmdState, current, sk)!.def.name}${typeSealOf(cmdState, current, sk)!.field ? "で" : "されていて"}使えない` : undefined}
                    onClick={() => {
                      if (sk.gamble?.kind === "slot") {
                        setStep({ kind: "slot", skill: sk });
                      } else if (healAtFoes(cmdState, sk)) {
                        // 反転の結界のあいだの回復: 敵にも使える（味方全体なら、選んだ側の全体）
                        setStep({
                          kind: "target",
                          side: "any",
                          whole: sk.target === "all_allies",
                          make: (t) => ({ actor: current.key, type: "skill", skillId: sk.id, target: t }),
                        });
                      } else if (sk.target === "enemy" || sk.target === "ally") {
                        setStep({
                          kind: "target",
                          side: sk.target,
                          revive: !!sk.revive,
                          make: (t) => ({ actor: current.key, type: "skill", skillId: sk.id, target: t }),
                        });
                      } else {
                        choose({ actor: current.key, type: "skill", skillId: sk.id });
                      }
                    }}
                    className="flex w-full justify-between rounded border border-black/10 px-2 py-1.5 text-left text-sm hover:bg-black/5 disabled:opacity-40 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    <span>
                      {sk.gamble && <span className="mr-1">{sk.gamble.kind === "dice" ? "🎲" : "🎰"}</span>}
                      {sk.name}
                      {typeSealOf(cmdState, current, sk) && <span className="ml-1 text-xs text-red-600">（{typeSealOf(cmdState, current, sk)!.def.name}）</span>}
                      {(() => {
                        // 複数回当たる特技は「×2〜4」のように出す
                        const h = hitRange(current, sk);
                        return h.max > 1 ? <span className="ml-1 text-xs opacity-70">×{h.min === h.max ? h.min : `${h.min}〜${h.max}`}</span> : null;
                      })()}
                    </span>
                    <span className="opacity-70">
                      MP {mpCostOf(current, sk)}
                      {mpCostOf(current, sk) < sk.mp_cost && <span className="ml-1 text-emerald-600">↓</span>}
                      {mpCostOf(current, sk) > sk.mp_cost && <span className="ml-1 text-red-600">↑</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {step.kind === "items" && (
            <ul className="space-y-1">
              {itemStock.map((it) => {
                const side = itemTargetSide(it.effect);
                // 仲間になりやすくするアイテムは、ボスには使えない
                const disabled = it.effect.kind === "recruit_boost" && state.boss;
                return (
                  <li key={it.id}>
                    <button
                      disabled={disabled}
                      title={it.description}
                      onClick={() =>
                        side === "none"
                          ? choose({ actor: current.key, type: "item", itemId: it.id, itemName: it.name })
                          : setStep({
                              kind: "target",
                              side,
                              make: (t) => ({ actor: current.key, type: "item", itemId: it.id, itemName: it.name, target: t }),
                            })
                      }
                      className="flex w-full flex-col rounded border border-black/10 px-2 py-1.5 text-left text-sm hover:bg-black/5 disabled:opacity-40 dark:border-white/15 dark:hover:bg-white/10"
                    >
                      <span className="flex w-full justify-between">
                        <span>{it.name}</span>
                        <span className="opacity-70">×{it.quantity}</span>
                      </span>
                      <span className="text-xs opacity-60">{disabled ? "ボスには使えない" : it.description}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {step.kind === "slot" && step.skill.gamble?.kind === "slot" && (
            <SlotMachine
              key={`${current.key}-${step.skill.id}`}
              spec={step.skill.gamble}
              skillId={step.skill.id}
              seed={cmdState.seed ?? 0}
              turn={cmdState.turn}
              actor={current.key}
              mods={current.gambleMods}
              onDone={(stops) => choose({ actor: current.key, type: "skill", skillId: step.skill.id, slotStops: stops })}
              onCancel={() => setStep({ kind: "skills" })}
            />
          )}
          {targetStep && (
            <p className="text-sm text-sky-700 dark:text-sky-300">{targetStep.revive
                ? "生き返らせる仲間を選んでください"
                : targetStep.side === "any"
                  ? `結界で回復が反転中: ${targetStep.whole ? "味方か敵を選ぶと、その側の全体に使います" : "敵にも使えます"}`
                  : "対象を選んでください"}</p>
          )}
          {targetStep?.revive && (
            // 倒れて場から外れた仲間もいるので、名前のボタンでも選べるようにする
            <div className="flex flex-wrap gap-1">
              {fallenOf(cmdState, "ally").map((f) => (
                <button
                  key={f.key}
                  onClick={() => choose(targetStep.make(f.key))}
                  className="rounded border border-black/15 px-2 py-1 text-sm hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
                >
                  {f.name}
                </button>
              ))}
            </div>
          )}
          {step.kind !== "menu" && step.kind !== "slot" && (
            <button onClick={() => setStep({ kind: "menu" })} className="text-sm underline">
              戻る
            </button>
          )}
        </>
      ) : field.length === 0 && !state.result ? (
        // 全員が行動できない（麻痺・眠り・混乱）: 自分でターンを進めるか、逃げる
        <div className="space-y-2">
          <p className="font-bold">みんな動けない！</p>
          <ul className="text-sm opacity-80">
            {fieldOf(cmdState, "ally").map((f) => (
              <li key={f.key}>
                {f.name}: {Object.values(f.ailments ?? {}).map((a) => a.name).filter(Boolean).join("・") || "動けない"}
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <CommandButton onClick={() => send([])}>ようすを見る</CommandButton>
            <CommandButton disabled={!canLineup} onClick={() => setLineupOpen(true)}>入れ替え</CommandButton>
            {canFlee && <CommandButton onClick={flee}>{fleeLabel}</CommandButton>}
          </div>
          <p className="text-xs opacity-70">「ようすを見る」でターンが進みます（麻痺・眠りは自分の番で数え、混乱・魅了のモンスターは勝手に攻撃します）。</p>
        </div>
      ) : null}

      <div className="mt-auto space-y-2 border-t border-black/10 pt-2 dark:border-white/15">
        <label className="flex items-center gap-2 text-sm">
          演出
          <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)} className="rounded border border-black/20 bg-transparent px-1 py-0.5 dark:border-white/20">
            {(Object.keys(SPEEDS) as Speed[]).map((k) => (
              <option key={k} value={k}>
                {SPEEDS[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          オート
          <select
            value={auto}
            onChange={(e) => chooseAuto(e.target.value as AutoMode)}
            disabled={!!state.result}
            className="rounded border border-black/20 bg-transparent px-1 py-0.5 dark:border-white/20"
          >
            <option value="off">しない</option>
            <option value="rush">ラッシュ（全員「{FIGHT.name}」）</option>
            <option value="tactics">作戦どおり</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          作戦
          <select
            value={teamTactic}
            onChange={(e) => setTeamTactic(e.target.value as "individual" | Tactic)}
            disabled={!!state.result}
            className="rounded border border-black/20 bg-transparent px-1 py-0.5 dark:border-white/20"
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
        {allies.some((a) => !a.onField && !a.fainted) && (
          <div className="text-xs opacity-70">
            スタンバイ:{" "}
            {allies
              .filter((a) => !a.onField && !a.fainted)
              .map((a) => `${a.name} HP${a.hp}`)
              .join("、")}
          </div>
        )}
        {allies.some((a) => a.fainted) && (
          <div className="text-xs opacity-50">倒れた仲間: {allies.filter((a) => a.fainted).length} 体</div>
        )}
      </div>
    </div>
  );

  return (
    <StageOverlay>
      <div ref={rootRef} className="absolute inset-0 bg-[var(--stage-bg)] text-[var(--stage-fg)]">
        <ScreenRenderer
          layout={layout}
          widgets={{
            battle_enemies: enemiesPanel,
            battle_log: (
              <>
                {/* 結界・ボスの状態: 敵の枠に入れると敵のカードが押し出されるので、ログの上に固定して出す（ログをスクロールしても見える） */}
                <div className="sticky -top-2 z-10 -mt-2 bg-[var(--stage-bg)] pb-1 pt-2 empty:hidden">
                  {barrierBar}
                  <BossStatusBar
                    bosses={viewEnemies.map((e) => ({
                      f: e,
                      shield: e.pattern?.shield?.percent ? coresAlive(view, e).length : 0,
                      limit: e.pattern?.limit ? e.pattern.limit.turns - view.turn + 1 : null,
                    }))}
                  />
                </div>
                <BattleLogList log={state.log} endRef={logEnd} />
              </>
            ),
            battle_allies: alliesPanel,
            battle_commands: commandsPanel,
            battle_result: result,
          }}
        />
        {lineupOpen && !state.result && !busy && !playing && !waiting && (
          <LineupPanel state={state} draft={lineup} onConfirm={confirmLineup} onCancel={() => setLineupOpen(false)} />
        )}
        {speech && (
          <>
            {/* セリフの間は画面全体を暗くし、話しているモンスターのカードだけを同じ場所に明るく重ねる */}
            <div className="pointer-events-none absolute inset-0 z-40 bg-black/65" />
            {spotRect && speaker && (
              <div className="pointer-events-none absolute z-40" style={spotRect}>
                <FighterCard f={speaker} spotlight />
              </div>
            )}
          </>
        )}
        {speech && (
          // セリフ: どこを押しても次へ（そのあいだは戦闘の操作を受け付けない）
          <button type="button" onClick={closeSpeech} className="absolute inset-0 z-50 flex cursor-pointer items-end justify-center p-6 text-left">
            <span className="block w-full max-w-3xl rounded-xl border-2 border-yellow-300 bg-neutral-900/95 px-6 py-4 text-white shadow-2xl">
              <span className="mb-1 block text-sm font-bold text-yellow-300">{speech.name}</span>
              <span className="block whitespace-pre-wrap text-xl leading-relaxed">{speech.text}</span>
              <span className="mt-1 block animate-pulse text-right text-sm opacity-70">▼ クリックで次へ</span>
            </span>
          </button>
        )}
      </div>
    </StageOverlay>
  );
}
