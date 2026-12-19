"use client";

import { useEffect, useState } from "react";
import { formatMinutes } from "@/lib/game/items";
import { ItemThumb, remaining, btn, subBtn, type HouseData, type PanelProps } from "./MyHouse";

const selectCls = "w-full rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900";

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** 進み具合のバー */
function Progress({ start, end, now }: { start: string; end: string; now: number }) {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const done = e <= now;
  const rate = done ? 1 : Math.min(1, Math.max(0, (now - s) / Math.max(1, e - s)));
  return (
    <div className="h-2 overflow-hidden rounded bg-black/10 dark:bg-white/10">
      <div className={`h-full ${done ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${rate * 100}%` }} />
    </div>
  );
}

/** 預り所: 同じ種族のモンスターを 2 体預けるとタマゴがもらえる／タマゴを置いておくとふ化する */
export function Daycare(props: PanelProps) {
  return (
    <div className="space-y-6">
      <DaycareSection {...props} />
      <HatcherySection {...props} />
    </div>
  );
}

const monsterLabel = (data: HouseData, m: HouseData["monsters"][number]) => `${m.nickname ?? data.species[m.speciesId]?.name ?? "？"}（Lv ${m.level}）`;

function DaycareSection({ data, busy, run, supabase }: PanelProps) {
  const now = useNow();
  const [choice, setChoice] = useState<Record<number, { species?: number; a?: string; b?: string }>>({});
  const speciesName = (id: number | null) => (id !== null ? (data.species[id]?.name ?? "？") : "？");
  const byId = new Map(data.monsters.map((m) => [m.id, m]));
  // 控えにいて、まだ預けていないモンスター（種族ごと）
  const free = new Map<number, HouseData["monsters"]>();
  for (const m of data.monsters) {
    if (!m.inBox || m.inDaycare) continue;
    free.set(m.speciesId, [...(free.get(m.speciesId) ?? []), m]);
  }
  const pairable = [...free.entries()].filter(([, list]) => list.length >= 2).sort((x, y) => x[0] - y[0]);
  const slotOf = new Map(data.daycare.map((d) => [d.slot, d]));
  const isFree = (id: string) => {
    const m = byId.get(id);
    return !!m && m.inBox && !m.inDaycare;
  };
  // 前と同じモンスターをまとめて預ける（空いていて、前に預けた 2 体がどちらも控えにいる枠。同じモンスターは 1 つの枠だけ）
  const redepositable = (() => {
    const used = new Set<string>();
    const list: { slot: number; a: string; b: string; speciesId: number }[] = [];
    for (let slot = 1; slot <= data.daycareSlots; slot++) {
      const last = data.daycareLast[slot];
      if (slotOf.has(slot) || !last) continue;
      const [a, b] = last;
      if (!isFree(a) || !isFree(b) || used.has(a) || used.has(b)) continue;
      used.add(a);
      used.add(b);
      list.push({ slot, a, b, speciesId: byId.get(a)!.speciesId });
    }
    return list;
  })();
  const redepositAll = async () => {
    for (const r of redepositable) {
      await run(
        () => supabase.rpc("daycare_deposit", { p_slot: r.slot, p_monster_a: r.a, p_monster_b: r.b }),
        () => `空いている枠に前と同じモンスターを預けました（${redepositable.length} 枠）`,
      );
    }
  };

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">モンスターを預かる</h2>
        <p className="text-xs opacity-70">
          同じ種族のモンスターを 2 体預けると、{formatMinutes(data.daycareMinutes)}後にその種族のタマゴがもらえます。預けている間は編成・合成・お別れができません（控えには暗く表示されます）。預けられるのは控えにいるモンスターだけです。
        </p>
      </div>
      {redepositable.length > 1 && (
        <div className="flex justify-end">
          <button disabled={busy} onClick={redepositAll} className={subBtn}>
            前と同じモンスターをまとめて預ける（{redepositable.length}）
          </button>
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: data.daycareSlots }, (_, i) => i + 1).map((slot) => {
          const d = slotOf.get(slot);
          if (d) {
            const done = new Date(d.readyAt).getTime() <= now;
            const sp = d.speciesId !== null ? data.species[d.speciesId] : undefined;
            return (
              <li key={slot} className={`space-y-2 rounded-xl border p-3 ${done ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40" : "border-black/10 dark:border-white/15"}`}>
                <p className="text-xs opacity-60">枠 {slot}</p>
                <div className="flex items-center gap-2">
                  <ItemThumb path={sp?.imagePath ?? null} name={speciesName(d.speciesId)} />
                  <div className="min-w-0 flex-1 text-sm">
                    {d.monsters.map((id) => {
                      const m = byId.get(id);
                      return (
                        <p key={id} className="truncate">
                          {m ? monsterLabel(data, m) : "？"}
                        </p>
                      );
                    })}
                  </div>
                </div>
                <Progress start={d.startedAt} end={d.readyAt} now={now} />
                {done ? (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(
                        () => supabase.rpc("daycare_collect", { p_slot: slot }),
                        () => `モンスターを引き取りました。${speciesName(d.speciesId)}のタマゴをもらいました！（ふ化は下の「タマゴのふ化」で）`,
                      )
                    }
                    className={`${btn} w-full`}
                  >
                    引き取る
                  </button>
                ) : (
                  <>
                    <p className="text-center text-sm">タマゴまで あと {remaining(new Date(d.readyAt).getTime() - now)}</p>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (!confirm("いま引き取ると、タマゴはもらえません。引き取りますか？")) return;
                        run(
                          () => supabase.rpc("daycare_collect", { p_slot: slot, p_cancel: true }),
                          () => "モンスターを引き取りました（タマゴはもらえませんでした）",
                        );
                      }}
                      className={`${subBtn} w-full`}
                    >
                      途中で引き取る（タマゴなし）
                    </button>
                  </>
                )}
              </li>
            );
          }
          // 選び直していなければ、前に預けた 2 体（どちらも控えにいれば）を最初から選んでおく
          const last = data.daycareLast[slot];
          const lastOk = !!last && isFree(last[0]) && isFree(last[1]);
          const c = choice[slot] ?? (lastOk ? { species: byId.get(last[0])!.speciesId, a: last[0], b: last[1] } : {});
          const speciesId = c.species !== undefined && free.get(c.species) && free.get(c.species)!.length >= 2 ? c.species : pairable[0]?.[0];
          const list = speciesId !== undefined ? (free.get(speciesId) ?? []) : [];
          const a = list.find((m) => m.id === c.a) ?? list[0];
          const b = list.find((m) => m.id === c.b && m.id !== a?.id) ?? list.find((m) => m.id !== a?.id);
          const lastNames = last?.map((id) => {
            const m = byId.get(id);
            return m ? monsterLabel(data, m) : "（お別れしたモンスター）";
          });
          // いま表示している選択（前回の 2 体を含む）をもとに変える
          const set = (patch: { species?: number; a?: string; b?: string }) =>
            setChoice((all) => ({ ...all, [slot]: { species: speciesId, a: a?.id, b: b?.id, ...patch } }));
          return (
            <li key={slot} className="space-y-2 rounded-xl border border-dashed border-black/20 p-3 dark:border-white/20">
              <p className="text-xs opacity-60">枠 {slot}（空き）</p>
              {lastNames && (
                <p className="text-xs opacity-70">
                  前回: {lastNames.join("・")}
                  {!lastOk && "（控えにいないので選べません）"}
                </p>
              )}
              {pairable.length === 0 ? (
                <p className="text-sm opacity-60">控えに同じ種族のモンスターが 2 体いません</p>
              ) : (
                <>
                  <select value={speciesId} onChange={(e) => set({ a: undefined, b: undefined, species: Number(e.target.value) })} className={selectCls} aria-label={`枠 ${slot} に預ける種族`}>
                    {pairable.map(([id, l]) => (
                      <option key={id} value={id}>
                        {speciesName(id)}（控え {l.length} 体）
                      </option>
                    ))}
                  </select>
                  {(["a", "b"] as const).map((k) => {
                    const cur = k === "a" ? a : b;
                    const other = k === "a" ? b : a;
                    return (
                      <select
                        key={k}
                        value={cur?.id}
                        onChange={(e) => set(k === "a" ? { a: e.target.value, b: other?.id === e.target.value ? undefined : other?.id } : { b: e.target.value, a: a?.id })}
                        className={selectCls}
                        aria-label={`枠 ${slot} に預けるモンスター ${k === "a" ? 1 : 2}`}
                      >
                        {list
                          .filter((m) => m.id === cur?.id || m.id !== other?.id)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {monsterLabel(data, m)}
                            </option>
                          ))}
                      </select>
                    );
                  })}
                  <button
                    disabled={busy || !a || !b}
                    onClick={() =>
                      a &&
                      b &&
                      run(
                        () => supabase.rpc("daycare_deposit", { p_slot: slot, p_monster_a: a.id, p_monster_b: b.id }),
                        () => `${speciesName(speciesId ?? null)}を 2 体預けました`,
                      )
                    }
                    className={`${btn} w-full`}
                  >
                    預ける
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function HatcherySection({ data, busy, run, supabase }: PanelProps) {
  const now = useNow();
  const [choice, setChoice] = useState<Record<number, number>>({});
  const owned = data.eggs.filter((e) => (data.have[e.id] ?? 0) > 0);
  const slotOf = new Map(data.hatchery.map((h) => [h.slot, h]));
  const [hatched, setHatched] = useState<{ speciesId: number; level: number; inStorage: boolean } | null>(null);
  const born = (d: unknown) => {
    const r = d as { species_id: number; level: number; in_storage: boolean };
    setHatched({ speciesId: r.species_id, level: r.level, inStorage: r.in_storage });
    const where = r.in_storage ? "（控えがいっぱいなので保管庫に送りました）" : "";
    return `タマゴから ${data.species[r.species_id]?.name ?? "モンスター"}（Lv ${r.level}）が生まれました！${where}`;
  };
  const what = (e: { speciesId: number | null; rank: string | null }) =>
    e.speciesId !== null ? `${data.species[e.speciesId]?.name ?? "？"}が生まれる` : `ランク ${e.rank} のモンスターのどれかが生まれる`;

  return (
    <section className="space-y-3">
      {hatched && <HatchedPopup data={data} hatched={hatched} onClose={() => setHatched(null)} />}
      <div>
        <h2 className="text-lg font-bold">タマゴのふ化</h2>
        <p className="text-xs opacity-70">タマゴを置いておくと、時間がたつとふ化します。ふ化したら引き取ってください。</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: data.hatcherySlots }, (_, i) => i + 1).map((slot) => {
          const h = slotOf.get(slot);
          if (h) {
            const done = new Date(h.readyAt).getTime() <= now;
            return (
              <li key={slot} className={`space-y-2 rounded-xl border p-3 ${done ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40" : "border-black/10 dark:border-white/15"}`}>
                <p className="text-xs opacity-60">ふ化器 {slot}</p>
                <div className="flex items-center gap-2">
                  <ItemThumb path={h.eggId !== null ? (data.items[h.eggId]?.imagePath ?? null) : null} name={h.eggName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{h.eggName}</p>
                    <p className="text-xs opacity-70">
                      {what(h)}（Lv {h.level}）
                    </p>
                  </div>
                </div>
                <Progress start={h.startedAt} end={h.readyAt} now={now} />
                {done ? (
                  <button disabled={busy} onClick={() => run(() => supabase.rpc("hatch_collect", { p_slot: slot }), born)} className={`${btn} w-full`}>
                    ふ化したモンスターを引き取る
                  </button>
                ) : (
                  <p className="text-center text-sm">ふ化まで あと {remaining(new Date(h.readyAt).getTime() - now)}</p>
                )}
              </li>
            );
          }
          const eggId = choice[slot] !== undefined && owned.some((e) => e.id === choice[slot]) ? choice[slot] : owned[0]?.id;
          const egg = owned.find((e) => e.id === eggId);
          return (
            <li key={slot} className="space-y-2 rounded-xl border border-dashed border-black/20 p-3 dark:border-white/20">
              <p className="text-xs opacity-60">ふ化器 {slot}（空き）</p>
              {owned.length === 0 ? (
                <p className="text-sm opacity-60">タマゴを持っていません</p>
              ) : (
                <>
                  <select value={eggId} onChange={(e) => setChoice((c) => ({ ...c, [slot]: Number(e.target.value) }))} className={selectCls} aria-label={`ふ化器 ${slot} に置くタマゴ`}>
                    {owned.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}（所持 {data.have[e.id]}）
                      </option>
                    ))}
                  </select>
                  {egg && (
                    <p className="text-xs opacity-70">
                      {formatMinutes(egg.minutes)}で{what(egg)}（Lv {egg.level}）
                    </p>
                  )}
                  <button
                    disabled={busy || !egg}
                    onClick={() => egg && run(() => supabase.rpc("incubate_egg", { p_slot: slot, p_item_id: egg.id }), () => `${egg.name} をふ化器 ${slot} に置きました`)}
                    className={`${btn} w-full`}
                  >
                    置く
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** ふ化したモンスターを、アイコンつきで知らせる */
function HatchedPopup({
  data,
  hatched,
  onClose,
}: {
  data: HouseData;
  hatched: { speciesId: number; level: number; inStorage: boolean };
  onClose: () => void;
}) {
  const sp = data.species[hatched.speciesId];
  const name = sp?.name ?? "モンスター";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="ふ化しました">
      <div
        className="w-full max-w-xs space-y-3 rounded-2xl bg-white p-5 text-center shadow-xl dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-sm font-bold text-amber-600 dark:text-amber-400">タマゴがふ化しました！</p>
        <div className="flex justify-center">
          <ItemThumb path={sp?.imagePath ?? null} name={name} size={96} />
        </div>
        <p className="text-lg font-bold">
          {name}
          <span className="ml-1 text-sm font-normal opacity-70">Lv {hatched.level}</span>
        </p>
        <p className="text-xs opacity-70">{hatched.inStorage ? "控えがいっぱいなので保管庫に送りました" : "控えに加わりました"}</p>
        <button onClick={onClose} className={`${btn} w-full`} autoFocus>
          OK
        </button>
      </div>
    </div>
  );
}
