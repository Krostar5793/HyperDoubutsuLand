"use client";

import { useEffect, useState } from "react";
import { currentUserId } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

/**
 * 戦闘の「自動入れ替え」の切り替え（profiles.manual_replace）。
 * なし: バトルメンバーが倒れても、場に誰かいるうちはスタンバイが出てこない（全員倒れたら出る。手動の交代はできる）
 */
export function ManualReplaceToggle() {
  const [manual, setManual] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.from("profiles").select("manual_replace").eq("id", await currentUserId()).maybeSingle();
      setManual(!!data?.manual_replace);
    })().catch(() => setManual(false));
  }, []);

  const change = async (value: boolean) => {
    // すぐに切り替え、保存に失敗したら元に戻す
    setManual(value);
    setError(null);
    const { error } = await createClient().rpc("set_manual_replace", { p_manual: value });
    if (error) {
      setManual(!value);
      setError(error.message);
    }
  };

  if (manual === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/15">
      <span className="font-semibold">戦闘で倒れたときの入れ替え</span>
      {(
        [
          [false, "自動で入れ替える"],
          [true, "自動で入れ替えない"],
        ] as const
      ).map(([v, label]) => (
        <label key={label} className="flex items-center gap-1">
          <input type="radio" name="manual-replace" checked={manual === v} onChange={() => change(v)} />
          {label}
        </label>
      ))}
      <span className="w-full text-xs opacity-70">
        {manual
          ? "バトルメンバーが倒れても、場に誰かいるうちはスタンバイが出てきません（全員倒れたら出てきます）。「交代」で手動で入れ替えられます。"
          : "バトルメンバーが倒れると、空いた場に入るスタンバイが自動で出てきます。"}
        探索と闘技場の両方に効きます（次の戦闘から）。
      </span>
      {error && <span className="w-full text-xs text-red-600">{error}</span>}
    </div>
  );
}
