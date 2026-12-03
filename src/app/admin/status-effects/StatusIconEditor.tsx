"use client";

import { IconSlotEditor } from "@/components/admin/IconSlotEditor";
import { StatusIcon } from "@/components/card/StatusIcons";
import { ICON_STATS, iconKey, type StatusIconMap } from "@/lib/ui/status-icons";

const STAT_NAME: Record<string, string> = { atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };

const SLOTS = (["down", "up"] as const).flatMap((dir) =>
  ICON_STATS.map((stat) => ({ key: iconKey(stat, dir), label: `${STAT_NAME[stat]}${dir === "down" ? "ダウン" : "アップ"}` })),
);

/**
 * ステータスの上下のアイコン（8 種類）。
 * 画像がないものは、仮のアイコン（色付きの四角に「攻↓」など）が出る
 */
export function StatusIconEditor({ initial }: { initial: StatusIconMap }) {
  return (
    <IconSlotEditor
      title="ステータスの上下のアイコン"
      note="戦闘のカードに出るアイコン。正方形の画像がおすすめ。段階はアイコンの右下に数字で出ます"
      slots={SLOTS}
      initial={initial}
      renderPreview={(key, path) => {
        const [stat, dir] = key.split("_") as [string, "up" | "down"];
        return <StatusIcon stat={stat} dir={dir} size={36} imagePath={path} />;
      }}
    />
  );
}
