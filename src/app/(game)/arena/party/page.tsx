"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { MonsterImage } from "@/components/MonsterImage";
import { GameScreen } from "@/components/stage/GameScreen";
import { callGame } from "@/lib/game/api";
import { TACTICS } from "@/lib/game/battle";
import { equipmentName } from "@/lib/game/equipment";
import { describeFighterEffects } from "@/lib/game/fighter-effects";
import { STATS } from "@/lib/game/growth";
import { STAT_LABELS, skillStatText } from "@/lib/game/names";
import { describePassive, modifiedMpCost, type PassiveRow } from "@/lib/game/passives";
import type { ResistanceLevelCode } from "@/lib/game/resistance";
import { Loaded, useLoad } from "@/lib/session";

/** 耐性の段階ごとの色（モンスター詳細と同じ） */
const RESIST_COLORS: Record<ResistanceLevelCode, string> = {
  weak: "border-red-400 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  normal: "border-black/10 opacity-60 dark:border-white/15",
  resist: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  adapt: "border-sky-500 bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  immune: "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  absorb: "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  reflect: "border-fuchsia-500 bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-200",
};

/** 公開されているパーティ（ほかのプレイヤーのものも）の、モンスターの詳細。公開したときの状態で見せる */
function ArenaPartyContent() {
  const params = useSearchParams();
  const id = Number(params.get("id"));
  const state = useLoad(
    async (supabase) => {
      if (!Number.isInteger(id) || id <= 0) throw new Error("パーティが見つかりません");
      const detail = await callGame("arena_party_detail", { partyId: id });
      const skillIds = [...new Set(detail.members.flatMap((m) => [...m.skillIds, ...m.passiveSkillIds]))];
      const passiveIds = [...new Set(detail.members.flatMap((m) => m.passiveSkillIds))];
      const [skills, passives, elements, statusEffects, skillTypes, levels, allSkills] = await Promise.all([
        skillIds.length
          ? supabase.from("Skills").select("id, name, description, category, mp_cost, slot_cost, element_id, skill_type_id, attack_stat, stat_ref_percent").in("id", skillIds)
          : Promise.resolve({ data: [] }),
        passiveIds.length
          ? supabase.from("Skill_Passives").select("*").in("skill_id", passiveIds).order("sort_order")
          : Promise.resolve({ data: [] }),
        supabase.from("Elements").select("id, name").order("id"),
        supabase.from("Status_Effects").select("id, name, has_resist").order("id"),
        supabase.from("Skill_Types").select("id, name").order("sort_order"),
        supabase.from("Resistance_Levels").select("code, name"),
        supabase.from("Skills").select("id, name"),
      ]);
      return {
        detail,
        skills: skills.data ?? [],
        passives: (passives.data ?? []) as unknown as PassiveRow[],
        elements: elements.data ?? [],
        statusEffects: (statusEffects.data ?? []).filter((e) => e.has_resist),
        skillTypes: skillTypes.data ?? [],
        names: {
          elements: Object.fromEntries((elements.data ?? []).map((e) => [e.id, e.name])),
          statusEffects: Object.fromEntries((statusEffects.data ?? []).map((e) => [e.id, e.name])),
          skills: Object.fromEntries((allSkills.data ?? []).map((e) => [e.id, e.name ?? ""])),
          levels: Object.fromEntries((levels.data ?? []).map((l) => [l.code, l.name])),
          skillTypes: Object.fromEntries((skillTypes.data ?? []).map((t) => [t.id, t.name])),
        },
      };
    },
    [id],
  );

  return (
    <div className="space-y-6">
      <Link href="/arena" className="inline-block text-sm underline opacity-70">
        ← 闘技場
      </Link>
      <Loaded state={state}>
        {({ detail, skills, passives, elements, statusEffects, skillTypes, names }) => (
          <>
            <section>
              <h1 className="text-2xl font-bold">{detail.partyName}</h1>
              <p className="text-sm opacity-70">
                {detail.ownerName}
                {detail.listedAt &&
                  ` / ${new Date(detail.listedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} に公開したときの状態`}
              </p>
              <p className="mt-1 text-xs opacity-60">闘技場のレベル・サイズ・パッシブ特技・装備の効果を含んだ、挑戦したときに戦う相手の状態です。</p>
            </section>
            {detail.members.map((m) => {
              const own = m.skillIds
                .concat(m.passiveSkillIds)
                .map((sid) => skills.find((k) => k.id === sid))
                .filter((k) => !!k);
              const resistGroups = [
                { title: "属性", list: elements.map((e) => ({ id: e.id, name: e.name, level: m.elementResist[String(e.id)] ?? "normal" })) },
                { title: "状態異常", list: statusEffects.map((e) => ({ id: e.id, name: e.name, level: m.statusResist[String(e.id)] ?? "normal" })) },
                ...(skillTypes.length
                  ? [{ title: "特技のタイプ", list: skillTypes.map((t) => ({ id: t.id, name: t.name, level: m.typeResist[String(t.id)] ?? "normal" })) }]
                  : []),
              ];
              return (
                <section key={m.slot} className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
                  <div className="flex items-center gap-4">
                    <MonsterImage imagePath={m.imagePath} name={m.speciesName} size={72} />
                    <div>
                      <h2 className="text-lg font-bold">
                        {m.name}
                        <span className="ml-2 rounded bg-black/5 px-1.5 text-xs font-normal dark:bg-white/10">
                          {m.slot <= 4 ? "バトルメンバー" : "スタンバイ"}
                        </span>
                      </h2>
                      <p className="text-sm opacity-70">
                        {m.speciesName}
                        {m.rank && ` / ランク ${m.rank}`} / サイズ {m.size} / Lv {m.level}
                      </p>
                      {m.tactic && <p className="text-xs opacity-70">作戦: {TACTICS[m.tactic] ?? m.tactic}</p>}
                    </div>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-sm sm:grid-cols-6">
                    {STATS.map((k) => (
                      <div key={k} className="rounded bg-black/5 px-2 py-1 dark:bg-white/10">
                        <dt className="text-xs opacity-70">{STAT_LABELS[k]}</dt>
                        <dd className="font-semibold">{m.stats[k]}</dd>
                      </div>
                    ))}
                  </dl>
                  <div>
                    <h3 className="mb-1 text-sm font-bold">特技</h3>
                    {own.length === 0 ? (
                      <p className="text-sm opacity-60">特技を覚えていません（戦闘では「戦う」だけ）</p>
                    ) : (
                      <ul className="space-y-1">
                        {own.map((k) => {
                          const passive = k.category === "passive";
                          const mp = modifiedMpCost(m.skillMods, { ...k, mp_cost: k.mp_cost, typeId: k.skill_type_id });
                          return (
                            <li key={k.id} className="rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
                              <div className="flex items-center gap-2">
                                {passive && (
                                  <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800 dark:bg-violet-950 dark:text-violet-200">パッシブ</span>
                                )}
                                <span className="font-semibold">{k.name}</span>
                                {k.element_id != null && names.elements[k.element_id] && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">{names.elements[k.element_id]}属性</span>}
                                {k.skill_type_id != null && names.skillTypes[k.skill_type_id] && (
                                  <span className="rounded bg-sky-100 px-1.5 text-xs text-sky-800 dark:bg-sky-950 dark:text-sky-200">{names.skillTypes[k.skill_type_id]}</span>
                                )}
                                {!passive && <span className="ml-auto text-xs opacity-70">MP {mp}</span>}
                                <span className={`${passive ? "ml-auto " : ""}shrink-0 rounded bg-black/5 px-1.5 text-xs dark:bg-white/10`}>{k.slot_cost}枠</span>
                              </div>
                              {k.description && <div className="text-xs opacity-70">{k.description}</div>}
                              {skillStatText(k) && <div className="text-xs opacity-60">{skillStatText(k)}</div>}
                              {passive && (
                                <div className="text-xs text-violet-700 dark:text-violet-300">
                                  {passives
                                    .filter((p) => p.skill_id === k.id)
                                    .map((p) => describePassive(p, names))
                                    .join(" / ")}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="mb-1 text-sm font-bold">装備</h3>
                    {m.equipment === undefined ? (
                      <p className="text-sm opacity-60">記録がありません（装備を記録するようになる前に公開したパーティです。持ち主が公開し直すと出ます）</p>
                    ) : m.equipment === null ? (
                      <p className="text-sm opacity-60">なし</p>
                    ) : (
                      <div className="flex items-center gap-3 rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
                        <EquipmentIcon path={m.equipment.imagePath} size={36} />
                        <div>
                          <p className="font-semibold">{equipmentName(m.equipment.name, m.equipment.plus)}</p>
                          <p className="text-xs text-violet-700 dark:text-violet-300">
                            {m.equipment.effects.map((p) => describePassive(p, names)).join(" / ") || "効果なし"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <h3 className="mb-1 text-sm font-bold">その他の効果</h3>
                    {(() => {
                      const lines = describeFighterEffects(m, names);
                      return lines.length === 0 ? (
                        <p className="text-sm opacity-60">なし</p>
                      ) : (
                        <ul className="list-disc space-y-0.5 pl-5 text-sm">
                          {lines.map((l, i) => (
                            <li key={i}>{l}</li>
                          ))}
                        </ul>
                      );
                    })()}
                    <p className="mt-1 text-xs opacity-60">パッシブ特技と装備の効果を合わせたものです（ステータス・耐性・消費 MP は上の欄に入っています）。</p>
                  </div>
                  <div>
                    <h3 className="mb-1 text-sm font-bold">耐性</h3>
                    {resistGroups.map(({ title, list }) => (
                      <div key={title} className="mb-2">
                        <h4 className="mb-1 text-xs font-semibold opacity-70">{title}</h4>
                        <ul className="flex flex-wrap gap-1.5">
                          {list.map((r) => (
                            <li key={r.id} className={`rounded border px-2 py-0.5 text-xs ${RESIST_COLORS[r.level as ResistanceLevelCode] ?? ""}`}>
                              {r.name} <span className="font-semibold">{names.levels[r.level] ?? r.level}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function ArenaPartyPage() {
  return (
    <GameScreen screen="arena">
      <Suspense>
        <ArenaPartyContent />
      </Suspense>
    </GameScreen>
  );
}
