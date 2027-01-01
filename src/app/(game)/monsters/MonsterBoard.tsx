"use client";

import { SortDirButton, type SortDir } from "@/components/SortDirButton";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useCardLayouts } from "@/components/card/CardLayouts";
import { MonsterCardView } from "@/components/card/MonsterCardView";
import { cardSize } from "@/lib/ui/types";
import { cellRow, normalizeLayout, PARTY_GROUPS, placeMember } from "@/lib/game/formation";
import { groupSize, PARTY_SIZE_LIMIT } from "@/lib/game/size";
import { monsterPath, releaseMonsterAction, setPartyLayoutAction, withdrawAction, type LayoutSlot } from "./actions";
import { ManualReplaceToggle } from "./ManualReplaceToggle";
import { BattleAutoSettings } from "@/components/battle/BattleAutoSettings";
import { PartyPresets } from "./PartyPresets";

export type BoardMonster = {
  id: string;
  name: string;
  speciesName: string;
  rank: string | null;
  imagePath: string | null;
  level: number;
  slot: number | null;
  inStorage: boolean;
  /** マイハウスの預り所に預けている（控えには出すが、暗くして選べない） */
  inDaycare?: boolean;
  /** サイズ（バトル・スタンバイはそれぞれサイズの合計 PARTY_SIZE_LIMIT まで） */
  size: number;
  /** 図鑑番号（並べ替え用） */
  speciesId: number;
  /** ロックしている（合成の親に使えず、リリースもできない） */
  locked?: boolean;
};

/** 控えの並べ替え（obtained は手に入れた順。読み込んだときの並び）。昇順・降順は別に選ぶ */
const SORTS = {
  obtained: "手に入れた順",
  level: "レベル",
  dex: "図鑑番号",
  size: "サイズ",
} as const;
type SortKey = keyof typeof SORTS;
/** 並べ替えを選んだときのはじめの向き */
const SORT_DEFAULT_DIR: Record<SortKey, SortDir> = { obtained: "asc", level: "desc", dex: "asc", size: "desc" };

function sortMonsters(list: BoardMonster[], key: SortKey, dir: SortDir): BoardMonster[] {
  const sign = dir === "asc" ? 1 : -1;
  const value = (m: BoardMonster, i: number) => (key === "obtained" ? i : key === "level" ? m.level : key === "dex" ? m.speciesId : m.size);
  // 同じ値なら手に入れた順のまま
  return list
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (value(a.m, a.i) - value(b.m, b.i)) * sign || a.i - b.i)
    .map((x) => x.m);
}

/**
 * 編成画面。バトルメンバー・スタンバイはそれぞれ 4 マス（サイズ k のモンスターは k マス使う）。
 * モンスターを選んでからマスを押すと、そのマスに置く。重なったモンスターは、選んだモンスターが元いた場所へ移る
 * （入りきらなければ控えへ）。
 */
export function MonsterBoard({
  monsters,
  boxCapacity,
  embedded = false,
  onChanged,
  arena,
}: {
  monsters: BoardMonster[];
  boxCapacity: number;
  /** 探索中の編成パネルとして使う（詳細画面へのリンクを出さず、リリースをここで行う） */
  embedded?: boolean;
  /** 変更があったとき（埋め込み時に一覧を読み直すため） */
  onChanged?: () => void;
  /**
   * 闘技場の対戦用パーティを編成する（slot は対戦用パーティの枠）。setLayout で並びを保存する。
   * 控えの欄は「登録していないモンスター」（探索の編成のモンスターも含む）になり、保管庫は出さない
   */
  arena?: { setLayout: (slots: LayoutSlot[]) => Promise<{ error?: string }> };
}) {
  // 昔の並び（マスが重なっているもの）は左から詰め直して見せる（次に動かしたときにその並びで保存する）
  monsters = normalizeLayout(monsters, PARTY_GROUPS);
  const [selected, setSelected] = useState<string | null>(null);
  // 並べ替え（次に開いたときも同じにする）
  // 以前の保存（"level_desc" のような形）も読めるようにする
  const [saved] = useState<{ key: SortKey; dir: SortDir }>(() => {
    try {
      const [k, d] = (localStorage.getItem("boxSort") ?? "").split("_");
      const key = k && k in SORTS ? (k as SortKey) : "obtained";
      const stored = localStorage.getItem("boxSortDir") ?? d;
      return { key, dir: stored === "asc" || stored === "desc" ? stored : SORT_DEFAULT_DIR[key] };
    } catch {
      return { key: "obtained", dir: "asc" };
    }
  });
  const [sort, setSortState] = useState<SortKey>(saved.key);
  const [sortDir, setSortDirState] = useState<SortDir>(saved.dir);
  const setSortDir = (d: SortDir) => {
    setSortDirState(d);
    try {
      localStorage.setItem("boxSortDir", d);
    } catch {
      // 保存できなくても並べ替えはできる
    }
  };
  const setSort = (v: SortKey) => {
    setSortState(v);
    setSortDir(SORT_DEFAULT_DIR[v]);
    try {
      localStorage.setItem("boxSort", v);
    } catch {
      // 保存できなくても続ける
    }
  };
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // カードのデザインは UI エディタの「カード: 編成・一覧のモンスター」
  const { monster: cardLayout } = useCardLayouts();
  const size = cardSize(cardLayout);
  /** 枠の間隔（px。gap-2） */
  const GAP = 8;
  /** wide: バトル・スタンバイの枠では、サイズのぶん横に伸ばす（サイズ 2 なら枠 2 つぶん） */
  const card = (m: BoardMonster, wide = false) => (
    <span className="relative block">
      <MonsterCardView
        layout={cardLayout}
        data={{ name: m.name, speciesName: m.speciesName, imagePath: m.imagePath, level: m.level, rank: m.rank }}
        stretch={wide ? (m.size - 1) * (size.width + GAP) : 0}
      />
      {m.size > 1 && (
        <span className="pointer-events-none absolute -left-1 -top-1 rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white shadow">
          サイズ {m.size}
        </span>
      )}
      {m.locked && (
        <span className="pointer-events-none absolute -right-1 -top-1 rounded-full bg-neutral-800 px-1.5 text-[11px] text-white shadow" title="ロック中">
          🔒
        </span>
      )}
    </span>
  );

  const box = sortMonsters(monsters.filter((m) => m.slot === null && !m.inStorage), sort, sortDir);
  const storage = arena ? [] : sortMonsters(monsters.filter((m) => m.inStorage), sort, sortDir);
  const selectedMonster = monsters.find((m) => m.id === selected) ?? null;

  const run = (fn: () => Promise<{ error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        setSelected(null);
        onChanged?.();
      }
    });
  };

  /** 選んでいるモンスターを枠 slot のマスに置く（null なら控えへ）。並び全体を保存する */
  const placeAt = (slot: number | null) => {
    if (!selectedMonster) return;
    const res = placeMember(monsters, PARTY_GROUPS, selectedMonster.id, slot);
    if ("error" in res) return setError(res.error);
    const after = res.members;
    if (groupSize(after, true) > PARTY_SIZE_LIMIT || groupSize(after, false) > PARTY_SIZE_LIMIT) {
      return setError("サイズの合計が上限を超えるので入れられません");
    }
    if (!arena) {
      const boxAfter = after.filter((m) => m.slot === null && !m.inStorage).length;
      if (boxAfter > boxCapacity && boxAfter > box.length) {
        return setError(`控えがいっぱいです（上限 ${boxCapacity} 体）。はみ出したモンスターを入れられません`);
      }
    }
    const slots = after.filter((m) => m.slot !== null).map((m) => ({ monster_id: m.id, slot: m.slot! }));
    run(() => (arena ? arena.setLayout(slots) : setPartyLayoutAction(slots)));
  };

  /** マスの列を押したとき: x は列の左端からの位置（px）。サイズ 2 以上のカードは押した位置のマスに置く */
  /** offset: カードの中で押したマス（左から 0〜）。画面の拡大縮小に関係なく、カードの幅の割合で決める */
  const onCellClick = (slot: number, memberId: string | null, offset: number) => {
    if (selected && selected !== memberId) {
      return placeAt(slot + offset);
    }
    setSelected(memberId && selected !== memberId ? memberId : null);
  };

  return (
    <div className="space-y-6">
      <ManualReplaceToggle />
      {/* 探索のポーズ中は、ポーズの画面に出している */}
      {!embedded && <BattleAutoSettings />}
      {!arena && <PartyPresets monsters={monsters} onChanged={onChanged} />}
      {selectedMonster && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-emerald-600 p-3 text-sm text-white shadow">
          <span className="font-semibold">{selectedMonster.name}</span> を選択中。置きたいマスを押してください（重なるモンスターは元いた場所へ移ります）。
          {selectedMonster.slot !== null && (
            <button onClick={() => placeAt(null)} className="rounded bg-white/20 px-2 py-1">
              {arena ? "対戦用パーティから外す" : "控えへ戻す"}
            </button>
          )}
          {arena ? (
            <Link href={`${monsterPath(selectedMonster.id)}&from=arena`} className="rounded bg-white/20 px-2 py-1">
              詳細
            </Link>
          ) : embedded ? (
            <button
              disabled={selectedMonster.locked}
              title={selectedMonster.locked ? "ロック中はリリースできません" : undefined}
              onClick={() => {
                if (confirm(`${selectedMonster.name} をリリースします。元に戻せません。よろしいですか？`)) {
                  run(() => releaseMonsterAction(selectedMonster.id));
                }
              }}
              className="rounded bg-red-500/80 px-2 py-1 disabled:opacity-40"
            >
              リリース
            </button>
          ) : (
            <Link href={monsterPath(selectedMonster.id)} className="rounded bg-white/20 px-2 py-1">
              詳細
            </Link>
          )}
          <button onClick={() => setSelected(null)} className="ml-auto rounded bg-white/20 px-2 py-1">
            やめる
          </button>
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {[
        { title: "バトルメンバー", group: PARTY_GROUPS[0], battle: true },
        { title: "スタンバイメンバー", group: PARTY_GROUPS[1], battle: false },
      ].map(({ title, group, battle }) => (
        <section key={title}>
          <h2 className="mb-2 font-bold">
            {title}{" "}
            <span className="text-sm font-normal opacity-70">
              サイズ {groupSize(monsters, battle)} / {PARTY_SIZE_LIMIT}
            </span>
          </h2>
          <div className="flex flex-nowrap gap-2">
            {cellRow(monsters, group).map((cell) => {
              const m = cell.kind === "member" ? cell.member : null;
              const slot = m ? m.slot! : cell.kind === "empty" ? cell.slot : 0;
              const isSelected = !!m && m.id === selected;
              return (
                <button
                  key={m ? m.id : `empty-${slot}`}
                  disabled={pending}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    const cells = m?.size ?? 1;
                    const offset = Math.min(cells - 1, Math.max(0, Math.floor(((e.clientX - r.left) / (r.width || 1)) * cells)));
                    onCellClick(slot, m?.id ?? null, offset);
                  }}
                  className={`block shrink-0 rounded-xl text-left ${
                    isSelected ? "ring-2 ring-emerald-500" : selected ? "outline-2 outline-dashed outline-emerald-500" : ""
                  }`}
                >
                  {m ? (
                    card(m, true)
                  ) : (
                    <span
                      className="flex items-center justify-center rounded-xl border border-dashed border-black/20 text-sm opacity-50 dark:border-white/20"
                      style={size}
                    >
                      空き
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="font-bold">
            {arena ? "登録していないモンスター" : "控え"}{" "}
            <span className="text-sm font-normal opacity-70">
              {arena ? `${box.length} 体` : `${box.length} / ${boxCapacity}`}
            </span>
          </h2>
          <label className="ml-auto flex items-center gap-1 text-sm">
            並べ替え
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900"
            >
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <SortDirButton dir={sortDir} onChange={setSortDir} />
          </label>
        </div>
        {box.length === 0 ? (
          <p className="text-sm opacity-60">{arena ? "ほかにモンスターはいません" : "控えにモンスターはいません"}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {box.map((m) => (
              <li key={m.id}>
                <button
                  disabled={pending || m.inDaycare}
                  onClick={() => setSelected(selected === m.id ? null : m.id)}
                  className={`relative block rounded-xl text-left ${m.id === selected ? "ring-2 ring-emerald-500" : ""} ${m.inDaycare ? "cursor-not-allowed" : ""}`}
                  title={m.inDaycare ? "マイハウスの預り所に預けています" : undefined}
                >
                  {m.inDaycare ? <span className="block opacity-40 grayscale">{card(m)}</span> : card(m)}
                  {m.inDaycare && <span className="absolute left-1 top-1 rounded bg-amber-600 px-1.5 py-0.5 text-xs font-bold text-white shadow">預り所</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {storage.length > 0 && (
        <section>
          <h2 className="mb-1 font-bold">保管庫 <span className="text-sm font-normal opacity-70">{storage.length} 体</span></h2>
          <p className="mb-2 text-xs opacity-70">控えに空きを作ると引き取れます。保管庫のモンスターは編成できません。</p>
          <ul className="flex flex-wrap gap-3">
            {storage.map((m) => (
              <li key={m.id} className="flex flex-col gap-1">
                {embedded ? card(m) : <Link href={monsterPath(m.id)}>{card(m)}</Link>}
                <span className="flex gap-1">
                {embedded && (
                  <button
                    disabled={pending || m.locked}
                    title={m.locked ? "ロック中はリリースできません" : undefined}
                    onClick={() => confirm(`${m.name} をリリースします。よろしいですか？`) && run(() => releaseMonsterAction(m.id))}
                    className="rounded border border-red-500 px-2 py-1 text-xs text-red-600 disabled:opacity-40"
                  >
                    リリース
                  </button>
                )}
                <button
                  disabled={pending}
                  onClick={() => run(() => withdrawAction(m.id))}
                  className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
                >
                  引き取る
                </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
