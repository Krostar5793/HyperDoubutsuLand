"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { StarterPicker } from "@/components/StarterPicker";
import { starterOptionsForView } from "@/lib/game/tutorial-data";
import { LoadError, Loading, useLoad, useSession } from "@/lib/session";
import { chooseStarterAction } from "../actions";

/** チュートリアルをスキップしたとき: 最初のモンスターだけ選ぶ */
export default function StarterPage() {
  const router = useRouter();
  const { user } = useSession();
  const { data, error } = useLoad(async (supabase) => {
    const { data: p } = await supabase.from("profiles").select("tutorial_state, starter_chosen").eq("id", user.id).maybeSingle();
    return { p, options: await starterOptionsForView(supabase) };
  });
  // 選び終わったあと（notifyChanged で読み直したとき）も、ここでホームへ移る
  const to = !data ? null : !data.p || data.p.starter_chosen ? "/" : data.p.tutorial_state === "pending" ? "/welcome" : null;

  useEffect(() => {
    if (to) router.replace(to);
  }, [to, router]);

  if (error) return <LoadError error={error} />;
  if (!data || to) return <Loading />;

  return (
    <div className="flex h-full flex-col justify-center gap-6 p-12 text-neutral-900 dark:text-neutral-100">
      <div className="text-center">
        <h1 className="text-4xl font-bold">最初の仲間を選ぼう</h1>
        <p className="mt-2 text-lg opacity-80">いっしょに旅をするモンスターを 1 体選んでください。</p>
      </div>
      <StarterPicker options={data.options} onChoose={chooseStarterAction} />
    </div>
  );
}
