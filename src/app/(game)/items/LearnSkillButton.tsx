"use client";

import { useEffect, useState } from "react";
import { publicImageUrl } from "@/lib/game/storage";
import { createClient } from "@/lib/supabase/client";
import { notifyChanged, useSession } from "@/lib/session";

type Skill = { id: number; name: string; slotCost: number; passive: boolean };
type Mon = {
  id: string;
  name: string;
  level: number;
  imagePath: string | null;
  where: string;
  inDaycare: boolean;
  slots: number;
  /** 覚えている特技（枠の番号順） */
  skills: { slot: number; skill: Skill }[];
};

const cls = {
  btn: "rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50",
  sub: "rounded-md border border-black/20 px-3 py-1.5 text-sm dark:border-white/20",
  select: "w-full rounded border border-black/20 bg-white px-2 py-1 text-sm dark:border-white/20 dark:bg-neutral-900",
};

/** 特技を覚えるアイテム: モンスターを選んで覚えさせる（枠が足りなければ、忘れさせる特技を選ぶ） */
export function LearnSkillButton({ itemId, skillId }: { itemId: number; skillId: number | null }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="shrink-0 text-right">
      <button
        disabled={!skillId}
        onClick={() => {
          setMessage(null);
          setOpen(true);
        }}
        className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm text-emerald-700 disabled:opacity-50 dark:text-emerald-400"
      >
        覚えさせる
      </button>
      {message && <p className="mt-1 max-w-48 text-xs opacity-80">{message}</p>}
      {open && skillId && (
        <LearnDialog
          itemId={itemId}
          skillId={skillId}
          onClose={(msg) => {
            setOpen(false);
            if (msg) setMessage(msg);
          }}
        />
      )}
    </div>
  );
}

function useLearnData(skillId: number) {
  const { user } = useSession();
  const [state, setState] = useState<{ skill: Skill; monsters: Mon[] } | { error: string } | null>(null);
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const [mons, own, species, sizes, skills] = await Promise.all([
        supabase.from("Player_Monsters").select("id, nickname, level, species_id, party_slot, in_storage, in_daycare").eq("owner_id", user.id).order("obtained_at"),
        supabase.from("Monster_Skills").select("monster_id, slot, skill_id").order("slot"),
        supabase.from("Monster_Species").select("id, name, size, image_path"),
        supabase.from("Size_Rules").select("size, skill_slots"),
        supabase.from("Skills").select("id, name, slot_cost, category"),
      ]);
      for (const r of [mons, own, species, sizes, skills]) if (r.error) throw new Error(r.error.message);
      const speciesIds = [...new Set((mons.data ?? []).map((m) => m.species_id))];
      const sp = await supabase.from("Species_Skills").select("species_id, slot, skill_id").in("species_id", speciesIds).order("slot");
      if (sp.error) throw new Error(sp.error.message);
      const skillOf = new Map((skills.data ?? []).map((k) => [k.id, { id: k.id, name: k.name ?? `#${k.id}`, slotCost: k.slot_cost, passive: k.category === "passive" }]));
      const speciesOf = new Map((species.data ?? []).map((s) => [s.id, s]));
      const slotsOf = new Map((sizes.data ?? []).map((r) => [r.size, r.skill_slots]));
      const monsters: Mon[] = (mons.data ?? []).map((m) => {
        const s = speciesOf.get(m.species_id);
        const mine = (own.data ?? []).filter((r) => r.monster_id === m.id);
        const rows = mine.length ? mine : (sp.data ?? []).filter((r) => r.species_id === m.species_id);
        return {
          id: m.id,
          name: m.nickname ?? s?.name ?? "？",
          level: m.level,
          imagePath: s?.image_path ?? null,
          where: m.in_daycare ? "預り所" : m.party_slot !== null ? "パーティ" : m.in_storage ? "保管庫" : "控え",
          inDaycare: m.in_daycare,
          slots: (s?.size != null ? slotsOf.get(s.size) : undefined) ?? 5,
          skills: rows.flatMap((r) => (skillOf.has(r.skill_id) ? [{ slot: r.slot, skill: skillOf.get(r.skill_id)! }] : [])),
        };
      });
      const order = ["パーティ", "控え", "保管庫", "預り所"];
      monsters.sort((a, b) => order.indexOf(a.where) - order.indexOf(b.where));
      const skill = skillOf.get(skillId);
      if (!skill) throw new Error("特技が見つかりません");
      setState({ skill, monsters });
    })().catch((e) => setState({ error: e instanceof Error ? e.message : String(e) }));
  }, [user.id, skillId]);
  return state;
}

function LearnDialog({ itemId, skillId, onClose }: { itemId: number; skillId: number; onClose: (message?: string) => void }) {
  const state = useLearnData(skillId);
  const [monsterId, setMonsterId] = useState<string>("");
  const [forget, setForget] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ skill: string; forgot: string[] } | null>(null);

  const ready = state && "skill" in state ? state : null;
  const mon = ready?.monsters.find((m) => m.id === monsterId) ?? null;
  const known = !!mon?.skills.some((s) => s.skill.id === skillId);
  const used = mon ? mon.skills.filter((s) => !forget.includes(s.slot)).reduce((n, s) => n + s.skill.slotCost, 0) : 0;
  const cost = ready?.skill.slotCost ?? 1;
  const full = mon ? mon.skills.reduce((n, s) => n + s.skill.slotCost, 0) + cost > mon.slots : false;
  const fits = !!mon && used + cost <= mon.slots;
  const canLearn = !!mon && !mon.inDaycare && !known && cost <= mon.slots && fits;

  const learn = async () => {
    if (!mon || !ready) return;
    setBusy(true);
    setError(null);
    const { data, error } = await createClient().rpc("learn_skill_from_item", { p_item_id: itemId, p_monster_id: mon.id, p_forget_slots: forget });
    setBusy(false);
    if (error) return setError(error.message);
    const r = data as { skill_name: string; forgot_names: string[] };
    setDone({ skill: r.skill_name, forgot: r.forgot_names ?? [] });
  };
  /** 結果を閉じるときに一覧を読み直す（使い切るとこの行が消えるので、結果は先にこの画面で見せる） */
  const finish = () => {
    if (!done || !mon) return onClose();
    onClose(`${mon.name} は ${done.skill} を覚えた！${done.forgot.length ? `（${done.forgot.join("、")} を忘れた）` : ""}`);
    notifyChanged();
  };

  if (done && mon)
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={finish} role="dialog" aria-modal="true" aria-label="特技を覚えた">
        <div className="w-full max-w-xs space-y-3 rounded-2xl bg-white p-5 text-center shadow-xl dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
          {publicImageUrl(mon.imagePath) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={publicImageUrl(mon.imagePath)!} alt="" className="mx-auto h-24 w-24 rounded object-contain" />
          ) : (
            <span className="mx-auto flex h-24 w-24 items-center justify-center rounded bg-amber-100 text-4xl font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-100">
              {mon.name.slice(0, 1)}
            </span>
          )}
          <p className="font-bold">
            {mon.name} は <span className="text-emerald-700 dark:text-emerald-400">{done.skill}</span> を覚えた！
          </p>
          {done.forgot.length > 0 && <p className="text-xs opacity-70">{done.forgot.join("、")} を忘れた</p>}
          <button onClick={finish} className={`${cls.btn} w-full`} autoFocus>
            OK
          </button>
        </div>
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 text-left" onClick={() => onClose()} role="dialog" aria-modal="true" aria-label="特技を覚えさせる">
      <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
        {!state && <p className="text-sm opacity-70">読み込み中…</p>}
        {state && "error" in state && <p className="text-sm text-red-600">{state.error}</p>}
        {ready && (
          <>
            <h2 className="font-bold">
              「{ready.skill.name}」を覚えさせる
              <span className="ml-1 text-xs font-normal opacity-70">
                {ready.skill.passive ? "パッシブ・" : ""}枠 {cost}
              </span>
            </h2>
            <label className="block space-y-1">
              <span className="text-xs opacity-70">モンスター</span>
              <select
                value={monsterId}
                onChange={(e) => {
                  setMonsterId(e.target.value);
                  setForget([]);
                  setError(null);
                }}
                className={cls.select}
              >
                <option value="">（選ぶ）</option>
                {ready.monsters.map((m) => (
                  <option key={m.id} value={m.id} disabled={m.inDaycare}>
                    {m.where}: {m.name}（Lv {m.level}）{m.skills.some((s) => s.skill.id === skillId) ? " ※覚えている" : ""}
                  </option>
                ))}
              </select>
            </label>

            {mon && (
              <div className="space-y-2 rounded-lg border border-black/10 p-3 text-sm dark:border-white/15">
                <div className="flex items-center gap-2">
                  {publicImageUrl(mon.imagePath) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={publicImageUrl(mon.imagePath)!} alt="" className="h-12 w-12 shrink-0 rounded object-contain" />
                  ) : null}
                  <div>
                    <p className="font-bold">{mon.name}</p>
                    <p className="text-xs opacity-70">
                      特技の枠 {used + (known ? 0 : cost)} / {mon.slots}
                      {!known && <>（覚えたあと）</>}
                    </p>
                  </div>
                </div>
                {known ? (
                  <p className="text-xs text-red-600">この特技はもう覚えています</p>
                ) : cost > mon.slots ? (
                  <p className="text-xs text-red-600">特技の枠が足りないので覚えられません</p>
                ) : full ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    特技の枠が足りません。忘れさせる特技を選んでください{!fits && `（あと ${used + cost - mon.slots} 枠）`}
                  </p>
                ) : (
                  <p className="text-xs opacity-70">空いている枠に覚えます</p>
                )}
                <ul className="space-y-1">
                  {mon.skills.map((s) => (
                    <li key={s.slot}>
                      <label className={`flex items-center gap-2 ${full && !known ? "cursor-pointer" : ""}`}>
                        {full && !known && (
                          <input
                            type="checkbox"
                            checked={forget.includes(s.slot)}
                            onChange={(e) => setForget((f) => (e.target.checked ? [...f, s.slot] : f.filter((x) => x !== s.slot)))}
                          />
                        )}
                        <span className={forget.includes(s.slot) ? "line-through opacity-50" : ""}>
                          {s.skill.name}
                          {s.skill.passive && <span className="text-xs opacity-60">（パッシブ）</span>}
                          {s.skill.slotCost !== 1 && <span className="text-xs opacity-60">［枠 {s.skill.slotCost}］</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                  {mon.skills.length === 0 && <li className="text-xs opacity-60">特技を覚えていません</li>}
                </ul>
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button disabled={!canLearn || busy} onClick={learn} className={`${cls.btn} flex-1`}>
                {forget.length ? "忘れさせて覚える" : "覚えさせる"}
              </button>
              <button onClick={() => onClose()} className={cls.sub}>
                やめる
              </button>
            </div>
          </>
        )}
        {state && "error" in state && (
          <button onClick={() => onClose()} className={cls.sub}>
            閉じる
          </button>
        )}
      </div>
    </div>
  );
}
