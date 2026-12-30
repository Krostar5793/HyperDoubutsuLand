"use client";

import { useState } from "react";
import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/** モンスターのロック。ロックすると合成の親に使えず、リリースもできない */
export function LockToggle({ monsterId, locked }: { monsterId: string; locked: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    const { error } = await createClient().rpc("set_monster_lock", { p_monster_id: monsterId, p_locked: !locked });
    setBusy(false);
    if (error) return setError(error.message);
    notifyChanged();
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button
        onClick={toggle}
        disabled={busy}
        title={locked ? "ロック中: 合成の親に使えず、リリースもできません。押すとロックを外します" : "ロックすると、合成の親に使えず、リリースもできなくなります"}
        className={`rounded-full border px-3 py-1 text-sm font-semibold disabled:opacity-50 ${
          locked ? "border-neutral-800 bg-neutral-800 text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-neutral-900" : "border-black/20 dark:border-white/20"
        }`}
      >
        {locked ? "🔒 ロック中" : "🔓 ロックする"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}
