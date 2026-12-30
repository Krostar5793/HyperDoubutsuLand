"use client";

import { useState } from "react";
import { useCardLayouts } from "@/components/card/CardLayouts";
import { cardSize } from "@/lib/ui/types";
import { BATTLE, canChoose, fieldOf, fieldPositions, reservesOf, sizeOfFighter, type BattleState, type Fighter, type LineupCell } from "@/lib/game/battle";
import { cellRow, placeMember, type CellMember } from "@/lib/game/formation";
import { FighterCard } from "./parts";

type Member = CellMember & { fighter: Fighter };

/**
 * 戦闘中の入れ替え。場（BATTLE.fieldCapacity マス）とスタンバイを、編成と同じように並べ替える。
 * モンスターを選んでからマスを押すと、そのマスに置く（重なったモンスターは元いた場所へ。入らなければスタンバイへ）。
 * 行動を選べない場のモンスター（麻痺・眠りなど）は動かせない。
 * onConfirm: 入れ替えたあとの場（変わらなければ null）
 */
export function LineupPanel({
  state,
  draft,
  onConfirm,
  onCancel,
}: {
  state: BattleState;
  /** 前に決めた入れ替え（あればそこから始める） */
  draft: LineupCell[] | null;
  onConfirm: (field: LineupCell[] | null) => void;
  onCancel: () => void;
}) {
  const { battle } = useCardLayouts();
  const size = cardSize(battle);
  const group = { start: 1, cells: BATTLE.fieldCapacity };
  const now = fieldPositions(state, "ally");
  const initial = (useDraft = true): Member[] =>
    [...fieldOf(state, "ally"), ...reservesOf(state, "ally")].map((f) => {
      const d = draft?.find((c) => c.key === f.key);
      return {
        id: f.key,
        size: sizeOfFighter(f),
        slot: useDraft && draft ? (d?.pos ?? null) : f.onField ? (now.get(f.key) ?? null) : null,
        fighter: f,
      };
    });
  const [members, setMembers] = useState<Member[]>(() => initial());
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedMember = members.find((m) => m.id === selected) ?? null;
  const standby = members.filter((m) => m.slot === null);

  const placeAt = (slot: number | null) => {
    if (!selected) return;
    const res = placeMember(members, [group], selected, slot);
    if ("error" in res) return setError(res.error);
    setError(null);
    setMembers(res.members);
    setSelected(null);
  };
  /** offset: カードの中で押したマス（左から 0〜）。画面の拡大縮小に関係なく、カードの幅の割合で決める */
  const onCellClick = (slot: number, memberId: string | null, offset: number) => {
    if (selected && selected !== memberId) return placeAt(slot + offset);
    setError(null);
    setSelected(memberId && selected !== memberId ? memberId : null);
  };

  const field = members.filter((m) => m.slot !== null);
  const confirm = () => {
    const result = field.map((m) => ({ key: m.id, pos: m.slot! })).sort((a, b) => a.pos - b.pos);
    const unchanged =
      result.length === now.size &&
      result.every((c) => now.get(c.key) === c.pos) &&
      // 倒れて場に残っているモンスターがいれば、入れ替えで下げる
      fieldOf(state, "ally").length === now.size;
    onConfirm(unchanged ? null : result);
  };

  const cardOf = (m: Member) => (
    <div className="relative">
      <div className="pointer-events-none">
        <FighterCard f={m.fighter} />
      </div>
      {m.fighter.onField && !canChoose(state, m.fighter) && (
        // 動けない（麻痺・眠りなど）: 入れ替えはできる。目安として出すだけ
        <span className="pointer-events-none absolute -right-1 -top-1 rounded-full bg-neutral-700 px-1.5 text-[11px] font-bold text-white">
          動けない
        </span>
      )}
      {m.size > 1 && (
        <span className="pointer-events-none absolute -left-1 -top-1 rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white shadow">
          サイズ {m.size}
        </span>
      )}
    </div>
  );

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-full w-full max-w-5xl space-y-4 overflow-y-auto rounded-2xl bg-[var(--stage-bg)] p-5 text-[var(--stage-fg)] shadow-2xl">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">入れ替え</h2>
          <span className="text-sm opacity-70">
            場 {field.reduce((n, m) => n + m.size, 0)} / {BATTLE.fieldCapacity} マス
          </span>
        </div>
        <p className="text-sm opacity-80">
          {selectedMember
            ? `${selectedMember.fighter.name} を選択中。置きたいマスを押してください（重なるモンスターは元いた場所へ移ります）。`
            : "モンスターを選んでから、置きたいマスを押してください。決定すると、入れ替えたあとの場のモンスターのコマンドを選びます（入れ替えはターンのはじめに行い、入ったモンスターもそのターンに行動します）。"}
        </p>
        {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

        <section>
          <h3 className="mb-2 text-sm font-bold">場</h3>
          <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1">
            {cellRow(members, group).map((cell) => {
              const m = cell.kind === "member" ? cell.member : null;
              const slot = m ? m.slot! : cell.kind === "empty" ? cell.slot : 0;
              const isSelected = !!m && m.id === selected;
              return (
                <button
                  key={m ? m.id : `empty-${slot}`}
                  type="button"
                  data-cell={slot}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    const cells = m?.size ?? 1;
                    const offset = Math.min(cells - 1, Math.max(0, Math.floor(((e.clientX - r.left) / (r.width || 1)) * cells)));
                    onCellClick(slot, m?.id ?? null, offset);
                  }}
                  className={`block shrink-0 rounded-lg text-left ${
                    isSelected ? "ring-2 ring-emerald-500" : selected ? "outline-2 outline-dashed outline-emerald-500" : ""
                  } ${m?.locked ? "cursor-not-allowed" : ""}`}
                >
                  {m ? (
                    cardOf(m)
                  ) : (
                    <span
                      className="flex items-center justify-center rounded-lg border border-dashed border-current text-sm opacity-40"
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

        <section>
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-sm font-bold">スタンバイ</h3>
            {selectedMember && selectedMember.slot !== null && !selectedMember.locked && (
              <button type="button" onClick={() => placeAt(null)} className="rounded border border-current px-2 py-0.5 text-xs">
                スタンバイへ下げる
              </button>
            )}
          </div>
          {standby.length === 0 ? (
            <p className="text-sm opacity-60">スタンバイにモンスターはいません</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {standby.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSelected(selected === m.id ? null : m.id);
                  }}
                  className={`block rounded-lg text-left ${m.id === selected ? "ring-2 ring-emerald-500" : ""}`}
                >
                  {cardOf(m)}
                </button>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={field.length === 0}
            onClick={confirm}
            className="rounded-md bg-emerald-600 px-4 py-2 font-bold text-white disabled:opacity-40"
          >
            この並びで決定
          </button>
          <button
            type="button"
            onClick={() => {
              setMembers(initial(false));
              setSelected(null);
              setError(null);
            }}
            className="rounded-md border border-current px-4 py-2"
          >
            元に戻す
          </button>
          <button type="button" onClick={onCancel} className="ml-auto rounded-md border border-current px-4 py-2">
            やめる
          </button>
        </div>
        {field.length === 0 && <p className="text-xs text-red-600">場にだれもいなくなります。1 体以上置いてください。</p>}
      </div>
    </div>
  );
}
