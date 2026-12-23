"use client";

import { NumberInput } from "@/components/NumberInput";
import { useCallback, useEffect, useState } from "react";
import { EquipmentIcon } from "@/app/admin/equipments/EquipmentEditor";
import { MonsterImage } from "@/components/MonsterImage";
import { publicImageUrl } from "@/lib/game/storage";
import { notifyChanged, useSession } from "@/lib/session";
import { gameDay } from "@/lib/game/weekdays";

type Status = {
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  reward: { itemName: string; live: number; ghost: number; limit: number | null; used: number } | null;
};
type Ranked = { owner_id: string; name: string; rating: number; wins: number; losses: number; draws: number };
type Listing = {
  id: number;
  kind: "item" | "equipment" | "monster";
  /** モンスター: 仲間になるときのレベルとランク */
  level?: number;
  rank?: string | null;
  name: string;
  description: string | null;
  imagePath: string | null;
  costItemId: number;
  costName: string;
  costQuantity: number;
};

const btn = "rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40";
const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";

function Picture({ path, name, size }: { path: string | null; name: string; size: number }) {
  const url = publicImageUrl(path);
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center rounded bg-amber-100 font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-100" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {name.slice(0, 1)}
    </span>
  );
}

/** 闘技場のレート・戦績・今日の勝利報酬と、ランキング */
export function ArenaStatus() {
  const { supabase, user } = useSession();
  const [status, setStatus] = useState<Status | null>(null);
  const [ranking, setRanking] = useState<Ranked[] | null>(null);

  useEffect(() => {
    (async () => {
      const [me, settings, daily] = await Promise.all([
        supabase.from("Arena_Ratings").select("rating, wins, losses, draws").eq("owner_id", user.id).maybeSingle(),
        supabase.from("Arena_Settings").select("reward_live, reward_ghost, daily_reward_limit, item:Items(name)").eq("id", 1).maybeSingle(),
        supabase.from("Arena_Daily_Rewards").select("day, count").eq("owner_id", user.id).order("day", { ascending: false }).limit(1),
      ]);
      // ゲームの今日（日本時間の朝 6 時に切り替わる）
      const today = gameDay();
      const used = daily.data?.[0]?.day === today ? daily.data[0].count : 0;
      const s = settings.data;
      setStatus({
        rating: me.data?.rating ?? 1500,
        wins: me.data?.wins ?? 0,
        losses: me.data?.losses ?? 0,
        draws: me.data?.draws ?? 0,
        reward: s?.item ? { itemName: s.item.name, live: s.reward_live, ghost: s.reward_ghost, limit: s.daily_reward_limit, used } : null,
      });
    })();
  }, [supabase, user.id]);

  const loadRanking = async () => {
    const { data } = await supabase.rpc("arena_ranking", { p_limit: 20 });
    setRanking(data ?? []);
  };

  if (!status) return null;
  return (
    <section className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <p>
          <span className="text-sm opacity-70">レート</span> <span className="text-3xl font-bold">{status.rating}</span>
        </p>
        <p className="text-sm">
          {status.wins} 勝 {status.losses} 敗{status.draws ? ` ${status.draws} 分` : ""}
        </p>
        {status.reward && (
          <p className="text-sm">
            勝利報酬: {status.reward.itemName}（リアルタイム ×{status.reward.live}・登録パーティ ×{status.reward.ghost}）
            {status.reward.limit !== null && (
              <span className="ml-1 opacity-70">
                今日 {status.reward.used} / {status.reward.limit} 回
              </span>
            )}
          </p>
        )}
        <button onClick={loadRanking} className="ml-auto rounded border border-amber-600 px-2 py-1 text-xs text-amber-800 dark:text-amber-300">
          {ranking ? "ランキングを更新" : "ランキングを見る"}
        </button>
      </div>
      <p className="text-xs opacity-70">はじめは 1500。勝つと上がり、負けると下がります（相手のレートが高いほど大きく動く）。登録パーティとの対戦では、挑戦した人のレートだけが変わります。</p>
      {ranking && (
        <ol className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
          {ranking.length === 0 && <li className="opacity-60">まだ対戦した人がいません</li>}
          {ranking.map((r, i) => (
            <li key={r.owner_id} className={`flex items-center gap-2 rounded px-2 py-1 ${r.owner_id === user.id ? "bg-amber-200 font-bold dark:bg-amber-800" : "bg-white/60 dark:bg-black/20"}`}>
              <span className="w-6 text-right">{i + 1}</span>
              <span className="flex-1 truncate">{r.name}</span>
              <span className="font-mono">{r.rating}</span>
              <span className="text-xs opacity-70">
                {r.wins}勝{r.losses}敗
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** 闘技場ショップ: 勝利報酬のアイテムなどと、アイテム・装備を交換する */
export function ArenaShop() {
  const { supabase, user } = useSession();
  const [listing, setListing] = useState<Listing[] | null>(null);
  const [owned, setOwned] = useState<Record<number, number>>({});
  const [qty, setQty] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    const [rows, items] = await Promise.all([
      supabase
        .from("Arena_Shop_Items")
        .select(
          "id, cost_item_id, cost_quantity, monster_level, item:Items!Arena_Shop_Items_item_id_fkey(name, description, image_path), equipment:Equipments(name, description, image_path), species:Monster_Species(name, description, image_path, rank), cost:Items!Arena_Shop_Items_cost_item_id_fkey(name)",
        )
        .order("sort_order"),
      supabase.from("Player_Items").select("item_id, quantity").eq("owner_id", user.id),
    ]);
    if (rows.error) return setMessage({ text: rows.error.message, error: true });
    setOwned(Object.fromEntries((items.data ?? []).map((i) => [i.item_id, i.quantity])));
    setListing(
      (rows.data ?? []).flatMap((r): Listing[] => {
        const thing = r.item ?? r.equipment ?? r.species;
        if (!thing) return [];
        return [
          {
            id: r.id,
            kind: r.item ? "item" : r.equipment ? "equipment" : "monster",
            ...(r.species ? { level: r.monster_level, rank: r.species.rank } : {}),
            name: thing.name,
            description: thing.description,
            imagePath: thing.image_path,
            costItemId: r.cost_item_id,
            costName: r.cost?.name ?? "アイテム",
            costQuantity: r.cost_quantity,
          },
        ];
      }),
    );
  }, [supabase, user.id]);
  useEffect(() => {
    load();
  }, [load]);

  const buy = async (l: Listing) => {
    const n = qty[l.id] ?? 1;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("arena_shop_buy", { p_shop_item_id: l.id, p_quantity: n });
    setBusy(false);
    if (error) return setMessage({ text: error.message.includes("足りません") ? `${l.costName} が足りません` : error.message, error: true });
    setMessage({ text: l.kind === "monster" ? `${l.name} が仲間になった！（${n} 体。控えがいっぱいなら保管庫へ）` : `${l.name} ×${n} と交換しました` });
    notifyChanged();
    load();
  };

  if (!listing) return null;
  // 交換に使うアイテム（ふつうは闘技場メダル）の所持数
  const costs = [...new Map(listing.map((l) => [l.costItemId, l.costName])).entries()];

  return (
    <section className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold">闘技場ショップ</h2>
        {costs.map(([id, name]) => (
          <span key={id} className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
            {name} {owned[id] ?? 0} 個
          </span>
        ))}
      </div>
      {message && (
        <p className={`rounded-lg p-2 text-sm ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
          {message.text}
        </p>
      )}
      {listing.length === 0 ? (
        <p className="text-sm opacity-60">いまは交換できる品がありません。</p>
      ) : (
        <ul className="space-y-2">
          {listing.map((l) => {
            const n = qty[l.id] ?? 1;
            const enough = (owned[l.costItemId] ?? 0) >= l.costQuantity * n;
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-black/10 p-2 dark:border-white/15">
                {l.kind === "equipment" ? (
                  <EquipmentIcon path={l.imagePath} size={40} />
                ) : l.kind === "monster" ? (
                  <MonsterImage imagePath={l.imagePath} name={l.name} size={40} />
                ) : (
                  <Picture path={l.imagePath} name={l.name} size={40} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {l.name}
                    {l.kind === "equipment" && <span className="ml-1 text-xs font-normal opacity-60">（装備）</span>}
                    {l.kind === "monster" && (
                      <span className="ml-1 text-xs font-normal opacity-60">
                        （モンスター・Lv{l.level}
                        {l.rank ? `・ランク ${l.rank}` : ""}）
                      </span>
                    )}
                  </span>
                  {l.description && <span className="block truncate text-xs opacity-70">{l.description}</span>}
                </span>
                <span className="text-sm font-bold">
                  {l.costName} ×{l.costQuantity}
                </span>
                <NumberInput
                  min={1}
                  max={l.kind === "monster" ? 10 : 99}
                  value={n}
                  onChange={(e) =>
                    setQty((q) => ({ ...q, [l.id]: Math.min(l.kind === "monster" ? 10 : 99, Math.max(1, Math.trunc(Number(e.target.value) || 1))) }))
                  }
                  className={`${box} w-16`}
                />
                <button onClick={() => buy(l)} disabled={busy || !enough} className={btn}>
                  交換（{l.costQuantity * n}）
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
