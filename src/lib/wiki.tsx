"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * 攻略サイト（/wiki）の共通の状態。ログインしていなくても読めるので、ゲームの AuthGate は使わない。
 * 編集できるかどうかは画面の表示に使うだけで、実際の保護は DB 側（RLS・is_wiki_editor）で行う
 */
type Supabase = ReturnType<typeof createClient>;
type Wiki = {
  supabase: Supabase;
  userId: string | null;
  isEditor: boolean;
  ready: boolean;
};

const Ctx = createContext<Wiki | null>(null);

export function WikiProvider({ children }: { children: React.ReactNode }) {
  const [supabase] = useState(createClient);
  const [state, setState] = useState<Omit<Wiki, "supabase">>({
    userId: null,
    isEditor: false,
    ready: false,
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user)
        return (
          alive && setState({ userId: null, isEditor: false, ready: true })
        );
      const { data: isEditor } = await supabase.rpc("is_wiki_editor");
      if (alive)
        setState({ userId: user.id, isEditor: !!isEditor, ready: true });
    })();
    return () => {
      alive = false;
    };
  }, [supabase]);

  return <Ctx.Provider value={{ supabase, ...state }}>{children}</Ctx.Provider>;
}

export function useWiki(): Wiki {
  const v = useContext(Ctx);
  if (!v) throw new Error("WikiProvider の外では使えません");
  return v;
}

export type WikiPage = {
  id: number;
  title: string;
  category: string;
  body: string;
  sort_order: number;
  published: boolean;
  updated_by_name: string | null;
  updated_at: string;
};

/** 「2026/12/19 14:05」 */
export const formatWikiDate = (iso: string) =>
  new Date(iso).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** カテゴリなしの記事の見出し */
export const NO_CATEGORY = "その他";
