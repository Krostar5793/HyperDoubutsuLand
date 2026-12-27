"use client";

import { useState } from "react";
import { FishingScene } from "@/app/(game)/explore/run/FishingGame";
import { IconSlotEditor } from "@/components/admin/IconSlotEditor";
import { IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { publicImageUrl } from "@/lib/game/storage";
import type { StatusIconMap } from "@/lib/ui/status-icons";

/** 1 つの画像のプレビュー（なければ仮の絵の釣り画面を小さく） */
function Preview({ k, path }: { k: string; path: string | null }) {
  const url = publicImageUrl(path);
  if (url)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" className={`shrink-0 rounded bg-sky-200 object-contain ${k === "fishing_water" ? "h-12 w-20 object-cover" : "h-12 w-12"}`} />
    );
  return <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-black/5 text-[10px] opacity-60 dark:bg-white/10">仮の絵</span>;
}

/** 釣りのミニゲームの画像（ウキ・沈んだウキ・水面・「！」）と、組み合わせたプレビュー */
export function FishingImageEditor({ initial }: { initial: StatusIconMap }) {
  const [icons, setIcons] = useState(initial);
  return (
    <div className="space-y-2">
      <IconSlotEditor
        title="釣りの画像"
        note="探索の釣りのミニゲームに出ます。画像がないものは仮の絵になります"
        columns={2}
        slots={[
          { key: "fishing_bobber", label: "ウキ", hint: "水面の線の上に、真ん中が水面に来るように置きます（56px 四方に収めます）" },
          { key: "fishing_bobber_bite", label: "沈んだウキ", hint: "アタリ・ファイト中に差し替えます。ないときはふだんのウキを少し沈めます" },
          { key: "fishing_water", label: "水面の背景", hint: "横長の画像がおすすめ（枠いっぱいに切り抜いて表示）。水面の線は、背景があるときは出しません", maxSide: IMAGE_MAX_SIDE.ui },
          { key: "fishing_mark", label: "アタリの「！」", hint: "ウキが沈んだときに上に出します（56px 四方）" },
        ]}
        initial={initial}
        renderPreview={(key, path) => <Preview k={key} path={path} />}
        onChange={(key, path) => setIcons((m) => ({ ...m, [key]: path }))}
      />
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-white p-4 text-xs dark:bg-neutral-950">
        <div className="space-y-1">
          <p className="font-semibold">プレビュー: 待っているとき</p>
          <FishingScene icons={icons} sunk={false} bite={false} />
        </div>
        <div className="space-y-1">
          <p className="font-semibold">プレビュー: アタリ</p>
          <FishingScene icons={icons} sunk bite />
        </div>
      </div>
    </div>
  );
}
