"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loading, useLoad, useSession } from "@/lib/session";
import { skipTutorialAction, startTutorialAction } from "./actions";

/** 初回ログイン時: チュートリアルを遊ぶかスキップするか */
export default function WelcomePage() {
  const router = useRouter();
  const { user } = useSession();
  const { data: p, error: loadError } = useLoad(async (supabase) => {
    const { data } = await supabase.from("profiles").select("tutorial_state, display_name").eq("id", user.id).maybeSingle();
    return data;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (p !== undefined && p?.tutorial_state !== "pending") router.replace("/");
  }, [p, router]);

  if (loadError) return <p className="p-8 text-red-600">{loadError}</p>;
  if (!p || p.tutorial_state !== "pending") return <Loading />;

  const start = async () => {
    setBusy(true);
    const res = await startTutorialAction();
    if (res.error) {
      setBusy(false);
      return setError(res.error);
    }
    router.replace(res.to!);
  };
  const skip = async () => {
    setBusy(true);
    const res = await skipTutorialAction();
    if (res.error) {
      setBusy(false);
      return setError(res.error);
    }
    router.replace("/welcome/starter");
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-8 bg-gradient-to-b from-emerald-50 to-white p-12 text-center text-neutral-900 dark:from-emerald-950 dark:to-neutral-950 dark:text-neutral-100">
      <h1 className="text-5xl font-bold">ハイパーどうぶつランドへようこそ！</h1>
      <p className="text-xl">
        {p.display_name} さん、はじめまして。
        <br />
        まずはチュートリアルで、探索と戦闘の流れを体験してみませんか？
      </p>
      <div className="flex gap-6">
        <button disabled={busy} onClick={start} className="rounded-xl bg-emerald-600 px-10 py-4 text-2xl font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          チュートリアルを遊ぶ
        </button>
        <button
          disabled={busy}
          onClick={skip}
          className="rounded-xl border-2 border-emerald-600 px-10 py-4 text-2xl font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
        >
          スキップする
        </button>
      </div>
      {error && <p className="text-red-600">{error}</p>}
      <p className="text-sm opacity-70">チュートリアルは 1 回だけ遊べます。スキップしても、説明は「ヘルプ」でいつでも読めます。</p>
    </div>
  );
}
