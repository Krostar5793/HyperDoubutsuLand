"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/session";

type Player = {
  id: string;
  display_name: string;
  email: string | null;
  created_at: string;
  is_wiki_editor: boolean;
};

export function WikiEditors() {
  const { supabase } = useSession();
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // 入力が止まってから探す
  useEffect(() => {
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("admin_list_players", {
        p_query: query,
      });
      if (error) setMessage({ text: error.message, error: true });
      else setPlayers(data ?? []);
    }, 300);
    return () => clearTimeout(t);
  }, [supabase, query]);

  const toggle = async (p: Player) => {
    const on = !p.is_wiki_editor;
    if (
      !confirm(
        `${p.display_name} を攻略の編集者${on ? "にします" : "から外します"}。よろしいですか？`,
      )
    )
      return;
    setBusy(p.id);
    const { error } = await supabase.rpc("admin_set_wiki_editor", {
      p_user: p.id,
      p_on: on,
    });
    setBusy(null);
    if (error) return setMessage({ text: error.message, error: true });
    setPlayers(
      (list) =>
        list?.map((x) => (x.id === p.id ? { ...x, is_wiki_editor: on } : x)) ??
        null,
    );
    setMessage({
      text: `${p.display_name} を攻略の編集者${on ? "にしました" : "から外しました"}`,
    });
  };

  const editors = players?.filter((p) => p.is_wiki_editor) ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      {message && (
        <p
          className={`rounded-lg p-3 ${message.error ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}
        >
          {message.text}
        </p>
      )}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="プレイヤー名・メールアドレスで探す"
        className="w-full rounded-md border border-black/15 bg-white px-3 py-2 dark:border-white/20 dark:bg-neutral-950"
      />
      {!query.trim() && players && (
        <p className="opacity-70">
          今の編集者:{" "}
          {editors.length
            ? editors.map((e) => e.display_name).join("・")
            : "いません"}
          （名前で探すと、ほかのプレイヤーも出ます。何も入れないときは編集者と新しいプレイヤーから
          50 人）
        </p>
      )}
      {!players ? (
        <p className="opacity-60">読み込み中…</p>
      ) : players.length === 0 ? (
        <p className="opacity-60">
          見つかりません（ゲストのプレイヤーは編集者にできません）
        </p>
      ) : (
        <ul className="divide-y divide-black/5 rounded-xl bg-white dark:divide-white/10 dark:bg-neutral-950">
          {players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {p.display_name}
                  {p.is_wiki_editor && (
                    <span className="ml-2 rounded bg-emerald-100 px-1.5 text-xs text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">
                      編集者
                    </span>
                  )}
                </div>
                <div className="truncate text-xs opacity-60">
                  {p.email} ・{" "}
                  {new Date(p.created_at).toLocaleDateString("ja-JP")} に登録
                </div>
              </div>
              <button
                onClick={() => toggle(p)}
                disabled={busy === p.id}
                className={`shrink-0 rounded-md px-3 py-1 font-semibold disabled:opacity-50 ${p.is_wiki_editor ? "border border-red-500 text-red-600" : "bg-emerald-600 text-white"}`}
              >
                {p.is_wiki_editor ? "編集者から外す" : "編集者にする"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
