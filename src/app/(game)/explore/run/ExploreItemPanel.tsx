"use client";

import { useEffect, useState } from "react";
import { MonsterImage } from "@/components/MonsterImage";
import type { ExploreParty } from "@/lib/game/explore-items";
import { tryGame } from "@/lib/game/api";
import { notifyChanged } from "@/lib/session";
import type { ExploreItem } from "./items";

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
      <div className={`h-full ${color}`} style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

/** 探索のポーズ中: パーティの HP・MP を見て、回復・経験値アップのアイテムを使う */
export function ExploreItemPanel({
  expeditionId,
  items,
  onUsed,
}: {
  expeditionId: string;
  items: ExploreItem[];
  /** アイテムを使ったあと（所持数を読み直すため） */
  onUsed: () => void;
}) {
  const [party, setParty] = useState<ExploreParty | null>(null);
  const [picking, setPicking] = useState<ExploreItem | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    tryGame("explore_party", { expeditionId }).then((r) =>
      r.error ? setMessage({ text: r.error, error: true }) : setParty(r.result!),
    );
  }, [expeditionId]);

  const use = async (item: ExploreItem, monsterId: string | null) => {
    setBusy(true);
    setMessage(null);
    const r = await tryGame("explore_use_item", { expeditionId, itemId: item.id, monsterId });
    setBusy(false);
    setPicking(null);
    if (r.error) return setMessage({ text: r.error, error: true });
    setParty(r.result!);
    setMessage({ text: r.result!.message });
    notifyChanged();
    onUsed();
  };

  return (
    <div className="space-y-3">
      {message && (
        <p className={`rounded p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {party && party.expMultiplier > 1 && (
        <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">経験値アップ中（×{party.expMultiplier}）</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {/* パーティ */}
        <ul className="space-y-1">
          {(party?.members ?? []).map((m) => {
            const fainted = m.hp <= 0;
            const selectable = !!picking && !fainted && !busy;
            return (
              <li key={m.monsterId}>
                <button
                  disabled={!selectable}
                  onClick={() => picking && use(picking, m.monsterId)}
                  className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-xs ${
                    selectable ? "border-sky-500 hover:bg-sky-50 dark:hover:bg-sky-950" : "border-black/10 dark:border-white/15"
                  } ${fainted ? "opacity-50" : ""}`}
                >
                  <MonsterImage imagePath={m.imagePath} name={m.name} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between">
                      <span className="truncate font-semibold">{m.name}</span>
                      <span className="opacity-60">{m.slot <= 4 ? "バトル" : "スタンバイ"}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      HP <Bar value={m.hp} max={m.maxHp} color="bg-emerald-500" />
                      <span className="w-16 shrink-0 text-right tabular-nums">
                        {m.hp}/{m.maxHp}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      MP <Bar value={m.mp} max={m.maxMp} color="bg-sky-500" />
                      <span className="w-16 shrink-0 text-right tabular-nums">
                        {m.mp}/{m.maxMp}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {!party && <li className="text-xs opacity-60">読み込み中…</li>}
        </ul>

        {/* アイテム */}
        <div className="space-y-1">
          {picking ? (
            <div className="space-y-2 text-sm">
              <p className="text-sky-700 dark:text-sky-300">「{picking.name}」を使うモンスターを選んでください</p>
              <button onClick={() => setPicking(null)} className="text-xs underline">
                やめる
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="text-sm opacity-60">探索中に使えるアイテムを持っていません</p>
          ) : (
            items.map((it) => (
              <button
                key={it.id}
                disabled={busy}
                onClick={() => (it.pickMonster ? setPicking(it) : use(it, null))}
                className="flex w-full flex-col rounded border border-black/10 px-2 py-1.5 text-left text-sm hover:bg-black/5 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10"
              >
                <span className="flex w-full justify-between">
                  <span>{it.name}</span>
                  <span className="opacity-70">×{it.quantity}</span>
                </span>
                <span className="text-xs opacity-60">{it.description}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
