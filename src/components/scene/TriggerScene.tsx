"use client";

import { useEffect, useState } from "react";
import { loadPlayerName, loadTriggerScene, markSceneSeen, type SceneData } from "@/lib/game/scenes";
import { useSession } from "@/lib/session";
import { ScenePlayer } from "./ScenePlayer";

/**
 * 決まった場面（ショップを開いたときなど）のシーンを、画面を開いたときに 1 回だけ出す。
 * 管理画面の「シーン → 表示する場所」で設定する。設定がなければ何も出さない
 */
export function TriggerScene({ trigger }: { trigger: string }) {
  const { supabase, user } = useSession();
  const [scene, setScene] = useState<{ scene: SceneData; player: string } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const found = await loadTriggerScene(supabase, trigger);
      if (!found || !alive) return;
      const player = await loadPlayerName(supabase, user.id);
      if (alive) setScene({ scene: found.scene, player });
    })().catch(() => {});
    return () => {
      alive = false;
    };
    // 画面を開いたときだけ（データの読み直しでは出し直さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);
  if (!scene) return null;
  return (
    <ScenePlayer
      scene={scene.scene}
      player={scene.player}
      onEnd={() => {
        markSceneSeen(supabase, scene.scene.id).catch(() => {});
        setScene(null);
      }}
    />
  );
}
