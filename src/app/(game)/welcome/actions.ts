/** チュートリアル・最初のモンスターの操作（ブラウザから Edge Function「game」を呼ぶ） */
import { tryGame } from "@/lib/game/api";
import { notifyChanged } from "@/lib/session";

/** チュートリアルを始める。戻り値の行き先へ移動する（チュートリアルのエリアがなければモンスター選びへ） */
export async function startTutorialAction(): Promise<{ to?: string; error?: string }> {
  const res = await tryGame("tutorial_start", {});
  if (res.error) return { error: res.error };
  const id = res.result!.expeditionId;
  return { to: id ? `/explore/run?id=${encodeURIComponent(id)}` : "/welcome/starter" };
}

export async function skipTutorialAction(): Promise<{ error?: string }> {
  const res = await tryGame("tutorial_skip", {});
  return { error: res.error };
}

/** 最初のモンスターを選ぶ */
export async function chooseStarterAction(speciesId: number): Promise<{ error?: string }> {
  const res = await tryGame("choose_starter", { speciesId });
  if (!res.error) notifyChanged();
  return { error: res.error };
}
