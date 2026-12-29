"use client";

import { useState } from "react";
import { NumberInput } from "@/components/NumberInput";
import {
  AREA_SCOPES,
  MISSION_METRICS,
  formatPeriod,
  fromJstInput,
  isEventOpen,
  toJstInput,
  type AreaScope,
  type EventRow,
  type MissionMetric,
  type RewardKind,
} from "@/lib/game/events";
import { publicImageUrl } from "@/lib/game/storage";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

type Option = { id: number; name: string };

export type RewardDraft = { reward_kind: RewardKind; reward_id: number | null; reward_quantity: number; reward_level: number | null };
export type ExchangeDraft = RewardDraft & { id?: number; cost_item_id: number | null; cost_quantity: number; limit_per_player: number | null };
export type MissionDraft = {
  id?: number;
  /** 画面の中だけの目印（保存済みなら id、新しいものは負の数）。前提ミッションの指定に使う */
  ref: number;
  /** 前提ミッション（ref）。その報酬を受け取るまで暗くなる */
  prereq: number | null;
  rewards: RewardDraft[];
  kind: "period" | "daily";
  title: string;
  metric: MissionMetric;
  area_scope: AreaScope;
  area_id: number | null;
  item_id: number | null;
  target: number;
};
export type RaidRewardDraft = RewardDraft & { id?: number; kind: "shared" | "personal"; threshold: number };
export type RaidDraft = {
  id?: number;
  area_id: number | null;
  name: string;
  hp: number;
  /** 開始（日本時間の datetime-local。空ならイベントの開始と同時） */
  starts: string;
  damage_total?: number;
  rewards: RaidRewardDraft[];
};
type AreaOption = Option & { kind: string; event_id: number | null; challenge_turns: number | null };
type Draft = {
  id?: number;
  name: string;
  summary: string;
  description: string;
  banner_path: string | null;
  wiki_page_id: number | null;
  /** 予告の開始（空なら予告なし） */
  announce: string;
  starts: string;
  ends: string;
  sort_order: number;
  area_ids: number[];
  item_ids: number[];
  exchanges: ExchangeDraft[];
  missions: MissionDraft[];
  raids: RaidDraft[];
};

const input = "w-full rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const small = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const REWARD_KINDS: Record<RewardKind, string> = { item: "アイテム", equipment: "装備", monster: "モンスター", perica: "ペリーカ" };

const emptyReward = (): RewardDraft => ({ reward_kind: "item", reward_id: null, reward_quantity: 1, reward_level: null });

/** 報酬の選び方（種類・中身・数・レベル） */
function RewardFields({
  value,
  onChange,
  lists,
}: {
  value: RewardDraft;
  onChange: (v: RewardDraft) => void;
  lists: { items: Option[]; equipments: Option[]; species: Option[] };
}) {
  const options = value.reward_kind === "item" ? lists.items : value.reward_kind === "equipment" ? lists.equipments : value.reward_kind === "monster" ? lists.species : [];
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select
        value={value.reward_kind}
        onChange={(e) => {
          const k = e.target.value as RewardKind;
          onChange({ ...value, reward_kind: k, reward_id: null, reward_level: k === "monster" ? 1 : null, reward_quantity: k === "perica" ? 1000 : 1 });
        }}
        className={small}
      >
        {(Object.keys(REWARD_KINDS) as RewardKind[]).map((k) => (
          <option key={k} value={k}>
            {REWARD_KINDS[k]}
          </option>
        ))}
      </select>
      {value.reward_kind !== "perica" && (
        <select value={value.reward_id ?? ""} onChange={(e) => onChange({ ...value, reward_id: e.target.value ? Number(e.target.value) : null })} className={`${small} max-w-48`}>
          <option value="">（選ぶ）</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
      {value.reward_kind === "monster" && (
        <>
          Lv
          <NumberInput min={1} max={99} value={value.reward_level ?? 1} onChange={(e) => onChange({ ...value, reward_level: Number(e.target.value) || 1 })} className={`${small} w-14`} />
        </>
      )}
      {value.reward_kind === "perica" ? "" : "×"}
      <NumberInput
        min={1}
        max={999999}
        value={value.reward_quantity}
        onChange={(e) => onChange({ ...value, reward_quantity: Number(e.target.value) || 1 })}
        className={`${small} w-20`}
      />
      {value.reward_kind === "perica" && "P"}
    </span>
  );
}

/** 1 つのイベントの編集 */
function EventForm({
  initial,
  areas,
  items,
  equipments,
  species,
  wiki,
  onDone,
}: {
  initial: Draft;
  areas: AreaOption[];
  items: (Option & { event_id: number | null })[];
  equipments: Option[];
  species: Option[];
  wiki: Option[];
  onDone: () => void;
}) {
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const lists = { items, equipments, species };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const toggle = (k: "area_ids" | "item_ids", id: number) => set(k, d[k].includes(id) ? d[k].filter((x) => x !== id) : [...d[k], id]);
  const setExchange = (i: number, v: ExchangeDraft) => set("exchanges", d.exchanges.map((x, j) => (j === i ? v : x)));
  const setMission = (i: number, v: MissionDraft) => set("missions", d.missions.map((x, j) => (j === i ? v : x)));
  const setRaid = (i: number, v: RaidDraft) => set("raids", d.raids.map((x, j) => (j === i ? v : x)));
  const challengeAreas = areas.filter((a) => a.challenge_turns != null);
  const move = <T,>(list: T[], i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const img = await compressImage(file, IMAGE_MAX_SIDE.events);
      const path = `events/banner-${Date.now()}.${img.ext}`;
      const { error } = await createClient().storage.from("Images").upload(path, img.blob, { cacheControl: "3600", upsert: false, contentType: img.type || undefined });
      if (error) throw new Error(error.message);
      set("banner_path", path);
      setMessage({ text: "バナーをアップロードしました（「イベントを保存」で反映されます）" });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  const problem = (): string | null => {
    if (!d.name.trim()) return "イベントの名前を入れてください";
    if (!d.starts || !d.ends) return "開始と終了の日時を入れてください";
    if (fromJstInput(d.ends) <= fromJstInput(d.starts)) return "終了は開始より後にしてください";
    if (d.announce && fromJstInput(d.announce) >= fromJstInput(d.starts)) return "予告の開始は、イベントの開始より前にしてください";
    for (const [i, x] of d.exchanges.entries()) {
      if (!x.cost_item_id) return `交換 ${i + 1}: 払うアイテムを選んでください`;
      if (x.reward_kind !== "perica" && !x.reward_id) return `交換 ${i + 1}: もらうものを選んでください`;
    }
    for (const [i, m] of d.missions.entries()) {
      if (!m.title.trim()) return `ミッション ${i + 1}: 名前を入れてください`;
      if (m.metric === "gain_item" && !m.item_id) return `ミッション ${i + 1}: 数えるアイテムを選んでください`;
      if ((m.metric === "clear" || m.metric === "win") && m.area_scope === "area" && !m.area_id) return `ミッション ${i + 1}: エリアを選んでください`;
      if (!m.rewards.length) return `ミッション ${i + 1}: 報酬を 1 つ以上足してください`;
      if (m.rewards.some((r) => r.reward_kind !== "perica" && !r.reward_id)) return `ミッション ${i + 1}: 報酬を選んでください`;
      if (m.prereq != null) {
        const j = d.missions.findIndex((x) => x.ref === m.prereq);
        if (j < 0) return `ミッション ${i + 1}: 前提ミッションが見つかりません（選び直してください）`;
        if (j >= i) return `ミッション ${i + 1}: 前提ミッションは、一覧でそれより上に置いてください`;
      }
    }
    for (const [i, r] of d.raids.entries()) {
      if (!r.name.trim()) return `レイド ${i + 1}: ボスの名前を入れてください`;
      if (!r.area_id) return `レイド ${i + 1}: エリアを選んでください`;
      if (d.raids.some((x, j) => j !== i && x.area_id === r.area_id)) return `レイド ${i + 1}: 同じエリアを 2 つのレイドに使えません`;
      if (r.starts && (fromJstInput(r.starts) < fromJstInput(d.starts) || fromJstInput(r.starts) >= fromJstInput(d.ends)))
        return `レイド ${i + 1}: 開始はイベントの期間の中にしてください`;
      for (const [k, w] of r.rewards.entries()) {
        if (w.kind === "shared" && w.threshold > 100) return `レイド ${i + 1} のほうび ${k + 1}: みんなのほうびは 100% までにしてください`;
        if (w.reward_kind !== "perica" && !w.reward_id) return `レイド ${i + 1} のほうび ${k + 1}: ほうびを選んでください`;
      }
    }
    return null;
  };

  const save = async () => {
    const p = problem();
    if (p) return setMessage({ text: p, error: true });
    setBusy(true);
    setMessage(null);
    const supabase = createClient();
    const raidAreas = d.raids.map((r) => r.area_id!);
    const { data: eid, error } = await supabase.rpc("save_event", {
      p_event: {
        id: d.id ?? null,
        name: d.name,
        summary: d.summary,
        description: d.description,
        banner_path: d.banner_path,
        wiki_page_id: d.wiki_page_id,
        announce_at: d.announce ? fromJstInput(d.announce) : "",
        starts_at: fromJstInput(d.starts),
        ends_at: fromJstInput(d.ends),
        sort_order: d.sort_order,
        area_ids: [...new Set([...d.area_ids, ...raidAreas])],
        item_ids: d.item_ids,
      },
      p_exchanges: d.exchanges as never,
      p_missions: d.missions.map((m) => ({
        id: m.id,
        kind: m.kind,
        title: m.title,
        metric: m.metric,
        area_scope: m.area_scope,
        area_id: m.area_id,
        item_id: m.item_id,
        target: m.target,
        rewards: m.rewards,
        prereq_index: m.prereq == null ? null : d.missions.findIndex((x) => x.ref === m.prereq),
      })) as never,
    });
    if (error) {
      setBusy(false);
      return setMessage({ text: error.message, error: true });
    }
    const raids = await supabase.rpc("save_event_raids", {
      p_event_id: eid,
      p_raids: d.raids.map((r) => ({ id: r.id, area_id: r.area_id, name: r.name, hp: r.hp, rewards: r.rewards, starts_at: r.starts ? fromJstInput(r.starts) : "" })) as never,
    });
    setBusy(false);
    if (raids.error) return setMessage({ text: `イベントは保存しましたが、レイドを保存できませんでした: ${raids.error.message}`, error: true });
    notifyChanged();
    onDone();
  };

  const remove = async () => {
    if (!d.id || !confirm(`「${d.name}」を消しますか？（交換・ミッション・進み具合も消えます。限定エリア・アイテムは残り、イベントなしになります）`)) return;
    setBusy(true);
    const { error } = await createClient().rpc("delete_event", { p_event_id: d.id });
    setBusy(false);
    if (error) return setMessage({ text: error.message, error: true });
    notifyChanged();
    onDone();
  };

  const banner = publicImageUrl(d.banner_path);
  return (
    <div className="space-y-4 rounded-xl bg-white p-4 text-sm dark:bg-neutral-950">
      {message && (
        <p className={`rounded p-2 ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="font-semibold">名前</span>
          <input value={d.name} onChange={(e) => set("name", e.target.value)} className={input} placeholder="お正月イベント" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold">バナーの一言</span>
          <input value={d.summary} onChange={(e) => set("summary", e.target.value)} className={input} placeholder="限定エリアと特別交換を開催中！" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold">開始（日本時間）</span>
          <input type="datetime-local" value={d.starts} onChange={(e) => set("starts", e.target.value)} className={input} />
        </label>
        <label className="space-y-1">
          <span className="font-semibold">終了（日本時間）</span>
          <input type="datetime-local" value={d.ends} onChange={(e) => set("ends", e.target.value)} className={input} />
          <span className="block text-xs opacity-60">この時刻になった瞬間に終わります（例: 1/8 0:00 なら 1/7 23:59 まで）</span>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">予告の開始（日本時間・空なら予告なし）</span>
          <span className="flex items-center gap-2">
            <input type="datetime-local" value={d.announce} onChange={(e) => set("announce", e.target.value)} className={input} />
            {d.announce && (
              <button type="button" onClick={() => set("announce", "")} className="shrink-0 text-xs underline">
                予告なし
              </button>
            )}
          </span>
          <span className="block text-xs opacity-60">
            この時刻から開始まで、ホーム・攻略トップに「開催予告」のバナーを出します。イベントページでは名前・期間・説明・攻略記事だけ見られます（交換・ミッション・限定エリア・レイドは開始から）。
          </span>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">攻略記事（バナー・イベントページから開く）</span>
          <select value={d.wiki_page_id ?? ""} onChange={(e) => set("wiki_page_id", e.target.value ? Number(e.target.value) : null)} className={input}>
            <option value="">（なし）</option>
            {wiki.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <span className="block text-xs opacity-60">記事は「攻略」の画面で書きます。攻略トップのバナーは、記事があれば記事へ、なければイベントページへ飛びます</span>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">並び順（小さいほど上）</span>
          <NumberInput value={d.sort_order} onChange={(e) => set("sort_order", Number(e.target.value) || 0)} className={input} />
        </label>
      </div>

      <div className="space-y-1">
        <span className="font-semibold">バナー画像</span>
        <div className="flex flex-wrap items-center gap-3">
          {banner ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={banner} alt="" className="aspect-[4/1] w-80 rounded object-cover" />
          ) : (
            <span className="flex aspect-[4/1] w-80 items-center justify-center rounded bg-gradient-to-r from-rose-600 via-amber-500 to-rose-600 font-black text-white">{d.name || "（名前）"}</span>
          )}
          <label className="cursor-pointer text-emerald-700 underline dark:text-emerald-400">
            {busy ? "アップロード中…" : banner ? "画像を変える" : "画像を選ぶ"}
            <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
          {banner && (
            <button onClick={() => set("banner_path", null)} className="underline opacity-70">
              外す
            </button>
          )}
        </div>
        <p className="text-xs opacity-60">横 4 : 縦 1 で表示します（はみ出すところは切り抜き）。画像がなければ名前を出します。</p>
      </div>

      <label className="block space-y-1">
        <span className="font-semibold">イベントページの説明（Markdown）</span>
        <textarea value={d.description} onChange={(e) => set("description", e.target.value)} rows={6} className={`${input} font-mono`} />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <fieldset className="space-y-1">
          <legend className="font-semibold">限定エリア（期間外は出発・スキップできず、一覧にも出ません）</legend>
          <div className="max-h-48 space-y-0.5 overflow-y-auto rounded border border-black/10 p-2 dark:border-white/15">
            {areas.map((a) => {
              const other = a.event_id != null && a.event_id !== d.id;
              return (
                <label key={a.id} className={`flex items-center gap-2 ${other && !d.area_ids.includes(a.id) ? "opacity-50" : ""}`}>
                  <input type="checkbox" checked={d.area_ids.includes(a.id)} onChange={() => toggle("area_ids", a.id)} />
                  {a.name}
                  <span className="text-xs opacity-60">{a.kind === "event" ? "イベント探索" : "ストーリー"}</span>
                  {other && <span className="text-xs text-amber-700">（別のイベント）</span>}
                </label>
              );
            })}
          </div>
          <p className="text-xs opacity-60">エリアの中身（マス・敵・報酬）はエリアエディタで作ります。探索の種類は「イベント探索」にしておくと、イベント探索の一番上に出ます。</p>
        </fieldset>
        <fieldset className="space-y-1">
          <legend className="font-semibold">限定アイテム（「○○ 限定」の印。期間が終わっても持ったまま）</legend>
          <div className="max-h-48 space-y-0.5 overflow-y-auto rounded border border-black/10 p-2 dark:border-white/15">
            {items.map((a) => {
              const other = a.event_id != null && a.event_id !== d.id;
              return (
                <label key={a.id} className={`flex items-center gap-2 ${other && !d.item_ids.includes(a.id) ? "opacity-50" : ""}`}>
                  <input type="checkbox" checked={d.item_ids.includes(a.id)} onChange={() => toggle("item_ids", a.id)} />
                  {a.name}
                  {other && <span className="text-xs text-amber-700">（別のイベント）</span>}
                </label>
              );
            })}
          </div>
          <p className="text-xs opacity-60">アイテムの中身・画像はアイテムエディタで作ります。限定エリアの落とし物・宝箱・クリア報酬などで手に入るようにしてください。</p>
        </fieldset>
      </div>

      <section className="space-y-2">
        <h3 className="font-bold">特別交換</h3>
        {d.exchanges.map((x, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 rounded border border-black/10 p-2 dark:border-white/15">
            <span className="font-semibold">払う</span>
            <select value={x.cost_item_id ?? ""} onChange={(e) => setExchange(i, { ...x, cost_item_id: e.target.value ? Number(e.target.value) : null })} className={`${small} max-w-48`}>
              <option value="">（アイテム）</option>
              {items.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            ×
            <NumberInput min={1} max={999999} value={x.cost_quantity} onChange={(e) => setExchange(i, { ...x, cost_quantity: Number(e.target.value) || 1 })} className={`${small} w-20`} />
            <span className="font-semibold">→ もらう</span>
            <RewardFields value={x} onChange={(v) => setExchange(i, { ...x, ...v })} lists={lists} />
            <span className="font-semibold">上限</span>
            <NumberInput
              min={1}
              value={x.limit_per_player ?? ""}
              placeholder="無制限"
              onChange={(e) => setExchange(i, { ...x, limit_per_player: e.target.value === "" ? null : Math.max(1, Number(e.target.value) || 1) })}
              className={`${small} w-20`}
            />
            回
            <span className="ml-auto flex gap-1">
              <button onClick={() => set("exchanges", move(d.exchanges, i, -1))} className="px-1">↑</button>
              <button onClick={() => set("exchanges", move(d.exchanges, i, 1))} className="px-1">↓</button>
              <button onClick={() => set("exchanges", d.exchanges.filter((_, j) => j !== i))} className="px-1 text-red-600">✕</button>
            </span>
          </div>
        ))}
        <button
          onClick={() => set("exchanges", [...d.exchanges, { cost_item_id: d.item_ids[0] ?? null, cost_quantity: 10, limit_per_player: null, ...emptyReward() }])}
          className="rounded border border-black/20 px-3 py-1 dark:border-white/20"
        >
          ＋ 交換を足す
        </button>
        <p className="text-xs opacity-60">上限は 1 人が交換できる回数（空なら無制限）。モンスターは 1 回に 10 体まで。</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold">ミッション</h3>
        {d.missions.map((m, i) => (
          <div key={i} className="space-y-1 rounded border border-black/10 p-2 dark:border-white/15">
            <div className="flex flex-wrap items-center gap-2">
              <select value={m.kind} onChange={(e) => setMission(i, { ...m, kind: e.target.value as MissionDraft["kind"] })} className={small}>
                <option value="period">イベント期間</option>
                <option value="daily">デイリー</option>
              </select>
              <input value={m.title} onChange={(e) => setMission(i, { ...m, title: e.target.value })} placeholder="ミッションの名前" className={`${small} min-w-48 flex-1`} />
              <span className="ml-auto flex gap-1">
                <button onClick={() => set("missions", move(d.missions, i, -1))} className="px-1">↑</button>
                <button onClick={() => set("missions", move(d.missions, i, 1))} className="px-1">↓</button>
                <button
                  onClick={() =>
                    set(
                      "missions",
                      d.missions.filter((_, j) => j !== i).map((x) => (x.prereq === m.ref ? { ...x, prereq: null } : x)),
                    )
                  }
                  className="px-1 text-red-600"
                >
                  ✕
                </button>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">条件</span>
              <select value={m.metric} onChange={(e) => setMission(i, { ...m, metric: e.target.value as MissionMetric })} className={small}>
                {(Object.keys(MISSION_METRICS) as MissionMetric[]).map((k) => (
                  <option key={k} value={k}>
                    {MISSION_METRICS[k]}
                  </option>
                ))}
              </select>
              {(m.metric === "clear" || m.metric === "win") && (
                <>
                  <select value={m.area_scope} onChange={(e) => setMission(i, { ...m, area_scope: e.target.value as AreaScope })} className={small}>
                    {(Object.keys(AREA_SCOPES) as AreaScope[]).map((k) => (
                      <option key={k} value={k}>
                        {AREA_SCOPES[k]}
                      </option>
                    ))}
                  </select>
                  {m.area_scope === "area" && (
                    <select value={m.area_id ?? ""} onChange={(e) => setMission(i, { ...m, area_id: e.target.value ? Number(e.target.value) : null })} className={`${small} max-w-48`}>
                      <option value="">（エリア）</option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
              {m.metric === "gain_item" && (
                <select value={m.item_id ?? ""} onChange={(e) => setMission(i, { ...m, item_id: e.target.value ? Number(e.target.value) : null })} className={`${small} max-w-48`}>
                  <option value="">（アイテム）</option>
                  {items.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
              <NumberInput min={1} value={m.target} onChange={(e) => setMission(i, { ...m, target: Math.max(1, Number(e.target.value) || 1) })} className={`${small} w-24`} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">前提</span>
              <select
                value={m.prereq ?? ""}
                onChange={(e) => setMission(i, { ...m, prereq: e.target.value === "" ? null : Number(e.target.value) })}
                className={`${small} max-w-72`}
              >
                <option value="">（なし: 最初から挑戦できる）</option>
                {d.missions.slice(0, i).map((x, j) => (
                  <option key={x.ref} value={x.ref}>
                    {j + 1}. {x.title || "（名前なし）"}
                  </option>
                ))}
              </select>
              {m.prereq != null && <span className="text-xs opacity-60">の報酬を受け取るまで暗く表示（進み具合はその前から数える）</span>}
            </div>
            <div className="space-y-1">
              {m.rewards.map((r, k) => (
                <div key={k} className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{k === 0 ? "報酬" : "　　"}</span>
                  <RewardFields value={r} onChange={(v) => setMission(i, { ...m, rewards: m.rewards.map((x, j) => (j === k ? v : x)) })} lists={lists} />
                  {m.rewards.length > 1 && (
                    <button onClick={() => setMission(i, { ...m, rewards: m.rewards.filter((_, j) => j !== k) })} className="px-1 text-red-600">
                      ✕
                    </button>
                  )}
                </div>
              ))}
              <button onClick={() => setMission(i, { ...m, rewards: [...m.rewards, emptyReward()] })} className="rounded border border-black/20 px-2 py-0.5 text-xs dark:border-white/20">
                ＋ 報酬を足す
              </button>
            </div>
          </div>
        ))}
        <button
          onClick={() =>
            set("missions", [
              ...d.missions,
              {
                ref: Math.min(0, ...d.missions.map((x) => x.ref)) - 1,
                prereq: d.missions.length ? d.missions[d.missions.length - 1].ref : null,
                kind: "period",
                title: "",
                metric: "clear",
                area_scope: "event",
                area_id: null,
                item_id: null,
                target: 1,
                rewards: [emptyReward()],
              },
            ])
          }
          className="rounded border border-black/20 px-3 py-1 dark:border-white/20"
        >
          ＋ ミッションを足す
        </button>
        <p className="text-xs opacity-60">
          進み具合はイベントの期間中だけ数えます。デイリーは毎朝 6 時（日本時間）にリセット。報酬は期間中（デイリーはその日のうち）に受け取れます。
          ミッションを消すと、その進み具合も消えます。前提ミッションを決めると、前提の報酬を受け取るまで暗く表示されます（その先のミッションは件数だけ出ます）。
          新しく足したミッションは、ひとつ上のミッションが前提になります（「なし」にもできます）。
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold">レイド（みんなで HP を削る巨大ボス）</h3>
        {d.raids.map((r, i) => (
          <div key={i} className="space-y-2 rounded border-2 border-purple-300 p-2 dark:border-purple-800">
            <div className="flex flex-wrap items-center gap-2">
              <input value={r.name} onChange={(e) => setRaid(i, { ...r, name: e.target.value })} placeholder="ボスの名前（表示用）" className={`${small} min-w-40 flex-1`} />
              <span className="font-semibold">エリア</span>
              <select value={r.area_id ?? ""} onChange={(e) => setRaid(i, { ...r, area_id: e.target.value ? Number(e.target.value) : null })} className={`${small} max-w-56`}>
                <option value="">（ダメージチャレンジのエリア）</option>
                {challengeAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}（{a.challenge_turns} ターン）
                  </option>
                ))}
              </select>
              <span className="ml-auto flex gap-1">
                <button onClick={() => set("raids", move(d.raids, i, -1))} className="px-1">↑</button>
                <button onClick={() => set("raids", move(d.raids, i, 1))} className="px-1">↓</button>
                <button
                  onClick={() => (!r.id || confirm(`レイド「${r.name}」を消しますか？（みんなのダメージの記録も消えます）`)) && set("raids", d.raids.filter((_, j) => j !== i))}
                  className="px-1 text-red-600"
                >
                  ✕
                </button>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">HP</span>
              <NumberInput min={1} value={r.hp} onChange={(e) => setRaid(i, { ...r, hp: Math.max(1, Number(e.target.value) || 1) })} className={`${small} w-36`} />
              <span className="font-semibold">開始（日本時間）</span>
              <input type="datetime-local" value={r.starts} onChange={(e) => setRaid(i, { ...r, starts: e.target.value })} className={small} />
              {r.starts && (
                <button onClick={() => setRaid(i, { ...r, starts: "" })} className="text-xs underline">
                  イベントと同時にする
                </button>
              )}
              {!r.starts && <span className="text-xs opacity-60">空ならイベントの開始と同時</span>}
              {r.id != null && (
                <span className="ml-auto text-xs">
                  いまの合計ダメージ {(r.damage_total ?? 0).toLocaleString()}
                  <button
                    onClick={async () => {
                      if (!confirm(`レイド「${r.name}」の記録（みんなのダメージ・ほうびの受け取り）を消して、HP を満タンに戻しますか？`)) return;
                      const { error } = await createClient().rpc("reset_event_raid", { p_raid_id: r.id! });
                      if (error) return setMessage({ text: error.message, error: true });
                      setRaid(i, { ...r, damage_total: 0 });
                      setMessage({ text: `レイド「${r.name}」の記録を消しました` });
                    }}
                    className="ml-2 rounded border border-red-400 px-2 py-0.5 text-red-600"
                  >
                    記録を消す
                  </button>
                </span>
              )}
            </div>
            <div className="space-y-1 pl-2">
              {r.rewards.map((w, k) => (
                <div key={k} className="flex flex-wrap items-center gap-2">
                  <select
                    value={w.kind}
                    onChange={(e) => setRaid(i, { ...r, rewards: r.rewards.map((x, j) => (j === k ? { ...w, kind: e.target.value as RaidRewardDraft["kind"] } : x)) })}
                    className={small}
                  >
                    <option value="shared">みんなで HP を削ったら（%）</option>
                    <option value="personal">自分の合計ダメージ</option>
                  </select>
                  <NumberInput
                    min={1}
                    max={w.kind === "shared" ? 100 : undefined}
                    value={w.threshold}
                    onChange={(e) => setRaid(i, { ...r, rewards: r.rewards.map((x, j) => (j === k ? { ...w, threshold: Math.max(1, Number(e.target.value) || 1) } : x)) })}
                    className={`${small} w-28`}
                  />
                  <span>{w.kind === "shared" ? "%" : "以上"} →</span>
                  <RewardFields value={w} onChange={(v) => setRaid(i, { ...r, rewards: r.rewards.map((x, j) => (j === k ? { ...w, ...v } : x)) })} lists={lists} />
                  <button onClick={() => setRaid(i, { ...r, rewards: r.rewards.filter((_, j) => j !== k) })} className="ml-auto px-1 text-red-600">
                    ✕
                  </button>
                </div>
              ))}
              <button
                onClick={() => setRaid(i, { ...r, rewards: [...r.rewards, { kind: "shared", threshold: 50, ...emptyReward() }] })}
                className="rounded border border-black/20 px-2 py-0.5 text-xs dark:border-white/20"
              >
                ＋ ほうびを足す
              </button>
            </div>
          </div>
        ))}
        <button
          onClick={() => set("raids", [...d.raids, { area_id: null, name: "", hp: 1000000, starts: "", rewards: [] }])}
          className="rounded border border-black/20 px-3 py-1 dark:border-white/20"
        >
          ＋ レイドを足す
        </button>
        <p className="text-xs opacity-60">
          エリアはエリアエディタで「イベント探索」のダメージチャレンジ（ターン数あり）として作ってください（保存するとこのイベントの限定エリアになります）。
          みんなが 1 回の挑戦で与えたダメージを合計して HP を削り、0 になったら討伐完了（それ以降は挑戦できません）。
          みんなのほうびは、一度でも挑戦した人全員が受け取れます。ほうびはイベントの期間中に受け取ります。
        </p>
      </section>

      <div className="flex gap-3">
        <button onClick={save} disabled={busy} className="rounded bg-emerald-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
          イベントを保存
        </button>
        <button onClick={onDone} disabled={busy} className="rounded border border-black/20 px-4 py-2 dark:border-white/20">
          閉じる
        </button>
        {d.id && (
          <button onClick={remove} disabled={busy} className="ml-auto rounded border border-red-500 px-4 py-2 text-red-600">
            イベントを消す
          </button>
        )}
      </div>
    </div>
  );
}

export function EventEditor({
  events,
  exchanges,
  missions,
  raids,
  areas,
  items,
  equipments,
  species,
  wiki,
}: {
  events: EventRow[];
  exchanges: (ExchangeDraft & { event_id: number })[];
  missions: (MissionDraft & { event_id: number })[];
  raids: (Omit<RaidDraft, "starts"> & { event_id: number; starts_at: string | null })[];
  areas: AreaOption[];
  items: (Option & { event_id: number | null })[];
  equipments: Option[];
  species: Option[];
  wiki: Option[];
}) {
  const [open, setOpen] = useState<number | "new" | null>(null);
  const draftOf = (e: EventRow | null): Draft =>
    e
      ? {
          id: e.id,
          name: e.name,
          summary: e.summary,
          description: e.description,
          banner_path: e.banner_path,
          wiki_page_id: e.wiki_page_id,
          announce: e.announce_at ? toJstInput(e.announce_at) : "",
          starts: toJstInput(e.starts_at),
          ends: toJstInput(e.ends_at),
          sort_order: e.sort_order,
          area_ids: areas.filter((a) => a.event_id === e.id).map((a) => a.id),
          item_ids: items.filter((a) => a.event_id === e.id).map((a) => a.id),
          exchanges: exchanges.filter((x) => x.event_id === e.id),
          missions: missions.filter((x) => x.event_id === e.id),
          raids: raids
            .filter((x) => x.event_id === e.id)
            .map((x) => ({ id: x.id, area_id: x.area_id, name: x.name, hp: x.hp, damage_total: x.damage_total, rewards: x.rewards, starts: x.starts_at ? toJstInput(x.starts_at) : "" })),
        }
      : {
          name: "",
          summary: "",
          description: "",
          banner_path: null,
          wiki_page_id: null,
          announce: "",
          starts: "2027-01-01T00:00",
          ends: "2027-01-08T00:00",
          sort_order: 0,
          area_ids: [],
          item_ids: [],
          exchanges: [],
          missions: [],
          raids: [],
        };
  const status = (e: EventRow) => {
    const now = Date.now();
    if (isEventOpen(e, now)) return <span className="rounded bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white">開催中</span>;
    if (e.announce_at && Date.parse(e.announce_at) <= now && now < Date.parse(e.starts_at))
      return <span className="rounded bg-sky-600 px-1.5 py-0.5 text-xs font-bold text-white">予告中</span>;
    if (Date.parse(e.starts_at) > now) return <span className="rounded bg-sky-400 px-1.5 py-0.5 text-xs font-bold text-white">開催前</span>;
    return <span className="rounded bg-neutral-500 px-1.5 py-0.5 text-xs font-bold text-white">終了</span>;
  };
  const rest = { areas, items, equipments, species, wiki, onDone: () => setOpen(null) };
  return (
    <div className="space-y-3 p-4">
      {open === "new" ? (
        <EventForm key="new" initial={draftOf(null)} {...rest} />
      ) : (
        <button onClick={() => setOpen("new")} className="rounded bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white">
          ＋ 新しいイベント
        </button>
      )}
      {events.length === 0 && <p className="text-sm opacity-60">まだイベントがありません。</p>}
      {events.map((e) =>
        open === e.id ? (
          <EventForm key={e.id} initial={draftOf(e)} {...rest} />
        ) : (
          <button
            key={e.id}
            onClick={() => setOpen(e.id)}
            className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-white p-3 text-left text-sm hover:ring-2 hover:ring-emerald-500 dark:bg-neutral-950"
          >
            {status(e)}
            <span className="font-semibold">{e.name}</span>
            <span className="opacity-70">{formatPeriod(e)}（日本時間）</span>
            <span className="ml-auto text-xs opacity-60">
              エリア {areas.filter((a) => a.event_id === e.id).length} / アイテム {items.filter((a) => a.event_id === e.id).length} / 交換{" "}
              {exchanges.filter((x) => x.event_id === e.id).length} / ミッション {missions.filter((x) => x.event_id === e.id).length} / レイド{" "}
              {raids.filter((x) => x.event_id === e.id).length}
            </span>
          </button>
        ),
      )}
    </div>
  );
}
