"use client";

import { useState } from "react";
import { loadUnitSkills } from "@/lib/game/passives";
import { Loaded, useLoad } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/**
 * ダイスの表（個体ごと）: ダイスの特技の出目ごとに、出す特技をパーティのモンスターが持つ特技から選ぶ。
 * 選ばない出目は、特技エディタで決めた特技。戦闘で同じパーティのだれも持っていない特技は、選んであっても使わない
 */
export function DiceTables({ monsterId, diceSkills }: { monsterId: string; diceSkills: { id: number; name: string }[] }) {
  const state = useLoad(
    async (supabase, user) => {
      const ids = diceSkills.map((d) => d.id);
      const [faces, table, party] = await Promise.all([
        supabase.from("Skill_Gamble").select("skill_id, face, result_skill_id, power_rate, chance_rate, locked").eq("kind", "face").in("skill_id", ids).order("face"),
        supabase.from("Monster_Dice_Tables").select("skill_id, face, result_skill_id").eq("monster_id", monsterId),
        supabase.from("Player_Monsters").select("id, species_id, nickname, species:Monster_Species(name)").eq("owner_id", user.id).not("party_slot", "is", null),
      ]);
      // パーティ（スタンバイ含む）とこのモンスターのアクティブ特技
      const members = [...(party.data ?? [])];
      if (!members.some((m) => m.id === monsterId)) {
        const { data: me } = await supabase.from("Player_Monsters").select("id, species_id, nickname, species:Monster_Species(name)").eq("id", monsterId).maybeSingle();
        if (me) members.push(me);
      }
      const unitSkills = await loadUnitSkills(supabase, members.map((m) => ({ key: m.id, monsterId: m.id, speciesId: m.species_id })));
      const who = new Map<number, string[]>();
      for (const m of members) {
        for (const sid of unitSkills.get(m.id)?.active ?? []) who.set(sid, [...(who.get(sid) ?? []), m.nickname || m.species?.name || "？"]);
      }
      const defaultIds = (faces.data ?? []).flatMap((f) => (f.result_skill_id ? [f.result_skill_id] : []));
      const skillIds = [...new Set([...who.keys(), ...defaultIds, ...(table.data ?? []).map((t) => t.result_skill_id)])];
      const { data: skills } = skillIds.length
        ? await supabase.from("Skills").select("id, name, category, gamble_kind").in("id", skillIds)
        : { data: [] as { id: number; name: string | null; category: string; gamble_kind: string | null }[] };
      const names = new Map((skills ?? []).map((s) => [s.id, s.name ?? "特技"]));
      // 選べる特技: パーティのだれかが持つアクティブ特技（パッシブ・ダイス・スロットは除く）
      const choices = (skills ?? [])
        .filter((s) => who.has(s.id) && s.category !== "passive" && !s.gamble_kind)
        .map((s) => ({ id: s.id, name: s.name ?? "特技", by: who.get(s.id)! }))
        .sort((a, b) => a.name.localeCompare(b.name, "ja"));
      return {
        dice: diceSkills.map((d) => ({
          ...d,
          faces: (faces.data ?? []).filter((f) => f.skill_id === d.id).map((f) => ({
              face: f.face ?? 1,
              fallback: f.result_skill_id,
              locked: f.locked && f.result_skill_id !== null,
              power: Number(f.power_rate),
              chance: Number(f.chance_rate),
            })),
          picked: Object.fromEntries((table.data ?? []).filter((t) => t.skill_id === d.id).map((t) => [t.face, t.result_skill_id])) as Record<number, number>,
        })),
        choices,
        names,
      };
    },
    [monsterId, diceSkills.map((d) => d.id).join(",")],
  );
  return (
    <section>
      <h2 className="mb-2 font-bold">🎲 ダイスの表</h2>
      <Loaded state={state}>
        {({ dice, choices, names }) => (
          <div className="space-y-3">
            {dice.map((d) => (
              <DiceTable key={d.id} monsterId={monsterId} dice={d} choices={choices} names={names} />
            ))}
            <p className="text-xs opacity-60">
              パーティ（スタンバイ含む）のモンスターが持つ特技から選べます。🔒 の出目は決まっていて変えられません。威力・付与率は、その出目で出た特技にかかります。戦闘で同じパーティのだれも持っていない特技は使われず、特技のもとの設定になります。出た特技の MP はかかりません。
            </p>
          </div>
        )}
      </Loaded>
    </section>
  );
}

function DiceTable({
  monsterId,
  dice,
  choices,
  names,
}: {
  monsterId: string;
  dice: {
    id: number;
    name: string;
    faces: { face: number; fallback: number | null; locked: boolean; power: number; chance: number }[];
    picked: Record<number, number>;
  };
  choices: { id: number; name: string; by: string[] }[];
  names: Map<number, string>;
}) {
  const [picked, setPicked] = useState(dice.picked);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const save = async (next: Record<number, number>) => {
    const prev = picked;
    setPicked(next);
    setStatus(null);
    const { error } = await createClient().rpc("set_dice_table", {
      p_monster_id: monsterId,
      p_skill_id: dice.id,
      p_faces: Object.entries(next)
        .filter(([face]) => !dice.faces.find((f) => f.face === Number(face))?.locked)
        .map(([face, skill_id]) => ({ face: Number(face), skill_id })),
    });
    if (error) {
      setPicked(prev);
      setStatus({ text: error.message, error: true });
    } else setStatus({ text: "保存しました" });
  };
  return (
    <div className="rounded-lg border border-amber-500/40 p-3 text-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="font-semibold">{dice.name}</span>
        {status && <span className={`text-xs ${status.error ? "text-red-600" : "text-emerald-600"}`}>{status.text}</span>}
      </div>
      {dice.faces.length === 0 && <p className="text-xs opacity-60">出目が設定されていません</p>}
      <ul className="space-y-1">
        {dice.faces.map((f) => {
          const v = picked[f.face];
          const fallback = f.fallback ? (names.get(f.fallback) ?? "特技") : "何も起きない";
          const rate = [f.power !== 100 ? `威力 ${f.power}%` : "", f.chance !== 100 ? `付与率 ${f.chance}%` : ""].filter(Boolean).join("・");
          return (
            <li key={f.face} className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-amber-500 font-bold">{f.face}</span>
              {f.locked ? (
                <span className="min-w-0 flex-1 rounded border border-black/10 bg-black/5 px-2 py-1 dark:border-white/10 dark:bg-white/5">
                  🔒 {fallback} <span className="text-xs opacity-60">（固定）</span>
                </span>
              ) : (
              <select
                value={v ?? ""}
                onChange={(e) => {
                  const next = { ...picked };
                  if (e.target.value === "") delete next[f.face];
                  else next[f.face] = Number(e.target.value);
                  void save(next);
                }}
                className="min-w-0 flex-1 rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
              >
                <option value="">もとの設定（{fallback}）</option>
                {v != null && !choices.some((c) => c.id === v) && <option value={v}>{names.get(v) ?? "特技"}（パーティのだれも持っていない）</option>}
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}（{c.by.join("・")}）
                  </option>
                ))}
              </select>
              )}
              {rate && <span className="shrink-0 text-xs text-amber-700 dark:text-amber-400">{rate}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
