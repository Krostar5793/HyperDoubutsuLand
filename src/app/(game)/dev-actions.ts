/**
 * 開発用の操作（テストプレイ用）。Edge Function 側で ALLOW_DEV_ACTIONS=true のときだけ動く。
 */
import { callGame } from "@/lib/game/api";
import { notifyChanged } from "@/lib/session";

async function run(action: "dev_grant_monster" | "dev_grant_perica" | "dev_grant_items") {
  try {
    await callGame(action, {});
    notifyChanged();
  } catch (e) {
    alert(e instanceof Error ? e.message : String(e));
  }
}

export const devGrantMonster = () => run("dev_grant_monster");
export const devGrantPerica = () => run("dev_grant_perica");
export const devGrantItems = () => run("dev_grant_items");
