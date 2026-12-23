"use client";

import { IconSlotEditor } from "@/components/admin/IconSlotEditor";
import { ChestIcon } from "@/components/TreasureChests";
import type { StatusIconMap } from "@/lib/ui/status-icons";

/** 宝箱のアイコン（閉じた箱・開いた箱）。画像がなければ仮の絵が出る */
export function ChestIconEditor({ initial }: { initial: StatusIconMap }) {
  return (
    <IconSlotEditor
      title="宝箱のアイコン"
      note="探索をクリアしたあと、宝箱を開けるまでは「閉じた箱」、開けると「開いた箱」と中身が出ます。特別な宝箱は選択イベント（特別な宝箱・モンスターハウス）で手に入ります"
      columns={4}
      slots={[
        { key: "chest_closed", label: "閉じた宝箱" },
        { key: "chest_open", label: "開いた宝箱" },
        { key: "special_chest_closed", label: "閉じた特別な宝箱" },
        { key: "special_chest_open", label: "開いた特別な宝箱" },
      ]}
      initial={initial}
      renderPreview={(key, path) => <ChestIcon open={key.endsWith("_open")} special={key.startsWith("special_")} size={40} imagePath={path} />}
    />
  );
}
