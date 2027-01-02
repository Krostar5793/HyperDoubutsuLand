"use client";

import { BattleAutoSettings } from "@/components/battle/BattleAutoSettings";
import { StartButton } from "../StartButton";
import { cachedMaster } from "@/lib/master-cache";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { BattleState } from "@/lib/game/battle";
import type { RouteOption, StepEvent } from "@/lib/game/explore";
import type { AdvanceResult } from "@/lib/game/expedition";
import type { ScreenLayout } from "@/lib/ui/types";
import type { Guide } from "@/components/GuideModal";
import { ScenePlayer } from "@/components/scene/ScenePlayer";
import { markSceneSeen, type AreaScene, type SceneData } from "@/lib/game/scenes";
import { createClient } from "@/lib/supabase/client";
import { StarterPicker, type StarterOption } from "@/components/StarterPicker";
import { chooseStarterAction } from "../../welcome/actions";
import { loadBoardAction } from "../../monsters/actions";
import { MonsterBoard, type BoardMonster } from "../../monsters/MonsterBoard";
import { advanceAction, chooseRouteAction, loadBattleAction, retreatAction } from "../actions";
import { useText, type TextFn } from "@/components/GameTexts";
import { BattleView, type RecruitView } from "./BattleView";
import { toRankTable, type RankData } from "@/lib/game/ranks";
import { ClearedChests } from "./ClearedChests";
import { FishingGame } from "./FishingGame";
import { RouteReveal, revealKindOf, type RevealKind } from "./RouteReveal";
import { ExploreItemPanel } from "./ExploreItemPanel";
import { loadRunItems, type RunItems } from "./items";

type LogEntry = StepEvent | { type: "retreat"; position: number };
type Status = "exploring" | "cleared" | "failed" | "retreated" | "abandoned";
type Names = {
  species: Record<number, string>;
  items: Record<number, string>;
  currencies: Record<string, string>;
};
/** ダメージチャレンジの記録の結果（record_challenge_score） */
type ChallengeResult = {
  damage: number;
  best: number;
  improved: boolean;
  previous: number | null;
  rank: number;
  /** レイドのエリアなら、レイドに足したあとの状態 */
  raid?: { id: number; event_id: number; name: string; hp: number; total: number; mine: number; rank: number; defeated: boolean };
};

type BattleSummary = {
  outcome: "won" | "lost" | "fled";
  exp: { name: string; amount: number; levels: number }[];
  recruited: string | null;
  inStorage: boolean;
  /** 敵が落としたアイテム */
  drops: { name: string; quantity: number; from: string[]; rare: boolean }[];
};

/** 1 マス進むまでの間隔（ミリ秒） */
const STEP_INTERVAL = 900;

/** 探索の記録 1 行ぶんの文章（文章は UI エディタの「テキスト」で変えられる） */
function describe(e: LogEntry, names: Names, t: TextFn): string {
  const sp = (id: number) => names.species[id] ?? `モンスター#${id}`;
  const enemiesOf = (list: { species_id: number; level: number }[]) => list.map((x) => `${sp(x.species_id)} Lv${x.level}`).join("、");
  switch (e.type) {
    case "nothing":
      return e.route ? t("log.route_nothing", { route: e.route }) : t("log.nothing");
    case "choice":
      return t("log.choice");
    case "choice_offer":
      return t("explore.choose");
    case "fishing":
      return t("fishing.title", { route: e.route });
    case "route": {
      const what = e.gain
        ? "item_id" in e.gain
          ? `${names.items[e.gain.item_id] ?? "アイテム"} ×${e.gain.quantity}`
          : `${e.gain.quantity.toLocaleString()} ${names.currencies[e.gain.currency_code] ?? e.gain.currency_code}`
        : "";
      if (e.kind === "special_chest") return t(e.found ? "log.special_chest" : "log.special_chest_empty", { route: e.route });
      if (e.kind === "fishing")
        return e.gain ? t("log.fishing", { route: e.route, what }) : t(e.fail ? `log.fishing_${e.fail}` : "log.fishing_miss", { route: e.route });
      return e.gain ? t("log.gathering", { route: e.route, what }) : t("log.gathering_miss", { route: e.route });
    }
    case "retreat":
      return t("log.retreat");
    case "loot": {
      // 宝箱の中身は、クリアしてから開けるまで分からない
      if (e.source === "chest" && !e.gain) return t(e.found === false ? "log.chest_empty" : "log.chest");
      if (!e.gain) return t("log.field_empty");
      const what =
        "item_id" in e.gain
          ? `${names.items[e.gain.item_id] ?? "アイテム"} ×${e.gain.quantity}`
          : `${e.gain.quantity.toLocaleString()} ${names.currencies[e.gain.currency_code] ?? e.gain.currency_code}`;
      // 以前の記録には、宝箱にも中身が入っている
      if (e.source === "chest") return `宝箱を開けた！ ${what} を手に入れた。`;
      return t("log.field", { what });
    }
    case "battle_start":
      if (e.house) return t("log.house", { route: e.route ?? "", enemies: enemiesOf(e.enemies) });
      return t(e.boss ? "log.boss" : "log.battle", { enemies: enemiesOf(e.enemies) });
    case "battle_end": {
      if (e.outcome === "lose") return t("log.lose");
      if (e.outcome === "flee") return t("log.flee");
      const join = e.recruited ? ` ${t("log.recruited", { monster: `${sp(e.recruited.species_id)} Lv${e.recruited.level}` })}` : "";
      const chest = e.houseChest ? ` ${t("log.house_chest")}` : "";
      const drop = e.drops?.length
        ? ` ${t("log.drops", { what: e.drops.map((d) => `${names.items[d.item_id] ?? "アイテム"} ×${d.quantity}`).join("、") })}`
        : "";
      return `${t("log.win")}${join}${drop}${chest}`;
    }
    case "battle":
      // 以前の版の記録（表示のためだけに残す）
      return `${enemiesOf(e.enemies)} と戦った。（${e.outcome === "win" ? "勝利" : "敗北"}）`;
  }
}

export function ExpeditionRunner({
  layouts,
  tutorial,
  expeditionId,
  areaName,
  challengeAreaId = null,
  retryAreaId = null,
  dishName = null,
  areaKind,
  clearAmount,
  totalSquares,
  initial,
  initialBattle,
  initialItems,
  names,
  scenes,
}: {
  expeditionId: string;
  areaName: string;
  /** ダメージチャレンジのエリアなら、そのエリアの ID（ランキングへのリンクに使う） */
  challengeAreaId?: number | null;
  /** 終わったあと「もう一度挑戦」で同じエリアに出発する（チュートリアルは null） */
  retryAreaId?: number | null;
  /** 探索に持ってきた料理（なければ null） */
  dishName?: string | null;
  /** エリアの種類（終わったら、その種類のエリア一覧に戻る。チュートリアルは null） */
  areaKind?: "story" | "event" | null;
  clearAmount: number;
  totalSquares: number;
  initial: { status: Status; position: number; log: LogEntry[] };
  initialBattle: { id: string; state: BattleState } | null;
  /** 探索中に使えるアイテム（戦闘用・ポーズ中用） */
  initialItems: RunItems;
  names: Names;
  /** UI エディタで設定した、戦闘とガイドのウィンドウの配置 */
  layouts: { battle: ScreenLayout; guide: ScreenLayout };
  /** チュートリアル中なら、ガイドと最初のモンスターの候補 */
  tutorial: { guides: Record<string, Guide>; starterOptions: StarterOption[] } | null;
  /** シーン: チュートリアルの場面ごとのシーン（tutorial.intro など）・エリアの中のシーン・プレイヤーの名前 */
  scenes: { tutorial: Record<string, SceneData>; area: AreaScene[]; player: string };
}) {
  const t = useText();
  // すでに見せたエリアの中のシーン（同じ探索の中では 1 回だけ）
  const playedArea = useRef(new Set<AreaScene>());
  // 表示待ちのシーン（チュートリアルのガイド・エリアの中のシーン）。先頭から順に見せる
  const [sceneQueue, setSceneQueue] = useState<SceneData[]>(() => [
    ...(tutorial && initial.log.length === 0 ? ["intro", "explore"].flatMap((k) => tutorialScene(k)) : []),
    ...(initial.log.length === 0 ? areaScenes((a) => a.timing === "start") : []),
  ]);
  /** チュートリアルの場面のシーン（シーンがなければ、ガイドの文章を 1 行のシーンにする） */
  function tutorialScene(key: string): SceneData[] {
    if (!tutorial) return [];
    const scene = scenes.tutorial[`tutorial.${key}`];
    if (scene) return [scene];
    const g = tutorial.guides[key];
    return g ? [{ id: -1, name: g.title, lines: [{ name: g.title, imagePath: null, position: "center", characterId: null, text: g.body }] }] : [];
  }
  /** エリアの中のシーン（同じ探索の中では 1 回だけ） */
  function areaScenes(match: (a: AreaScene) => boolean): SceneData[] {
    const list = scenes.area.filter((a) => match(a) && !playedArea.current.has(a));
    list.forEach((a) => playedArea.current.add(a));
    return list.map((a) => a.scene);
  }
  const queueScenes = (list: SceneData[]) => {
    if (list.length) setSceneQueue((q) => [...q, ...list]);
  };
  const shown = useRef(new Set<string>(["intro", "explore"]));
  const showGuides = (...keys: string[]) => {
    if (!tutorial) return;
    const next = keys.filter((k) => !shown.current.has(k));
    next.forEach((k) => shown.current.add(k));
    queueScenes(next.flatMap((k) => tutorialScene(k)));
  };
  const [needStarter, setNeedStarter] = useState(false);
  // 選択イベント: 選んでもらう道（選ぶまで進まない）
  const [offer, setOffer] = useState<RouteOption[] | null>(null);
  // 道を選んだ直後: 何に当たったかを見せてから、イベントを起こす
  const [reveal, setReveal] = useState<{ kind: RevealKind; route: string; done: () => void } | null>(null);
  // 釣りのミニゲーム（終わるまで進まない）
  const [fishing, setFishing] = useState<Extract<StepEvent, { type: "fishing" }> | null>(null);
  // ポーズ中の編成パネル
  const [board, setBoard] = useState<{ monsters: BoardMonster[]; boxCapacity: number } | null>(null);
  const openBoard = async () => setBoard(await loadBoardAction());
  // ポーズ中のアイテムのパネル。アイテムの所持数は、戦闘のあとや使ったあとに読み直す
  const [itemsOpen, setItemsOpen] = useState(false);
  const [runItems, setRunItems] = useState(initialItems);
  const reloadItems = () => loadRunItems().then(setRunItems, () => {});
  const [status, setStatus] = useState<Status>(initial.status);
  const [position, setPosition] = useState(initial.position);
  const [log, setLog] = useState<LogEntry[]>(initial.log);
  const [battle, setBattle] = useState(initialBattle);
  const [summary, setSummary] = useState<BattleSummary | null>(null);
  const [challenge, setChallenge] = useState<ChallengeResult | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logEnd = useRef<HTMLLIElement>(null);
  // 仲間になる確率の表示に使う（戦闘ごとに読み直す。途中で仲間が増えると、同じ種族の倍率が変わるため）
  const [recruit, setRecruit] = useState<(RecruitView & { battleId: string }) | null>(null);
  useEffect(() => {
    if (!battle || battle.state.boss) return;
    let live = true;
    const battleId = battle.id;
    const species = [...new Set(battle.state.fighters.filter((f) => f.side === "enemy").map((f) => f.speciesId))];
    (async () => {
      const supabase = createClient();
      // 端末に保存されたログイン情報から（通信しない）
      const { data: auth } = await supabase.auth.getSession();
      const userId = auth.session?.user.id;
      if (!userId) return;
      const [ranks, owned] = await Promise.all([
        cachedMaster("ranks", () => supabase.from("Ranks").select("code, exp_rate, recruit_rate, growth_rate")),
        supabase.from("Player_Monsters").select("species_id").eq("owner_id", userId).in("species_id", species),
      ]);
      if (!live || ranks.error || owned.error) return;
      setRecruit({ battleId, ranks: toRankTable(ranks.data as RankData[]), owned: new Set(owned.data.map((m) => m.species_id)) });
    })().catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle?.id]);

  // 自動で 1 マスずつ進める（ポーズ中・戦闘中・通信中・エラー時は止める）
  useEffect(() => {
    if (status !== "exploring" || paused || busy || error || battle || summary || needStarter || offer || fishing || sceneQueue.length) return;
    // 次のマスに着いたときのシーン（マスのできごとの前に見せる）
    const arrive = areaScenes((a) => a.timing === "square" && a.position === position + 1);
    if (arrive.length) {
      queueScenes(arrive);
      return;
    }
    const timer = setTimeout(async () => {
      setBusy(true);
      const res = await advanceAction(expeditionId);
      if (res.error || !res.result) {
        setBusy(false);
        setError(res.error ?? "通信に失敗しました");
        return;
      }
      const r = res.result;
      if (r.event.type === "need_starter") {
        setBusy(false);
        setNeedStarter(true);
        showGuides("starter");
        return;
      }
      await applyStep(r);
      setBusy(false);
    }, STEP_INTERVAL);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, paused, busy, error, battle, summary, needStarter, offer, fishing, sceneQueue.length, position, expeditionId]);

  /** 進んだ結果（advance / choose_route）を画面に反映する */
  async function applyStep(r: AdvanceResult) {
    const ev = r.event;
    if (ev.type === "need_starter") return;
    if (ev.type === "choice_offer") {
      setOffer(ev.routes);
      return;
    }
    if (ev.type === "fishing") {
      setFishing(ev);
      return;
    }
    setLog((l) => [...l, ev]);
    if (ev.type === "loot") showGuides("loot");
    setPosition(r.position);
    if (r.finish) setStatus(r.finish);
    if (r.battleId) {
      // 戦闘の状態は進んだ結果と一緒に届く（届かなければ読み直す）
      const b = r.battleState ? { state: r.battleState, error: undefined } : await loadBattleAction(r.battleId);
      if (b.state) {
        setBattle({ id: r.battleId, state: b.state });
        showGuides("battle");
        // ボスの前のシーン
        if (b.state.boss) queueScenes(areaScenes((a) => a.timing === "boss"));
      } else setError(b.error ?? "戦闘を読み込めませんでした");
    }
  }

  /** 選択イベントで道を選ぶ */
  const chooseRoute = async (routeId: number) => {
    setBusy(true);
    const res = await chooseRouteAction(expeditionId, routeId);
    if (res.error || !res.result) {
      setBusy(false);
      setError(res.error ?? "通信に失敗しました");
      return;
    }
    const kind = revealKindOf(res.result);
    const route = offer?.find((r) => r.id === routeId)?.name ?? "";
    setOffer(null);
    if (kind) {
      await new Promise<void>((resolve) => {
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          setReveal(null);
          resolve();
        };
        setReveal({ kind, route, done });
      });
    }
    await applyStep(res.result);
    setBusy(false);
  };

  // チュートリアルの終わり・クリアしたときのシーン
  useEffect(() => {
    if (status === "cleared" && !battle && !summary) queueScenes(areaScenes((a) => a.timing === "clear"));
    if (status !== "exploring" && !battle) showGuides("party", "finish");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, battle]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [log.length]);

  const onBattleFinished = (details: Record<string, unknown>, state: BattleState) => {
    const won = state.result === "won";
    const fled = state.result === "fled";
    const recruit = details.recruit as { species_id: number; level: number } | null;
    const houseChest = won && !!details.houseChest;
    const drops = won ? ((details.drops ?? []) as { item_id: number; name: string; quantity: number; from: string[]; rare?: boolean }[]) : [];
    const levels = (details.levels_gained ?? {}) as Record<string, number>;
    const exp = (details.exp ?? []) as { monster_id: string; amount: number }[];
    if (details.challenge) setChallenge(details.challenge as ChallengeResult);
    const nameOf = (id: string) => state.fighters.find((f) => f.monsterId === id)?.name ?? "？";
    setSummary({
      outcome: won ? "won" : fled ? "fled" : "lost",
      exp: exp.map((e) => ({ name: nameOf(e.monster_id), amount: e.amount, levels: levels[e.monster_id] ?? 0 })),
      recruited: recruit ? `${names.species[recruit.species_id] ?? "モンスター"} Lv${recruit.level}` : null,
      inStorage: !!details.recruited_in_storage,
      drops: drops.map((d) => ({ name: d.name, quantity: d.quantity, from: d.from ?? [], rare: !!d.rare })),
    });
    setLog((l) => [
      ...l,
      {
        type: "battle_end",
        position: position + 1,
        boss: state.boss,
        outcome: won ? "win" : fled ? "flee" : "lose",
        recruited: recruit,
        ...(houseChest ? { houseChest: true } : {}),
        ...(drops.length ? { drops: drops.map((d) => ({ item_id: d.item_id, quantity: d.quantity })) } : {}),
      },
    ]);
    if (fled) setStatus("abandoned");
    else if (!won) setStatus("failed");
    else if (state.boss) setStatus("cleared");
    else setPosition((p) => p + 1);
  };

  const closeBattle = () => {
    reloadItems();
    setSummary(null);
    setBattle(null);
    showGuides("recruit");
  };

  const current = sceneQueue[0] ?? null;
  const guideModal = current && (
    <ScenePlayer
      key={`${sceneQueue.length}-${current.id}-${current.name}`}
      scene={current}
      player={scenes.player}
      onEnd={() => {
        if (current.id > 0) markSceneSeen(createClient(), current.id).catch(() => {});
        setSceneQueue((q) => q.slice(1));
      }}
    />
  );

  // チュートリアル: 初めての戦闘の前に、最初のモンスターを選ぶ
  if (needStarter && tutorial) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">最初の仲間を選ぼう</h1>
        <StarterPicker
          options={tutorial.starterOptions}
          onChoose={async (id) => {
            const res = await chooseStarterAction(id);
            if (!res.error) setNeedStarter(false);
            return res;
          }}
        />
        {guideModal}
      </div>
    );
  }

  const retreat = async () => {
    if (!confirm(t("explore.retreat_confirm"))) return;
    setBusy(true);
    const res = await retreatAction(expeditionId);
    setBusy(false);
    if (res.error) setError(res.error);
    else {
      setLog((l) => [...l, { type: "retreat", position }]);
      setStatus("retreated");
    }
  };

  // この探索で見つけた宝箱の数（記録から数える）
  const chestsFound = log.filter(
    (e) =>
      (e.type === "loot" && e.source === "chest" && !e.gain && e.found) ||
      (e.type === "route" && e.kind === "special_chest" && e.found) ||
      (e.type === "battle_end" && e.houseChest),
  ).length;

  const progress = totalSquares > 0 ? Math.min(position / totalSquares, 1) : 1;
  const atBoss = position >= totalSquares;

  // 戦闘中（画面全体に重ねて表示する）
  if (battle) {
    const resultPanel = summary && (
      <div className="flex h-full flex-col gap-2 text-sm">
        <p className="text-lg font-bold">{challenge && summary.outcome !== "fled" ? "チャレンジ終了！" : t(summary.outcome === "won" ? "battle.won" : summary.outcome === "fled" ? "battle.fled" : "battle.lost")}</p>
        {summary.outcome === "fled" && <p>{t("battle.fled_body")}</p>}
        {challenge && <ChallengeSummary result={challenge} areaId={challengeAreaId} />}
        {summary.exp.length > 0 && (
          <p>
            {summary.exp
              .map((e) => `${t("battle.exp", { name: e.name, exp: e.amount.toLocaleString() })}${e.levels ? t("battle.level_up", { levels: e.levels }) : ""}`)
              .join("　")}
          </p>
        )}
        {summary.drops.map((d) => (
          <p key={d.name} className="font-semibold text-amber-700 dark:text-amber-400">
            {d.rare && <span className="mr-1 rounded bg-fuchsia-600 px-1.5 text-xs text-white">{t("battle.drop_rare")}</span>}
            {t("battle.drop", { name: d.from.join("・"), item: d.name, quantity: d.quantity })}
          </p>
        ))}
        {summary.recruited && (
          <p className="font-semibold text-emerald-700 dark:text-emerald-400">
            {t("battle.recruited", { monster: summary.recruited })}
            {summary.inStorage && t("battle.recruited_storage")}
          </p>
        )}
        <div className="mt-auto">
          <button onClick={closeBattle} className="rounded-md bg-emerald-600 px-4 py-2 font-medium text-white">
            {t(status === "exploring" ? "battle.continue" : "battle.to_result")}
          </button>
        </div>
      </div>
    );
    return (
      <>
        <p className="opacity-60">戦闘中…</p>
        <BattleView
          battleId={battle.id}
          initial={battle.state}
          items={runItems.battle}
          layout={layouts.battle}
          title={`${areaName} — ${battle.state.challenge ? "ダメージチャレンジ" : battle.state.boss ? "ボス戦" : battle.state.house ? "モンスターハウス" : "戦闘"}`}
          result={resultPanel}
          canFlee={!tutorial}
          hold={!!current}
          onFinished={onBattleFinished}
          recruit={recruit?.battleId === battle.id ? recruit : undefined}
        />
        {guideModal}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {areaName}
          {dishName && <span className="ml-3 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100">料理: {dishName}</span>}
        </h1>
        <span className="text-sm tabular-nums opacity-70">{atBoss ? t("log.boss_square") : t("explore.progress", { position, total: totalSquares })}</span>
      </div>

      <div
        className="h-3 overflow-hidden rounded-full bg-black/10 dark:bg-white/15"
        role="progressbar"
        aria-valuenow={Math.round(progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${progress * 100}%` }} />
      </div>

      <ol className="max-h-[400px] space-y-2 overflow-y-auto rounded-xl border border-black/10 p-3 text-sm dark:border-white/15">
        {log.length === 0 && <li className="opacity-60">{t("log.start")}</li>}
        {log.map((e, i) => (
          <li key={i} className="flex gap-2">
            <span className="w-14 shrink-0 text-xs tabular-nums opacity-50">
              {"boss" in e && e.boss ? t("log.boss_square") : e.type === "retreat" || e.type === "battle_end" ? "" : t("log.square", { position: e.position })}
            </span>
            <span>{describe(e, names, t)}</span>
          </li>
        ))}
        <li ref={logEnd} />
      </ol>

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
          <button onClick={() => setError(null)} className="ml-3 underline">
            再試行
          </button>
        </div>
      )}

      {offer && status === "exploring" && (
        <div className="space-y-2 rounded-xl border-2 border-violet-400 bg-violet-50/70 p-3 dark:bg-violet-950/40">
          <p className="font-bold text-violet-900 dark:text-violet-200">{t("explore.choose")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {offer.map((r) => (
              <button
                key={r.id}
                disabled={busy}
                onClick={() => chooseRoute(r.id)}
                className="rounded-lg border border-violet-500 bg-white px-4 py-3 text-left hover:bg-violet-100 disabled:opacity-50 dark:bg-black/30 dark:hover:bg-violet-900/50"
              >
                <span className="block font-semibold">{r.name}</span>
                {r.description && <span className="mt-0.5 block text-xs opacity-70">{r.description}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {reveal && status === "exploring" && <RouteReveal kind={reveal.kind} route={reveal.route} onDone={reveal.done} />}
      {fishing && status === "exploring" && (
        <FishingGame
          key={`${fishing.position}-${fishing.seed}`}
          expeditionId={expeditionId}
          event={fishing}
          describe={(e) => describe(e, names, t)}
          onDone={(r) => {
            setFishing(null);
            void applyStep(r);
          }}
          onError={(m) => {
            setFishing(null);
            setError(m);
          }}
        />
      )}
      {guideModal}
      {status === "exploring" && paused && !tutorial && <BattleAutoSettings />}
      {board && status === "exploring" && paused && (
        <div className="max-h-[360px] overflow-y-auto rounded-xl border border-emerald-500 p-3">
          <p className="mb-2 text-sm opacity-70">{t("explore.party_note")}</p>
          <MonsterBoard monsters={board.monsters} boxCapacity={board.boxCapacity} embedded onChanged={openBoard} />
        </div>
      )}
      {itemsOpen && status === "exploring" && paused && (
        <div className="max-h-[360px] overflow-y-auto rounded-xl border border-sky-500 p-3">
          <ExploreItemPanel expeditionId={expeditionId} items={runItems.explore} onUsed={reloadItems} />
        </div>
      )}
      {status === "exploring" ? (
        <div className="flex gap-2">
          <button
            onClick={() => {
              setPaused((p) => !p);
              setBoard(null);
              setItemsOpen(false);
            }}
            className="flex-1 rounded-md bg-emerald-600 px-4 py-3 font-medium text-white hover:bg-emerald-700"
          >
            {t(paused ? "explore.resume" : "explore.pause")}
          </button>
          {paused && (
            <button
              onClick={() => {
                setItemsOpen(false);
                if (board) setBoard(null);
                else openBoard();
              }}
              className="flex-1 rounded-md border border-emerald-600 px-4 py-3 font-medium text-emerald-700 dark:text-emerald-400"
            >
              {t(board ? "explore.party_close" : "explore.party")}
            </button>
          )}
          {paused && (
            <button
              onClick={() => {
                setBoard(null);
                setItemsOpen((o) => !o);
              }}
              className="flex-1 rounded-md border border-sky-600 px-4 py-3 font-medium text-sky-700 dark:text-sky-400"
            >
              {t(itemsOpen ? "explore.items_close" : "explore.items")}
            </button>
          )}
          {paused && !tutorial && (
            <button
              disabled={busy}
              onClick={retreat}
              className="flex-1 rounded-md border border-red-600 px-4 py-3 font-medium text-red-700 disabled:opacity-50 dark:text-red-400"
            >
              {t("explore.retreat")}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl bg-black/5 p-4 dark:bg-white/10">
          <p className="text-lg font-bold">
            {status === "cleared" && t(tutorial ? "result.cleared_tutorial" : "result.cleared")}
            {status === "failed" && t("result.failed")}
            {status === "retreated" && t("result.retreated")}
            {status === "abandoned" && t("result.abandoned")}
          </p>
          <p className="text-sm">
            {status === "cleared" && t("result.cleared_body", { amount: clearAmount.toLocaleString() })}
            {status === "retreated" && chestsFound > 0 && t("result.retreated_chests")}
            {status === "failed" && t("result.failed_body")}
            {status === "retreated" && t("result.retreated_body")}
            {status === "abandoned" && t("result.abandoned_body")}
          </p>
          {challenge && <ChallengeSummary result={challenge} areaId={challengeAreaId} />}
          {!challenge && challengeAreaId && (
            <Link href={`/explore/ranking?area=${challengeAreaId}`} className="inline-block text-sm text-amber-700 underline dark:text-amber-300">
              ランキングを見る →
            </Link>
          )}
          {status === "cleared" && <ClearedChests expeditionId={expeditionId} />}
          <div className="flex flex-wrap items-start gap-2">
            {retryAreaId && <StartButton areaId={retryAreaId} label="もう一度挑戦" />}
            <Link href={areaKind ? `/explore?kind=${areaKind}` : "/explore"} className="rounded-md bg-emerald-600 px-4 py-2 font-medium text-white">
              {t("result.to_areas")}
            </Link>
            <Link href="/monsters" className="rounded-md border border-black/20 px-4 py-2 dark:border-white/20">
              {t("result.to_monsters")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** ダメージチャレンジの結果（与えたダメージ・自己ベスト・順位） */
function ChallengeSummary({ result, areaId }: { result: ChallengeResult; areaId: number | null }) {
  return (
    <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-3 text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
      <p className="text-xs font-semibold opacity-80">与えたダメージの合計</p>
      <p className="text-3xl font-extrabold tabular-nums">{result.damage.toLocaleString()}</p>
      <p className="text-sm">
        {result.improved ? (
          <span className="font-bold text-rose-600 dark:text-rose-300">{result.previous == null ? "初めての記録！" : "自己ベスト更新！"}</span>
        ) : (
          <>自己ベスト {result.best.toLocaleString()}</>
        )}
        <span className="ml-2">いま {result.rank} 位</span>
      </p>
      {result.raid && (
        <div className="mt-2 space-y-1 border-t border-amber-400/60 pt-2">
          <p className="text-sm font-bold">
            レイド「{result.raid.name}」に {result.damage.toLocaleString()} ダメージ！
            {result.raid.defeated && <span className="ml-1 text-rose-600 dark:text-rose-300">討伐完了！</span>}
          </p>
          <div className="h-3 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
            <div
              className="h-full bg-gradient-to-r from-rose-500 to-purple-600"
              style={{ width: `${(Math.max(0, result.raid.hp - result.raid.total) / result.raid.hp) * 100}%` }}
            />
          </div>
          <p className="text-xs tabular-nums">
            ボスの残り HP {Math.max(0, result.raid.hp - result.raid.total).toLocaleString()} / {result.raid.hp.toLocaleString()}
            <span className="ml-2">あなたの合計 {result.raid.mine.toLocaleString()}（{result.raid.rank} 位）</span>
          </p>
          <Link href={`/event?id=${result.raid.event_id}`} className="inline-block text-sm font-semibold underline">
            レイドのほうびを見る →
          </Link>
        </div>
      )}
      {areaId && (
        <Link href={`/explore/ranking?area=${areaId}`} className="mt-1 inline-block text-sm font-semibold underline">
          ランキングを見る →
        </Link>
      )}
    </div>
  );
}
