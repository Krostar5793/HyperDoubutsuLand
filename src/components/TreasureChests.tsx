"use client";

import { useState } from "react";
import { useStatusIcons } from "@/components/card/StatusIcons";
import { useText } from "@/components/GameTexts";
import { publicImageUrl } from "@/lib/game/storage";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** 宝箱の中身（開けたときに分かる） */
type Contents = { name: string; imagePath: string | null; quantity: number; currency: boolean };

/** 仮の宝箱の絵（管理画面で画像を登録していないとき） */
function ChestPicture({ open, size, special = false }: { open: boolean; size: number; special?: boolean }) {
  // 特別な宝箱は紫と金
  const [lid, body, edge, band, lock] = special
    ? ["#6d28d9", "#7c3aed", "#3b0764", "#facc15", "#fde047"]
    : ["#b45309", "#d97706", "#78350f", "#92400e", "#fcd34d"];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      {open ? (
        <>
          <path d="M8 22 L14 8 H50 L56 22 Z" fill={lid} stroke={edge} strokeWidth="2" />
          <rect x="8" y="26" width="48" height="30" rx="3" fill={body} stroke={edge} strokeWidth="2" />
          <rect x="12" y="22" width="40" height="8" fill="#fde68a" />
          <rect x="8" y="38" width="48" height="4" fill={band} />
        </>
      ) : (
        <>
          <path d="M8 28 Q8 12 32 12 Q56 12 56 28 Z" fill={lid} stroke={edge} strokeWidth="2" />
          <rect x="8" y="28" width="48" height="28" rx="3" fill={body} stroke={edge} strokeWidth="2" />
          <rect x="8" y="30" width="48" height="4" fill={band} />
          <rect x="28" y="30" width="8" height="10" rx="1" fill={lock} stroke={edge} strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
}

export function ChestIcon({ open, size, imagePath, special = false }: { open: boolean; size: number; imagePath?: string | null; special?: boolean }) {
  const url = publicImageUrl(imagePath);
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" className="object-contain" style={{ width: size, height: size }} draggable={false} />;
  return <ChestPicture open={open} size={size} special={special} />;
}

/**
 * 未開封の宝箱を並べて、押すと 1 つずつ開ける（「全部開ける」もある）。
 * 中身は開けたときに初めて分かる（DB 関数 open_chest が、中身を渡して返す）
 */
export function TreasureChests({ chestIds, special, size = 72 }: { chestIds: number[]; /** 特別な宝箱の id */ special?: number[]; size?: number }) {
  const icons = useStatusIcons();
  const t = useText();
  const [opened, setOpened] = useState<Record<number, Contents>>({});
  const [opening, setOpening] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (id: number): Promise<boolean> => {
    if (opened[id]) return true;
    setOpening(id);
    setError(null);
    const { data, error } = await createClient().rpc("open_chest", { p_chest_id: id });
    setOpening(null);
    const row = data?.[0];
    if (error || !row) {
      setError(error?.message ?? "宝箱を開けられませんでした");
      return false;
    }
    setOpened((m) => ({
      ...m,
      [id]: row.item_id
        ? { name: row.item_name ?? "アイテム", imagePath: row.item_image_path, quantity: row.quantity, currency: false }
        : { name: row.currency_name ?? row.currency_code ?? "", imagePath: null, quantity: row.quantity, currency: true },
    }));
    notifyChanged();
    return true;
  };

  const openAll = async () => {
    for (const id of chestIds) {
      if (opened[id]) continue;
      if (!(await open(id))) break;
      await new Promise((r) => setTimeout(r, 350));
    }
  };

  const left = chestIds.filter((id) => !opened[id]).length;

  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-3">
        {chestIds.map((id) => {
          const c = opened[id];
          return (
            <li key={id}>
              <button
                disabled={!!c || opening !== null}
                onClick={() => open(id)}
                title={c ? undefined : t("chest.hint")}
                className={`flex flex-col items-center gap-1 rounded-xl p-2 ${c ? "bg-amber-50 dark:bg-amber-950/40" : "hover:-translate-y-0.5 hover:bg-black/5 dark:hover:bg-white/10"} transition`}
                style={{ width: size + 40 }}
              >
                <span className={opening === id ? "animate-bounce" : c ? "fx-pop-in" : ""}>
                  {special?.includes(id) ? (
                    <ChestIcon open={!!c} size={size} special imagePath={icons[c ? "special_chest_open" : "special_chest_closed"]} />
                  ) : (
                    <ChestIcon open={!!c} size={size} imagePath={icons[c ? "chest_open" : "chest_closed"]} />
                  )}
                </span>
                {special?.includes(id) && <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300">{t("chest.special")}</span>}
                {c ? (
                  <span className="flex items-center gap-1 text-xs font-semibold">
                    {c.imagePath && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={publicImageUrl(c.imagePath)!} alt="" className="h-5 w-5 object-contain" />
                    )}
                    {c.currency
                      ? t("chest.currency", { quantity: c.quantity.toLocaleString(), unit: c.name })
                      : t("chest.item", { item: c.name, quantity: c.quantity })}
                  </span>
                ) : (
                  <span className="text-xs opacity-60">{t(opening === id ? "chest.opening" : "chest.unknown")}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {left > 1 && (
        <button
          onClick={openAll}
          disabled={opening !== null}
          className="rounded-md border border-amber-600 px-3 py-1.5 text-sm font-semibold text-amber-800 disabled:opacity-50 dark:text-amber-300"
        >
          {t("chest.open_all", { count: left })}
        </button>
      )}
    </div>
  );
}
