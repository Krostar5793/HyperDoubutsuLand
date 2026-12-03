"use client";

import { IconSlotEditor } from "@/components/admin/IconSlotEditor";
import { ChestIcon } from "@/components/TreasureChests";
import type { StatusIconMap } from "@/lib/ui/status-icons";

/** 宝箱のアイコン（閉じた箱・開いた箱）。画像がなければ仮の絵が出る */
export function ChestIconEditor({ initial }: { initial: StatusIconMap }) {
  return (
    <IconSlotEditor
      title="宝箱のアイコン"
      note="探索をクリアしたあと、宝箱を開けるまでは「閉じた箱」、開けると「開いた箱」と中身が出ます"
      columns={2}
      slots={[
        { key: "chest_closed", label: "閉じた宝箱" },
        { key: "chest_open", label: "開いた宝箱" },
      ]}
      initial={initial}
      renderPreview={(key, path) => <ChestIcon open={key === "chest_open"} size={40} imagePath={path} />}
    />
  );
}
